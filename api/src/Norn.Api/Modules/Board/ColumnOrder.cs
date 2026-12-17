using Microsoft.EntityFrameworkCore;
using Npgsql;
using Norn.Api.Modules.Quests;
using Norn.Api.Shared.Persistence;

namespace Norn.Api.Modules.Board;

/// <summary>
/// Where Quests sit in a column (design §7.4–7.6): row locks, fresh reads of the neighbours, and
/// renumbering a column whose keys have grown too long.
/// </summary>
public static class ColumnOrder
{
    /// <summary>Longest key before the column is renumbered (design §7.6).</summary>
    public const int MaxKeyLength = 32;

    /// <summary>
    /// Locks these Quests for the rest of the transaction, in ID order so two requests locking the same
    /// rows can never wait on each other forever (design §7.4 step 1). Another member's Quests are simply
    /// not returned, exactly like ones that don't exist.
    /// </summary>
    public static Task<List<Quest>> LockAsync(NornDbContext db, Guid memberId, params Guid[] ids) =>
        db.Quests
            .FromSql($"""
                SELECT *, xmin FROM quests   -- xmin is a hidden column: name it to get the version
                WHERE id = ANY({ids.Distinct().ToArray()}) AND member_id = {memberId}
                ORDER BY id
                FOR UPDATE
                """)
            .IgnoreQueryFilters()   // member_id is checked above, in the same statement as the lock
            .ToListAsync();

    private static IQueryable<Quest> Column(NornDbContext db, Guid sagaId, QuestStatus status, Guid exclude) =>
        db.Quests.Where(q => q.SagaId == sagaId && q.Status == status && q.ArchivedAt == null && q.Id != exclude);

    /// <summary>The key of the card directly after <paramref name="rank"/>, read fresh (after any lock was taken).</summary>
    public static Task<string?> RankAfterAsync(NornDbContext db, Guid sagaId, QuestStatus status, string rank, Guid exclude) =>
        Column(db, sagaId, status, exclude).Where(q => string.Compare(q.Rank, rank) > 0)
            .OrderBy(q => q.Rank).Select(q => q.Rank).FirstOrDefaultAsync();

    /// <summary>The key of the card directly before <paramref name="rank"/>.</summary>
    public static Task<string?> RankBeforeAsync(NornDbContext db, Guid sagaId, QuestStatus status, string rank, Guid exclude) =>
        Column(db, sagaId, status, exclude).Where(q => string.Compare(q.Rank, rank) < 0)
            .OrderByDescending(q => q.Rank).Select(q => q.Rank).FirstOrDefaultAsync();

    public static Task<string?> FirstRankAsync(NornDbContext db, Guid sagaId, QuestStatus status, Guid exclude) =>
        Column(db, sagaId, status, exclude).OrderBy(q => q.Rank).Select(q => q.Rank).FirstOrDefaultAsync();

    public static Task<string?> LastRankAsync(NornDbContext db, Guid sagaId, QuestStatus status, Guid exclude) =>
        Column(db, sagaId, status, exclude).OrderByDescending(q => q.Rank).Select(q => q.Rank).FirstOrDefaultAsync();

    /// <summary>
    /// Gives <paramref name="placing"/> (already in its new status) a key between <paramref name="lower"/>
    /// and <paramref name="upper"/>. If that key would be too long, the whole column is renumbered with short,
    /// evenly spaced keys in the same order, with <paramref name="placing"/> right after <paramref name="lower"/>
    /// (design §7.6). The caller saves.
    /// </summary>
    public static async Task PlaceAsync(NornDbContext db, Quest placing, string? lower, string? upper)
    {
        var key = Rank.Between(lower, upper);
        if (key.Length <= MaxKeyLength)
        {
            placing.Rank = key;
            return;
        }

        // Lock every card in the column, then put them in their current order with the new card slotted in.
        var locked = await db.Quests
            .FromSql($"""
                SELECT *, xmin FROM quests   -- xmin is a hidden column: name it to get the version
                WHERE saga_id = {placing.SagaId} AND status = {placing.Status.ToString()}
                  AND archived_at IS NULL AND member_id = {placing.MemberId}
                ORDER BY id
                FOR UPDATE
                """)
            .IgnoreQueryFilters()
            .ToListAsync();
        var order = locked.Where(q => q.Id != placing.Id).OrderBy(q => q.Rank, StringComparer.Ordinal).ToList();
        var at = lower is null ? 0 : order.FindIndex(q => q.Rank == lower) + 1;
        order.Insert(at, placing);

        // Two steps, because PostgreSQL checks the unique (saga, status, rank) index row by row: first move
        // every key out of the way ('~' sorts after every key character), then give out the final keys.
        foreach (var quest in order) quest.Rank = "~" + quest.Id.ToString("N");
        await db.SaveChangesAsync();

        var keys = Rank.Spread(order.Count);
        for (var i = 0; i < order.Count; i++) order[i].Rank = keys[i];
    }

    /// <summary>
    /// Runs <paramref name="work"/> in a transaction. If it trips the unique order index anyway (the locks
    /// should make that impossible), it's retried once on a clean slate (design §7.4 step 6).
    /// </summary>
    public static async Task<IResult> InTransactionAsync(NornDbContext db, Func<Task<IResult>> work, Func<IResult> onRepeatedClash)
    {
        for (var attempt = 1; ; attempt++)
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            try
            {
                var result = await work();
                await transaction.CommitAsync();
                return result;
            }
            catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation }
                                                && ex.InnerException is PostgresException { ConstraintName: var name }
                                                && name?.Contains("rank", StringComparison.Ordinal) == true)
            {
                await transaction.RollbackAsync();
                db.ChangeTracker.Clear();
                if (attempt == 2) return onRepeatedClash();
            }
        }
    }
}
