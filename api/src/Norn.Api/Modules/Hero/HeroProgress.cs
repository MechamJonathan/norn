using Microsoft.EntityFrameworkCore;
using Norn.Api.Shared.Persistence;

namespace Norn.Api.Modules.Hero;

/// <summary>
/// A member's hero settings and completions that were later deleted. Live completions are counted
/// from Quests and Sagas; the retired counts keep a deleted Quest or Saga from taking away what was
/// earned (FR-HERO-01). There's no row until the member picks a hero or deletes finished work.
/// </summary>
public sealed class HeroProgress : IMemberOwned
{
    public Guid MemberId { get; init; }
    public HeroCharacter Character { get; set; } = HeroCharacter.Male;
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

        var progress = await GetOrAddAsync(db, memberId);
        progress.RetiredQuests += quests;
        progress.RetiredSagas += sagas;
        progress.UpdatedAt = now;
    }

    /// <summary>The member's row, created (unsaved) if they don't have one yet.</summary>
    public static async Task<HeroProgress> GetOrAddAsync(NornDbContext db, Guid memberId)
    {
        var progress = await db.HeroProgress.FirstOrDefaultAsync();
        if (progress is not null) return progress;

        progress = new HeroProgress { MemberId = memberId };
        db.HeroProgress.Add(progress);
        return progress;
    }
}
