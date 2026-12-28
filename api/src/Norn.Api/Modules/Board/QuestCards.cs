using Microsoft.EntityFrameworkCore;
using Norn.Api.Modules.Quests;
using Norn.Api.Shared;
using Norn.Api.Shared.Persistence;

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

/// <summary>Turns Quests into cards, the same way for the board, the backlog and the Today view.</summary>
public static class QuestCards
{
    /// <summary>The Quests as cards, in the query's order, each with the Saga it belongs to.</summary>
    /// <param name="sagaKeys">Every Saga the Quests can belong to, for their Quest IDs (JOB-12).</param>
    public static async Task<List<(Guid SagaId, BoardCard Card)>> ToCardsAsync(
        this IQueryable<Quest> quests, NornDbContext db, IReadOnlyDictionary<Guid, string> sagaKeys, DateOnly today)
    {
        var rows = await quests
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

        return rows.Select(r => (r.Quest.SagaId, new BoardCard(
                r.Quest.Id, $"{sagaKeys[r.Quest.SagaId]}-{r.Quest.Number}", r.Quest.Title, r.Quest.Status,
                r.Quest.Priority, r.Quest.DueDate, MemberToday.DueState(r.Quest.DueDate, r.Quest.Status == QuestStatus.Urd, today),
                r.TaskCount, r.TasksDone, r.InColumnSince, r.NoteCount, r.Quest.Version.ToString())))
            .ToList();
    }
}
