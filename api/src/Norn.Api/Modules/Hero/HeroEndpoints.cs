using Microsoft.EntityFrameworkCore;
using Norn.Api.Modules.Quests;
using Norn.Api.Shared.Persistence;

namespace Norn.Api.Modules.Hero;

/// <summary>
/// The signed-in member's hero. <c>LevelXp</c> is the XP at which the current level started and
/// <c>NextLevelXp</c> where the next one starts (null at the top level), for the progress bar.
/// </summary>
public sealed record HeroDto(
    int Level, string Rank, int Stage, int QuestsCompleted, int SagasCompleted,
    int Xp, int LevelXp, int? NextLevelXp);

/// <summary>The hero who levels up as Quests and Sagas are completed (FR-HERO-01).</summary>
public static class HeroEndpoints
{
    public static RouteGroupBuilder MapHero(this RouteGroupBuilder api)
    {
        api.MapGet("/hero", Get).WithTags("Hero").RequireAuthorization();
        return api;
    }

    private static async Task<IResult> Get(NornDbContext db)
    {
        // A Quest counts while it's in Urd, archived or not; a Saga while it's marked completed.
        var liveQuests = await db.Quests.CountAsync(q => q.Status == QuestStatus.Urd);
        var liveSagas = await db.Sagas.CountAsync(s => s.ArchivedAt != null);
        var retired = await db.HeroProgress.AsNoTracking().FirstOrDefaultAsync();

        var quests = liveQuests + (retired?.RetiredQuests ?? 0);
        var sagas = liveSagas + (retired?.RetiredSagas ?? 0);
        var xp = HeroLevels.Xp(quests, sagas);
        var level = HeroLevels.LevelFor(xp);
        var stage = HeroLevels.StageFor(level);

        return Results.Ok(new HeroDto(
            level, stage.Rank, stage.Level, quests, sagas, xp,
            HeroLevels.XpToReach(level),
            level < HeroLevels.MaxLevel ? HeroLevels.XpToReach(level + 1) : null));
    }
}
