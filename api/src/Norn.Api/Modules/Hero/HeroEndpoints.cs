using Microsoft.EntityFrameworkCore;
using Norn.Api.Modules.Quests;
using Norn.Api.Shared;
using Norn.Api.Shared.Persistence;
using Norn.Api.Shared.Security;

namespace Norn.Api.Modules.Hero;

/// <summary>
/// The signed-in member's hero. <c>LevelXp</c> is the XP at which the current level started and
/// <c>NextLevelXp</c> where the next one starts (null at the top level), for the progress bar.
/// </summary>
public sealed record HeroDto(
    HeroCharacter Character, int Level, string Rank, int Stage, int QuestsCompleted, int SagasCompleted,
    int Xp, int LevelXp, int? NextLevelXp);

public sealed record ChooseHeroRequest(HeroCharacter? Character);

/// <summary>The hero who levels up as Quests and Sagas are completed (FR-HERO-01).</summary>
public static class HeroEndpoints
{
    public static RouteGroupBuilder MapHero(this RouteGroupBuilder api)
    {
        var hero = api.MapGroup("/hero").WithTags("Hero").RequireAuthorization();
        hero.MapGet("", Get).Produces<HeroDto>();
        hero.MapPut("/character", Choose).Produces<HeroDto>();
        return api;
    }

    private static async Task<IResult> Get(NornDbContext db) => Results.Ok(await LoadAsync(db));

    /// <summary>Pick which hero to play. Levels and totals carry over; only the look and two ranks change.</summary>
    private static async Task<IResult> Choose(ChooseHeroRequest request, NornDbContext db, ICurrentMember member, TimeProvider clock)
    {
        if (request.Character is null) return Validation.Single("character", "Choose a hero: male or female.");

        var progress = await HeroProgress.GetOrAddAsync(db, member.Id);
        progress.Character = request.Character.Value;
        progress.UpdatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();

        return Results.Ok(await LoadAsync(db));
    }

    private static async Task<HeroDto> LoadAsync(NornDbContext db)
    {
        // A Quest counts while it's in Urd, archived or not; a Saga while it's marked completed.
        var liveQuests = await db.Quests.CountAsync(q => q.Status == QuestStatus.Urd);
        var liveSagas = await db.Sagas.CountAsync(s => s.ArchivedAt != null);
        var retired = await db.HeroProgress.AsNoTracking().FirstOrDefaultAsync();   // also holds the chosen hero

        var quests = liveQuests + (retired?.RetiredQuests ?? 0);
        var sagas = liveSagas + (retired?.RetiredSagas ?? 0);
        var xp = HeroLevels.Xp(quests, sagas);
        var level = HeroLevels.LevelFor(xp);
        var stage = HeroLevels.StageFor(level);

        var character = retired?.Character ?? HeroCharacter.Male;

        return new HeroDto(
            character, level, stage.RankFor(character), stage.Level, quests, sagas, xp,
            HeroLevels.XpToReach(level),
            level < HeroLevels.MaxLevel ? HeroLevels.XpToReach(level + 1) : null);
    }
}
