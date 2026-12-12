using Microsoft.EntityFrameworkCore;
using Npgsql;
using Norn.Api.Modules.Quests;
using Norn.Api.Modules.Sagas;
using Norn.Api.Shared;
using Norn.Api.Shared.Persistence;

namespace Norn.Api.Modules.Board;

/// <summary>A card. <c>TaskCount</c>/<c>TasksDone</c> give its checklist progress, e.g. 2/5 (FR-QUEST-06).</summary>
public sealed record BoardCard(
    Guid Id, string Key, string Title, QuestStatus Status, QuestPriority Priority, DateOnly? DueDate,
    int TaskCount, int TasksDone);

public sealed record BoardColumn(QuestStatus Status, IReadOnlyList<BoardCard> Quests);

public sealed record BoardDto(SagaDto Saga, IReadOnlyList<BoardColumn> Columns);

/// <summary>"Put the card between these two neighbours" (design §7.3). Null = top/bottom of the column.</summary>
public sealed record MoveRequest(QuestStatus? ToStatus, Guid? AboveId, Guid? BelowId);

/// <summary>
/// The board and moving cards (FR-BOARD-01–04).
/// M1 version: neighbour-based fractional ranks without version checks or row locks.
/// M3 adds the conflict-safe parts of design §7 (ETags, locking, rebalancing).
/// </summary>
public static class BoardEndpoints
{
    private static readonly QuestStatus[] BoardColumns = [QuestStatus.Skuld, QuestStatus.Verdandi, QuestStatus.Urd];

    public static RouteGroupBuilder MapBoard(this RouteGroupBuilder api)
    {
        api.MapGet("/sagas/{sagaId:guid}/board", GetBoard).WithTags("Board").RequireAuthorization();
        api.MapPost("/quests/{id:guid}/move", Move).WithTags("Board").RequireAuthorization();
        return api;
    }

    private static async Task<IResult> GetBoard(Guid sagaId, NornDbContext db)
    {
        var saga = await db.Sagas.FirstOrDefaultAsync(s => s.Id == sagaId);
        if (saga is null) return Problems.NotFound();

        var quests = await db.Quests
            .Where(q => q.SagaId == sagaId && q.ArchivedAt == null && q.Status != QuestStatus.Backlog)
            .OrderBy(q => q.Rank)
            .Select(q => new
            {
                Quest = q,
                TaskCount = db.Tasks.Count(t => t.QuestId == q.Id),
                TasksDone = db.Tasks.Count(t => t.QuestId == q.Id && t.IsDone),
            })
            .ToListAsync();

        var columns = BoardColumns
            .Select(status => new BoardColumn(status, quests
                .Where(r => r.Quest.Status == status)
                .Select(r => new BoardCard(r.Quest.Id, $"{saga.Key}-{r.Quest.Number}", r.Quest.Title, r.Quest.Status,
                    r.Quest.Priority, r.Quest.DueDate, r.TaskCount, r.TasksDone))
                .ToList()))
            .ToList();

        return Results.Ok(new BoardDto(SagaDto.From(saga), columns));
    }

    private static async Task<IResult> Move(Guid id, MoveRequest request, NornDbContext db, TimeProvider clock)
    {
        if (request.ToStatus is null) return Validation.Single("toStatus", "Say which column to move to.");
        var toStatus = request.ToStatus.Value;

        var found = await QuestsEndpoints.FindWithSagaKey(db, id);
        if (found is null) return Problems.NotFound();
        var quest = found.Value.Quest;

        // Load the neighbours the client saw. Each must still be a live card in the target column of the same Saga.
        var above = await LoadNeighbour(db, request.AboveId, quest, toStatus);
        var below = await LoadNeighbour(db, request.BelowId, quest, toStatus);
        if (above is { Ok: false } || below is { Ok: false })
            return Problems.Conflict("The board changed. Refresh and try again.");

        string? lower = above?.Rank;
        string? upper = below?.Rank;

        if (above is null && below is null)
        {
            // Dropped into what looked like an empty column: go to the bottom of whatever is there.
            lower = await db.Quests
                .Where(q => q.SagaId == quest.SagaId && q.Status == toStatus && q.ArchivedAt == null && q.Id != quest.Id)
                .OrderByDescending(q => q.Rank)
                .Select(q => q.Rank)
                .FirstOrDefaultAsync();
        }

        if (lower is not null && upper is not null && string.CompareOrdinal(lower, upper) >= 0)
            return Problems.Conflict("The board changed. Refresh and try again.");

        var now = clock.GetUtcNow();
        var wasDone = quest.Status == QuestStatus.Urd;
        quest.Status = toStatus;
        quest.Rank = Rank.Between(lower, upper);
        quest.UpdatedAt = now;
        if (toStatus == QuestStatus.Urd && !wasDone) quest.CompletedAt = now;     // FR-BOARD-02
        if (toStatus != QuestStatus.Urd) quest.CompletedAt = null;

        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // Two moves landed on the same spot at once. M3's row locking makes this impossible.
            return Problems.Conflict("The board changed. Refresh and try again.");
        }

        return Results.Ok(QuestDto.From(quest, found.Value.SagaKey));
    }

    private sealed record Neighbour(bool Ok, string? Rank);

    private static async Task<Neighbour?> LoadNeighbour(NornDbContext db, Guid? neighbourId, Quest moving, QuestStatus toStatus)
    {
        if (neighbourId is null) return null;
        if (neighbourId == moving.Id) return new Neighbour(false, null);

        var neighbour = await db.Quests.FirstOrDefaultAsync(q => q.Id == neighbourId);
        var ok = neighbour is not null
                 && neighbour.SagaId == moving.SagaId
                 && neighbour.Status == toStatus
                 && neighbour.ArchivedAt is null;
        return new Neighbour(ok, neighbour?.Rank);
    }
}
