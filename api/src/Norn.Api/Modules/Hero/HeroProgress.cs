using Microsoft.EntityFrameworkCore;
using Norn.Api.Shared.Persistence;

namespace Norn.Api.Modules.Hero;

/// <summary>
/// Completions that were later deleted, per member. Live completions are counted from Quests and
/// Sagas; these keep a deleted Quest or Saga from taking away what was earned (FR-HERO-01).
/// </summary>
public sealed class HeroProgress : IMemberOwned
{
    public Guid MemberId { get; init; }
    public int RetiredQuests { get; set; }
    public int RetiredSagas { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    /// <summary>
    /// Bank completions that are about to be deleted. Call before <c>SaveChangesAsync</c> so the
    /// delete and the banking happen in one transaction.
    /// </summary>
    public static async Task RetireAsync(NornDbContext db, Guid memberId, int quests, int sagas, DateTimeOffset now)
    {
        if (quests == 0 && sagas == 0) return;

        var progress = await db.HeroProgress.FirstOrDefaultAsync();
        if (progress is null)
        {
            progress = new HeroProgress { MemberId = memberId };
            db.HeroProgress.Add(progress);
        }
        progress.RetiredQuests += quests;
        progress.RetiredSagas += sagas;
        progress.UpdatedAt = now;
    }
}
