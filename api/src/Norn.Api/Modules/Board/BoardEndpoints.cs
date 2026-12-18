using Microsoft.EntityFrameworkCore;
using Norn.Api.Modules.Quests;
using Norn.Api.Modules.Sagas;
using Norn.Api.Shared;
using Norn.Api.Shared.Persistence;
using Norn.Api.Shared.Security;

namespace Norn.Api.Modules.Board;

/// <summary>
/// A card. <c>TaskCount</c>/<c>TasksDone</c> give its checklist progress, e.g. 2/5 (FR-QUEST-06).
/// <c>DueState</c> says where the due date stands in the member's time zone (design §10.1).
/// <c>InColumnSince</c> is when it entered its current column, from the Quest Log (null for Quests older than
/// the log), and <c>NoteCount</c> how many notes it has (FR-QUEST-13).
/// <c>Version</c> is what a move must send back in If-Match (design §6.4).
/// </summary>
public sealed record BoardCard(
    Guid Id, string Key, string Title, QuestStatus Status, QuestPriority Priority, DateOnly? DueDate, DueState DueState,
    int TaskCount, int TasksDone, DateTimeOffset? InColumnSince, int NoteCount, string Version);

public sealed record BoardColumn(QuestStatus Status, IReadOnlyList<BoardCard> Quests);

public sealed record BoardDto(SagaDto Saga, IReadOnlyList<BoardColumn> Columns);

/// <summary>A Saga's backlog: Quests not committed to yet, in the member's own order (FR-BACKLOG-01).</summary>
public sealed record BacklogDto(SagaDto Saga, IReadOnlyList<BoardCard> Quests);

/// <summary>"Put the card between these two neighbours" (design §7.3). Null = top/bottom of the column.</summary>
public sealed record MoveRequest(QuestStatus? ToStatus, Guid? AboveId, Guid? BelowId);

/// <summary>
/// The board and moving cards (FR-BOARD-01–04).
/// Conflict-safe (design §7): versions in If-Match, row locks, and renumbering when keys grow long.
/// </summary>
public static class BoardEndpoints
{
    private static readonly QuestStatus[] BoardColumns = [QuestStatus.Skuld, QuestStatus.Verdandi, QuestStatus.Urd];

    public static RouteGroupBuilder MapBoard(this RouteGroupBuilder api)
    {
        api.MapGet("/sagas/{sagaId:guid}/board", GetBoard).WithTags("Board").RequireAuthorization();
        api.MapGet("/sagas/{sagaId:guid}/backlog", GetBacklog).WithTags("Board").RequireAuthorization();
        api.MapPost("/quests/{id:guid}/move", Move).WithTags("Board").RequireAuthorization();
        return api;
    }

    private static async Task<IResult> GetBoard(Guid sagaId, NornDbContext db, ICurrentMember member, TimeProvider clock)
    {
        var saga = await db.Sagas.FirstOrDefaultAsync(s => s.Id == sagaId);
        if (saga is null) return Problems.NotFound();

        var today = await MemberToday.ForAsync(db, member.Id, clock);
        var cards = await CardsAsync(db, saga.Id, saga.Key, today, q => q.Status != QuestStatus.Backlog);
        var columns = BoardColumns
            .Select(status => new BoardColumn(status, cards.Where(c => c.Status == status).ToList()))
            .ToList();

        return Results.Ok(new BoardDto(SagaDto.From(saga), columns));
    }

    private static async Task<IResult> GetBacklog(Guid sagaId, NornDbContext db, ICurrentMember member, TimeProvider clock)
    {
        var saga = await db.Sagas.FirstOrDefaultAsync(s => s.Id == sagaId);
        if (saga is null) return Problems.NotFound();

        var today = await MemberToday.ForAsync(db, member.Id, clock);
        var cards = await CardsAsync(db, saga.Id, saga.Key, today, q => q.Status == QuestStatus.Backlog);
        return Results.Ok(new BacklogDto(SagaDto.From(saga), cards));
    }

    /// <summary>A Saga's live (unarchived) Quests as cards, in order, with their checklist progress and log details.</summary>
    private static async Task<List<BoardCard>> CardsAsync(
        NornDbContext db, Guid sagaId, string sagaKey, DateOnly today, System.Linq.Expressions.Expression<Func<Quest, bool>> which)
    {
        var rows = await db.Quests
            .Where(q => q.SagaId == sagaId && q.ArchivedAt == null)
            .Where(which)
            .OrderBy(q => q.Rank)
            .Select(q => new
            {
                Quest = q,
                TaskCount = db.Tasks.Count(t => t.QuestId == q.Id),
                TasksDone = db.Tasks.Count(t => t.QuestId == q.Id && t.IsDone),
                // The last time it was created or changed column; reorders aren't logged, so they don't reset it.
                InColumnSince = db.QuestLog.Where(e => e.QuestId == q.Id && (e.Kind == LogKind.Created || e.Kind == LogKind.Moved))
                    .Max(e => (DateTimeOffset?)e.At),
                NoteCount = db.QuestLog.Count(e => e.QuestId == q.Id && e.Kind == LogKind.Note),
            })
            .ToListAsync();

        return rows.Select(r => new BoardCard(r.Quest.Id, $"{sagaKey}-{r.Quest.Number}", r.Quest.Title, r.Quest.Status,
                r.Quest.Priority, r.Quest.DueDate, MemberToday.DueState(r.Quest.DueDate, r.Quest.Status == QuestStatus.Urd, today),
                r.TaskCount, r.TasksDone, r.InColumnSince, r.NoteCount, r.Quest.Version.ToString()))
            .ToList();
    }

    private const string BoardChanged = "The board changed. Refresh and try again.";

    /// <summary>
    /// Moves a card next to the neighbours the client saw (design §7.4), in one transaction:
    /// lock the rows involved, check the card's version and the neighbours, then place it right after
    /// the card above as it is <em>now</em>, so two drops into the same gap both land (§7.5).
    /// </summary>
    private static async Task<IResult> Move(
        Guid id, MoveRequest request, NornDbContext db, ICurrentMember member, TimeProvider clock, HttpContext http)
    {
        if (request.ToStatus is null) return Validation.Single("toStatus", "Say which column to move to.");
        var toStatus = request.ToStatus.Value;
        if (request.AboveId == id || request.BelowId == id) return Problems.Conflict(BoardChanged);

        // Without a version, say so (428), unless the Quest isn't theirs or doesn't exist (404 either way).
        if (Versions.IfMatch(http) is null)
            return await db.Quests.AnyAsync(q => q.Id == id) ? Problems.VersionRequired() : Problems.NotFound();

        return await ColumnOrder.InTransactionAsync(db, async () =>
        {
            // 1. Lock the moving card and its neighbours, in ID order.
            var ids = new[] { id, request.AboveId, request.BelowId }.OfType<Guid>().ToArray();
            var locked = await ColumnOrder.LockAsync(db, member.Id, ids);
            var quest = locked.FirstOrDefault(q => q.Id == id);
            if (quest is null) return Problems.NotFound();
            var sagaKey = await db.Sagas.Where(s => s.Id == quest.SagaId).Select(s => s.Key).SingleAsync();

            // 2. The card must be the version the client saw.
            if (QuestsEndpoints.CheckVersion(http, quest, sagaKey) is { } refused) return refused;

            // 3. Each neighbour sent must still be a live card in the target column of the same Saga.
            var above = Neighbour(locked, request.AboveId);
            var below = Neighbour(locked, request.BelowId);
            bool Fits(Quest? n) => n is not null && n.SagaId == quest.SagaId && n.Status == toStatus && n.ArchivedAt is null;
            if ((request.AboveId is not null && !Fits(above)) || (request.BelowId is not null && !Fits(below)))
                return Problems.Conflict(BoardChanged);
            if (above is not null && below is not null && string.CompareOrdinal(above.Rank, below.Rank) >= 0)
                return Problems.Conflict(BoardChanged);

            // 4. Anchor on the card above if there is one ("just below the card I dropped it under"),
            //    reading what's directly after it now; else on the card below; else the bottom.
            string? lower, upper;
            if (above is not null)
            {
                lower = above.Rank;
                upper = await ColumnOrder.RankAfterAsync(db, quest.SagaId, toStatus, above.Rank, quest.Id);
            }
            else if (below is not null)
            {
                upper = below.Rank;
                lower = await ColumnOrder.RankBeforeAsync(db, quest.SagaId, toStatus, below.Rank, quest.Id);
            }
            else
            {
                lower = await ColumnOrder.LastRankAsync(db, quest.SagaId, toStatus, quest.Id);
                upper = null;
            }

            // 5. One row changes (unless the column needs renumbering, §7.6).
            var now = clock.GetUtcNow();
            var from = quest.Status;
            var wasDone = from == QuestStatus.Urd;
            quest.Status = toStatus;
            quest.UpdatedAt = now;
            if (toStatus == QuestStatus.Urd && !wasDone) quest.CompletedAt = now;     // FR-BOARD-02
            if (toStatus != QuestStatus.Urd) quest.CompletedAt = null;
            await ColumnOrder.PlaceAsync(db, quest, lower, upper);
            await QuestLog.MovedAsync(db, quest, from, now);   // FR-QUEST-13; a reorder within the column isn't logged
            await db.SaveChangesAsync();

            return QuestDto.Ok(http, quest, sagaKey);
        }, () => Problems.Conflict(BoardChanged));
    }

    private static Quest? Neighbour(List<Quest> locked, Guid? id) => id is null ? null : locked.FirstOrDefault(q => q.Id == id);
}
