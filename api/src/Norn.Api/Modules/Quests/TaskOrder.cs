using Microsoft.EntityFrameworkCore;
using Norn.Api.Modules.Board;
using Norn.Api.Shared.Persistence;

namespace Norn.Api.Modules.Quests;

/// <summary>
/// Where Tasks sit in a Quest's checklist (FR-QUEST-06, design §7.7). Every Task change first locks the
/// Quest's row, so changes to one Quest's Tasks run one at a time: counts and neighbours read after the
/// lock are current. The lock doesn't change the Quest's version (xmin), so an open drawer stays valid.
/// </summary>
public static class TaskOrder
{
    /// <summary>
    /// Locks the Quest for the rest of the transaction. False if it doesn't exist or isn't this member's.
    /// </summary>
    public static async Task<bool> LockQuestAsync(NornDbContext db, Guid memberId, Guid questId) =>
        (await ColumnOrder.LockAsync(db, memberId, questId)).Count == 1;

    private static IQueryable<QuestTask> Others(NornDbContext db, Guid questId, Guid exclude) =>
        db.Tasks.Where(t => t.QuestId == questId && t.Id != exclude);

    public static Task<string?> RankAfterAsync(NornDbContext db, Guid questId, string rank, Guid exclude) =>
        Others(db, questId, exclude).Where(t => string.Compare(t.Rank, rank) > 0)
            .OrderBy(t => t.Rank).Select(t => t.Rank).FirstOrDefaultAsync();

    public static Task<string?> RankBeforeAsync(NornDbContext db, Guid questId, string rank, Guid exclude) =>
        Others(db, questId, exclude).Where(t => string.Compare(t.Rank, rank) < 0)
            .OrderByDescending(t => t.Rank).Select(t => t.Rank).FirstOrDefaultAsync();

    public static Task<string?> LastRankAsync(NornDbContext db, Guid questId, Guid exclude) =>
        Others(db, questId, exclude).OrderByDescending(t => t.Rank).Select(t => t.Rank).FirstOrDefaultAsync();

    /// <summary>
    /// Gives <paramref name="placing"/> (already tracked, new or existing) a key between <paramref name="lower"/>
    /// and <paramref name="upper"/>. If that key would be too long, every Task of the Quest is renumbered with
    /// short, evenly spaced keys in the same order, <paramref name="placing"/> right after <paramref name="lower"/>
    /// (design §7.6). The Quest must be locked. The caller saves.
    /// </summary>
    public static async Task PlaceAsync(NornDbContext db, QuestTask placing, string? lower, string? upper)
    {
        var key = Rank.Between(lower, upper);
        if (key.Length <= ColumnOrder.MaxKeyLength)
        {
            placing.Rank = key;
            return;
        }

        var order = await Others(db, placing.QuestId, placing.Id).ToListAsync();
        order.Sort((a, b) => string.CompareOrdinal(a.Rank, b.Rank));
        var at = lower is null ? 0 : order.FindIndex(t => t.Rank == lower) + 1;
        order.Insert(at, placing);

        // Two steps, because PostgreSQL checks the unique (quest, rank) index row by row: first move every
        // key out of the way ('~' sorts after every key character), then give out the final keys.
        foreach (var task in order) task.Rank = "~" + task.Id.ToString("N");
        await db.SaveChangesAsync();

        var keys = Rank.Spread(order.Count);
        for (var i = 0; i < order.Count; i++) order[i].Rank = keys[i];
    }
}
