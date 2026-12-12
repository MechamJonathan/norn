using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Norn.Api.Modules.Board;
using Norn.Api.Shared;
using Norn.Api.Shared.Persistence;
using Norn.Api.Shared.Security;

namespace Norn.Api.Modules.Quests;

public sealed record AddTaskRequest(string? Title);

/// <summary>"Put the Task between these two" (like design §7.3). Null = top/bottom of the list.</summary>
public sealed record MoveTaskRequest(Guid? AboveId, Guid? BelowId);

public sealed record TaskDto(Guid Id, string Title, bool IsDone)
{
    public static TaskDto From(QuestTask t) => new(t.Id, t.Title, t.IsDone);
}

/// <summary>
/// A Quest's checklist (FR-QUEST-06): add, rename, check, uncheck, reorder, delete.
/// Checking Tasks never changes the Quest's status: finishing a Quest is always the member's move.
/// Task changes don't touch the Quest's UpdatedAt, so an open Quest form isn't reset by them.
/// M1-style like board moves: row locks and rebalancing come with the rest of design §7 in M3.
/// </summary>
public static class TasksEndpoints
{
    private const string ListChanged = "The checklist changed. Refresh and try again.";

    public static RouteGroupBuilder MapTasks(this RouteGroupBuilder api)
    {
        api.MapGet("/quests/{questId:guid}/tasks", List).WithTags("Tasks").RequireAuthorization();
        api.MapPost("/quests/{questId:guid}/tasks", Add).WithTags("Tasks").RequireAuthorization();

        var tasks = api.MapGroup("/tasks").WithTags("Tasks").RequireAuthorization();
        tasks.MapPatch("/{id:guid}", Update);
        tasks.MapDelete("/{id:guid}", Delete);
        tasks.MapPost("/{id:guid}/move", Move);

        return api;
    }

    private static async Task<IResult> List(Guid questId, NornDbContext db)
    {
        if (!await db.Quests.AnyAsync(q => q.Id == questId)) return Problems.NotFound();

        var tasks = await db.Tasks.Where(t => t.QuestId == questId).OrderBy(t => t.Rank)
            .Select(t => new TaskDto(t.Id, t.Title, t.IsDone))
            .ToListAsync();
        return Results.Ok(tasks);
    }

    private static async Task<IResult> Add(Guid questId, AddTaskRequest request, NornDbContext db, ICurrentMember member, TimeProvider clock)
    {
        if (!await db.Quests.AnyAsync(q => q.Id == questId)) return Problems.NotFound();

        var title = request.Title?.Trim() ?? "";
        if (title.Length is < 1 or > TaskRules.MaxTitleLength)
            return Validation.Single("title", $"A Task needs a title of 1–{TaskRules.MaxTitleLength} characters.");

        if (await db.Tasks.CountAsync(t => t.QuestId == questId) >= TaskRules.MaxPerQuest)
            return Validation.Single("title", $"This Quest already has {TaskRules.MaxPerQuest} Tasks, the most allowed.");

        // New Tasks go to the bottom of the list.
        var last = await db.Tasks.Where(t => t.QuestId == questId)
            .OrderByDescending(t => t.Rank).Select(t => t.Rank).FirstOrDefaultAsync();

        var now = clock.GetUtcNow();
        var task = new QuestTask
        {
            QuestId = questId,
            MemberId = member.Id,
            Title = title,
            Rank = Rank.Between(last, null),
            CreatedAt = now,
            UpdatedAt = now,
        };
        db.Tasks.Add(task);

        if (!await TrySaveAsync(db)) return Problems.Conflict(ListChanged);
        return Results.Created($"/api/v1/tasks/{task.Id}", TaskDto.From(task));
    }

    /// <summary>Rename and/or check/uncheck. Fields left out stay the same.</summary>
    private static async Task<IResult> Update(Guid id, JsonElement patch, NornDbContext db, TimeProvider clock)
    {
        var task = await db.Tasks.FirstOrDefaultAsync(t => t.Id == id);
        if (task is null) return Problems.NotFound();
        if (patch.ValueKind != JsonValueKind.Object) return Validation.Single("body", "Expected a JSON object.");

        var validation = new Validation();

        if (patch.TryGetProperty("title", out var titleJson))
        {
            var title = titleJson.ValueKind == JsonValueKind.String ? titleJson.GetString()!.Trim() : "";
            var ok = title.Length is >= 1 and <= TaskRules.MaxTitleLength;
            validation.Require(ok, "title", $"A Task needs a title of 1–{TaskRules.MaxTitleLength} characters.");
            if (ok) task.Title = title;
        }

        if (patch.TryGetProperty("isDone", out var doneJson))
        {
            var ok = doneJson.ValueKind is JsonValueKind.True or JsonValueKind.False;
            validation.Require(ok, "isDone", "isDone must be true or false.");
            if (ok) task.IsDone = doneJson.GetBoolean();
        }

        if (!validation.IsValid) return validation.Problem();

        task.UpdatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
        return Results.Ok(TaskDto.From(task));
    }

    private static async Task<IResult> Delete(Guid id, NornDbContext db)
    {
        var task = await db.Tasks.FirstOrDefaultAsync(t => t.Id == id);
        if (task is null) return Problems.NotFound();

        db.Tasks.Remove(task);
        await db.SaveChangesAsync();
        return Results.NoContent();
    }

    private static async Task<IResult> Move(Guid id, MoveTaskRequest request, NornDbContext db, TimeProvider clock)
    {
        var task = await db.Tasks.FirstOrDefaultAsync(t => t.Id == id);
        if (task is null) return Problems.NotFound();

        // The neighbours the client saw must still be Tasks of the same Quest.
        string? lower = null, upper = null;
        if (request.AboveId is { } aboveId)
        {
            lower = await db.Tasks.Where(t => t.Id == aboveId && t.QuestId == task.QuestId && t.Id != task.Id)
                .Select(t => t.Rank).FirstOrDefaultAsync();
            if (lower is null) return Problems.Conflict(ListChanged);
        }
        if (request.BelowId is { } belowId)
        {
            upper = await db.Tasks.Where(t => t.Id == belowId && t.QuestId == task.QuestId && t.Id != task.Id)
                .Select(t => t.Rank).FirstOrDefaultAsync();
            if (upper is null) return Problems.Conflict(ListChanged);
        }
        if (lower is not null && upper is not null && string.CompareOrdinal(lower, upper) >= 0)
            return Problems.Conflict(ListChanged);

        if (lower is null && upper is null) return Results.Ok(TaskDto.From(task));   // nowhere to go

        task.Rank = Rank.Between(lower, upper);
        task.UpdatedAt = clock.GetUtcNow();
        if (!await TrySaveAsync(db)) return Problems.Conflict(ListChanged);
        return Results.Ok(TaskDto.From(task));
    }

    /// <summary>Two changes landing on the same rank at once lose cleanly instead of failing (M3 locks prevent it).</summary>
    private static async Task<bool> TrySaveAsync(NornDbContext db)
    {
        try
        {
            await db.SaveChangesAsync();
            return true;
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return false;
        }
    }
}
