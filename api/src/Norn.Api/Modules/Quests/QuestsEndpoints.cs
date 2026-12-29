using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Norn.Api.Modules.Hero;
using Norn.Api.Modules.Board;
using Norn.Api.Shared;
using Norn.Api.Shared.Persistence;
using Norn.Api.Shared.Security;

namespace Norn.Api.Modules.Quests;

public sealed record CreateQuestRequest(
    string? Title, string? Description = null, QuestStatus? Status = null, QuestPriority? Priority = null, DateOnly? DueDate = null);

/// <summary>A partial update, for the contract: leave a field out to keep it, or send null to clear it where that's allowed.</summary>
public sealed record QuestPatch
{
    public string Title { get; init; } = "";
    public string? Description { get; init; }
    public QuestPriority Priority { get; init; }
    public DateOnly? DueDate { get; init; }
}

public sealed record QuestDto(
    Guid Id, string Key, Guid SagaId, int Number, string Title, string? Description,
    QuestStatus Status, QuestPriority Priority, DateOnly? DueDate,
    DateTimeOffset? CompletedAt, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, string Version)
{
    public static QuestDto From(Quest q, string sagaKey) => new(
        q.Id, $"{sagaKey}-{q.Number}", q.SagaId, q.Number, q.Title, q.Description,
        q.Status, q.Priority, q.DueDate, q.CompletedAt, q.CreatedAt, q.UpdatedAt, q.Version.ToString());

    /// <summary>200 with the Quest and its version as the ETag header (design §6.4).</summary>
    public static IResult Ok(HttpContext http, Quest q, string sagaKey)
    {
        Versions.Tag(http, q.Version);
        return Results.Ok(From(q, sagaKey));
    }
}

/// <summary>The 412 answer, for the contract: the Quest as it is now, so the client can catch up (design §6.4).</summary>
public sealed record StaleQuestProblem(string Title, int Status, QuestDto Quest);

/// <summary>Create, read, edit, and delete Quests (FR-QUEST-01, 02, 04, 05, 09).</summary>
public static class QuestsEndpoints
{
    public static RouteGroupBuilder MapQuests(this RouteGroupBuilder api)
    {
        api.MapPost("/sagas/{sagaId:guid}/quests", Create).Produces<QuestDto>(201).WithTags("Quests").RequireAuthorization();

        var quests = api.MapGroup("/quests").WithTags("Quests").RequireAuthorization();
        quests.MapGet("/{id:guid}", Get).Produces<QuestDto>();
        quests.MapPatch("/{id:guid}", Update).AcceptsPatch<QuestPatch>().Produces<QuestDto>().RequiresIfMatch<StaleQuestProblem>();
        quests.MapDelete("/{id:guid}", Delete).Produces(204).RequiresIfMatch<StaleQuestProblem>();

        return api;
    }

    private static async Task<IResult> Create(
        Guid sagaId, CreateQuestRequest request, NornDbContext db, ICurrentMember member, TimeProvider clock, HttpContext http)
    {
        var saga = await db.Sagas.FirstOrDefaultAsync(s => s.Id == sagaId && s.ArchivedAt == null);
        if (saga is null) return Problems.NotFound();

        var title = request.Title?.Trim() ?? "";
        var description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description;
        var validation = new Validation()
            .Require(title.Length is >= 1 and <= QuestRules.MaxTitleLength, "title", $"Title must be 1–{QuestRules.MaxTitleLength} characters.")
            .Require(description is null || description.Length <= QuestRules.MaxDescriptionLength, "description",
                $"Description can be at most {QuestRules.MaxDescriptionLength:N0} characters.");
        if (!validation.IsValid) return validation.Problem();

        var status = request.Status ?? QuestStatus.Skuld;
        var now = clock.GetUtcNow();

        return await ColumnOrder.InTransactionAsync(db, async () =>
        {
            // Take the next number from the Saga's counter. The UPDATE locks the Saga row, so two
            // concurrent creates can't get the same number, and a rollback gives the number back (design §5.4).
            var number = (await db.Database
                .SqlQuery<int>($"""
                    UPDATE sagas SET next_quest_number = next_quest_number + 1
                    WHERE id = {saga.Id} AND member_id = {member.Id}
                    RETURNING next_quest_number - 1 AS "Value"
                    """)
                .ToListAsync()).Single();

            var quest = new Quest
            {
                SagaId = saga.Id,
                MemberId = member.Id,
                Number = number,
                Title = title,
                Description = description,
                Status = status,
                Priority = request.Priority ?? QuestPriority.Medium,   // FR-QUEST-04: default Medium
                DueDate = request.DueDate,
                CompletedAt = status == QuestStatus.Urd ? now : null,
                CreatedAt = now,
                UpdatedAt = now,
            };
            db.Quests.Add(quest);
            QuestLog.Created(db, quest, now);

            // New Quests go to the top of their column (FR-QUEST-01).
            await ColumnOrder.PlaceAsync(db, quest, null, await ColumnOrder.FirstRankAsync(db, saga.Id, status, quest.Id));
            await db.SaveChangesAsync();

            Versions.Tag(http, quest.Version);
            return Results.Created($"/api/v1/quests/{quest.Id}", QuestDto.From(quest, saga.Key));
        }, () => Problems.Conflict("The board changed. Try again."));
    }

    private static async Task<IResult> Get(Guid id, NornDbContext db, HttpContext http)
    {
        var found = await FindWithSagaKey(db, id);
        return found is null ? Problems.NotFound() : QuestDto.Ok(http, found.Value.Quest, found.Value.SagaKey);
    }

    private const string StaleTitle = "This Quest was changed somewhere else.";

    /// <summary>
    /// The If-Match check shared by edit, delete and move (design §6.4): 428 if no version was sent, 412 with
    /// the current Quest if it's an old one. Null means the request may go ahead.
    /// </summary>
    internal static IResult? CheckVersion(HttpContext http, Quest quest, string sagaKey)
    {
        var ifMatch = Versions.IfMatch(http);
        if (ifMatch is null) return Problems.VersionRequired();
        return Versions.Matches(ifMatch, quest.Version) ? null : Stale(quest, sagaKey);
    }

    internal static IResult Stale(Quest current, string sagaKey) => Problems.StaleVersion(StaleTitle, "quest", QuestDto.From(current, sagaKey));

    /// <summary>After a concurrency failure on save: reload and answer 412 with what the Quest looks like now (or 404 if it's gone).</summary>
    private static async Task<IResult> StaleAfterSaveAsync(NornDbContext db, Guid id)
    {
        db.ChangeTracker.Clear();
        var now = await FindWithSagaKey(db, id);
        return now is null ? Problems.NotFound() : Stale(now.Value.Quest, now.Value.SagaKey);
    }

    /// <summary>
    /// Partial update with JSON Merge Patch semantics (design §6.1): a field left out stays the same,
    /// a field set to null is cleared. Status changes go through the move endpoint instead.
    /// </summary>
    private static async Task<IResult> Update(Guid id, JsonElement patch, NornDbContext db, TimeProvider clock, HttpContext http)
    {
        var found = await FindWithSagaKey(db, id);
        if (found is null) return Problems.NotFound();
        var quest = found.Value.Quest;
        if (CheckVersion(http, quest, found.Value.SagaKey) is { } refused) return refused;

        if (patch.ValueKind != JsonValueKind.Object) return Validation.Single("body", "Expected a JSON object.");
        var validation = new Validation();
        var before = (quest.Title, quest.Description, quest.Priority, quest.DueDate);

        if (patch.TryGetProperty("title", out var titleJson))
        {
            var title = titleJson.ValueKind == JsonValueKind.String ? titleJson.GetString()!.Trim() : "";
            validation.Require(title.Length is >= 1 and <= QuestRules.MaxTitleLength, "title",
                $"Title must be 1–{QuestRules.MaxTitleLength} characters.");
            if (validation.IsValid) quest.Title = title;
        }

        if (patch.TryGetProperty("description", out var descriptionJson))
        {
            var description = descriptionJson.ValueKind == JsonValueKind.String ? descriptionJson.GetString() : null;
            if (string.IsNullOrWhiteSpace(description)) description = null;
            validation.Require(description is null || description.Length <= QuestRules.MaxDescriptionLength, "description",
                $"Description can be at most {QuestRules.MaxDescriptionLength:N0} characters.");
            if (validation.IsValid) quest.Description = description;
        }

        if (patch.TryGetProperty("priority", out var priorityJson))
        {
            var ok = priorityJson.ValueKind == JsonValueKind.String
                     && Enum.TryParse<QuestPriority>(priorityJson.GetString(), ignoreCase: true, out var priority)
                     && Enum.IsDefined(priority);
            validation.Require(ok, "priority", "Priority must be urgent, high, medium, or low.");
            if (ok) quest.Priority = Enum.Parse<QuestPriority>(priorityJson.GetString()!, ignoreCase: true);
        }

        if (patch.TryGetProperty("dueDate", out var dueJson))
        {
            if (dueJson.ValueKind == JsonValueKind.Null)
            {
                quest.DueDate = null;   // FR-QUEST-05: a due date can be cleared
            }
            else
            {
                var ok = dueJson.ValueKind == JsonValueKind.String && DateOnly.TryParseExact(dueJson.GetString(), "yyyy-MM-dd", out _);
                validation.Require(ok, "dueDate", "Due date must look like 2026-12-31.");
                if (ok) quest.DueDate = DateOnly.ParseExact(dueJson.GetString()!, "yyyy-MM-dd");
            }
        }

        if (!validation.IsValid) return validation.Problem();

        // The Quest Log records what changed, saved together with the change (FR-QUEST-13).
        var now = clock.GetUtcNow();
        await QuestLog.EditedAsync(db, quest, "title", before.Title, quest.Title, now);
        await QuestLog.EditedAsync(db, quest, "priority", QuestLog.Name(before.Priority), QuestLog.Name(quest.Priority), now);
        await QuestLog.EditedAsync(db, quest, "dueDate", before.DueDate?.ToString("yyyy-MM-dd"), quest.DueDate?.ToString("yyyy-MM-dd"), now);
        if (before.Description != quest.Description) await QuestLog.DescriptionEditedAsync(db, quest, now);

        quest.UpdatedAt = now;
        try
        {
            await db.SaveChangesAsync();   // only if the row still has the version we checked (xmin)
        }
        catch (DbUpdateConcurrencyException)
        {
            return await StaleAfterSaveAsync(db, id);
        }
        return QuestDto.Ok(http, quest, found.Value.SagaKey);
    }

    private static async Task<IResult> Delete(Guid id, NornDbContext db, TimeProvider clock, HttpContext http)
    {
        var found = await FindWithSagaKey(db, id);
        if (found is null) return Problems.NotFound();
        var quest = found.Value.Quest;
        if (CheckVersion(http, quest, found.Value.SagaKey) is { } refused) return refused;

        // A finished Quest keeps counting toward the hero after it's gone (FR-HERO-01).
        if (quest.Status == QuestStatus.Urd)
            await HeroProgress.RetireAsync(db, quest.MemberId, quests: 1, sagas: 0, clock.GetUtcNow());

        db.Quests.Remove(quest);
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            return await StaleAfterSaveAsync(db, id);
        }
        return Results.NoContent();
    }

    internal static async Task<(Quest Quest, string SagaKey)?> FindWithSagaKey(NornDbContext db, Guid id)
    {
        var row = await db.Quests
            .Where(q => q.Id == id)
            .Join(db.Sagas, q => q.SagaId, s => s.Id, (q, s) => new { Quest = q, s.Key })
            .FirstOrDefaultAsync();
        return row is null ? null : (row.Quest, row.Key);
    }
}
