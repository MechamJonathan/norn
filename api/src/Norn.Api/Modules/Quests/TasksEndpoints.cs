using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Norn.Api.Modules.Board;
using Norn.Api.Shared;
using Norn.Api.Shared.Persistence;
using Norn.Api.Shared.Security;

namespace Norn.Api.Modules.Quests;

public sealed record AddTaskRequest(string? Title);

/// <summary>A partial update, for the contract: leave a field out to keep it.</summary>
public sealed record TaskPatch
{
    public string Title { get; init; } = "";
    public bool IsDone { get; init; }
}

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
/// Every change locks the Quest's row first, so a Quest's Tasks change one request at a time (design §7.7).
/// </summary>
public static class TasksEndpoints
{
    private const string ListChanged = "The checklist changed. Refresh and try again.";

    public static RouteGroupBuilder MapTasks(this RouteGroupBuilder api)
    {
        api.MapGet("/quests/{questId:guid}/tasks", List).Produces<List<TaskDto>>().WithTags("Tasks").RequireAuthorization();
        api.MapPost("/quests/{questId:guid}/tasks", Add).Produces<TaskDto>(201).WithTags("Tasks").RequireAuthorization();

        var tasks = api.MapGroup("/tasks").WithTags("Tasks").RequireAuthorization();
        tasks.MapPatch("/{id:guid}", Update).AcceptsPatch<TaskPatch>().Produces<TaskDto>();
        tasks.MapDelete("/{id:guid}", Delete).Produces(204);
        tasks.MapPost("/{id:guid}/move", Move).Produces<TaskDto>();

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
        var title = request.Title?.Trim() ?? "";
        if (title.Length is < 1 or > TaskRules.MaxTitleLength)
            return await db.Quests.AnyAsync(q => q.Id == questId)
                ? Validation.Single("title", $"A Task needs a title of 1–{TaskRules.MaxTitleLength} characters.")
                : Problems.NotFound();

        return await ColumnOrder.InTransactionAsync(db, async () =>
        {
            if (!await TaskOrder.LockQuestAsync(db, member.Id, questId)) return Problems.NotFound();

            // Counted under the Quest's lock, so Tasks added at the same moment can't get past the limit.
            if (await db.Tasks.CountAsync(t => t.QuestId == questId) >= TaskRules.MaxPerQuest)
                return Validation.Single("title", $"This Quest already has {TaskRules.MaxPerQuest} Tasks, the most allowed.");

            var now = clock.GetUtcNow();
            var task = new QuestTask { QuestId = questId, MemberId = member.Id, Title = title, CreatedAt = now, UpdatedAt = now };
            db.Tasks.Add(task);
            await TaskOrder.PlaceAsync(db, task, await TaskOrder.LastRankAsync(db, questId, task.Id), null);   // to the bottom
            QuestLog.TaskAdded(db, task, now);
            await db.SaveChangesAsync();
            return Results.Created($"/api/v1/tasks/{task.Id}", TaskDto.From(task));
        }, () => Problems.Conflict(ListChanged));
    }

    /// <summary>Rename and/or check/uncheck. Fields left out stay the same.</summary>
    private static async Task<IResult> Update(Guid id, JsonElement patch, NornDbContext db, ICurrentMember member, TimeProvider clock)
    {
        if (patch.ValueKind != JsonValueKind.Object) return Validation.Single("body", "Expected a JSON object.");

        return await WithTaskAsync(db, member, id, async task =>
        {
            var validation = new Validation();
            var wasDone = task.IsDone;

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

            if (!validation.IsValid) return validation.Problem();   // nothing is saved

            task.UpdatedAt = clock.GetUtcNow();
            if (task.IsDone != wasDone) await QuestLog.TaskToggledAsync(db, task, task.UpdatedAt);   // renames aren't logged
            await db.SaveChangesAsync();
            return Results.Ok(TaskDto.From(task));
        });
    }

    private static Task<IResult> Delete(Guid id, NornDbContext db, ICurrentMember member, TimeProvider clock) =>
        WithTaskAsync(db, member, id, async task =>
        {
            db.Tasks.Remove(task);
            QuestLog.TaskDeleted(db, task, clock.GetUtcNow());
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

    /// <summary>Like a board move (design §7.4), within one Quest's checklist.</summary>
    private static Task<IResult> Move(Guid id, MoveTaskRequest request, NornDbContext db, ICurrentMember member, TimeProvider clock)
    {
        if (request.AboveId == id || request.BelowId == id) return Task.FromResult(Problems.Conflict(ListChanged));

        return WithTaskAsync(db, member, id, async task =>
        {
            // The neighbours the client saw must still be Tasks of the same Quest, in that order (read after the lock).
            async Task<QuestTask?> NeighbourAsync(Guid? neighbourId) => neighbourId is null ? null
                : await db.Tasks.FirstOrDefaultAsync(t => t.Id == neighbourId && t.QuestId == task.QuestId);
            var above = await NeighbourAsync(request.AboveId);
            var below = await NeighbourAsync(request.BelowId);
            if ((request.AboveId is not null && above is null) || (request.BelowId is not null && below is null))
                return Problems.Conflict(ListChanged);
            if (above is not null && below is not null && string.CompareOrdinal(above.Rank, below.Rank) >= 0)
                return Problems.Conflict(ListChanged);

            // Anchor on the Task above if there is one, reading what's directly after it now; else on the one below;
            // else the bottom.
            string? lower, upper;
            if (above is not null)
            {
                lower = above.Rank;
                upper = await TaskOrder.RankAfterAsync(db, task.QuestId, above.Rank, task.Id);
            }
            else if (below is not null)
            {
                upper = below.Rank;
                lower = await TaskOrder.RankBeforeAsync(db, task.QuestId, below.Rank, task.Id);
            }
            else
            {
                lower = await TaskOrder.LastRankAsync(db, task.QuestId, task.Id);
                upper = null;
            }

            await TaskOrder.PlaceAsync(db, task, lower, upper);
            task.UpdatedAt = clock.GetUtcNow();
            await db.SaveChangesAsync();
            return Results.Ok(TaskDto.From(task));
        });
    }

    /// <summary>
    /// Runs <paramref name="work"/> on Task <paramref name="id"/> in a transaction, holding its Quest's lock.
    /// The Task is read after the lock, so it's current. 404 if it doesn't exist, isn't the member's, or was
    /// deleted while waiting for the lock.
    /// </summary>
    private static async Task<IResult> WithTaskAsync(NornDbContext db, ICurrentMember member, Guid id, Func<QuestTask, Task<IResult>> work)
    {
        var questId = await db.Tasks.Where(t => t.Id == id).Select(t => (Guid?)t.QuestId).FirstOrDefaultAsync();
        if (questId is null) return Problems.NotFound();

        return await ColumnOrder.InTransactionAsync(db, async () =>
        {
            if (!await TaskOrder.LockQuestAsync(db, member.Id, questId.Value)) return Problems.NotFound();
            var task = await db.Tasks.FirstOrDefaultAsync(t => t.Id == id);
            return task is null ? Problems.NotFound() : await work(task);
        }, () => Problems.Conflict(ListChanged));
    }
}
