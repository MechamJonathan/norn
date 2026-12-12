namespace Norn.Api.Modules.Hero;

/// <summary>Which hero a member plays. Both share levels; two ranks differ (King/Queen, Norse God/Goddess).</summary>
public enum HeroCharacter { Male, Female }

/// <summary>
/// One step of the hero's look: reached at <see cref="Level"/>, called <see cref="Rank"/>
/// (or <see cref="FemaleRank"/> for the female hero, where it differs).
/// </summary>
public sealed record HeroStage(int Level, string Rank, string? FemaleRank = null)
{
    public string RankFor(HeroCharacter character) =>
        character == HeroCharacter.Female ? FemaleRank ?? Rank : Rank;
}

/// <summary>
/// The hero's levelling rules (FR-HERO-01), the single source of truth for XP, levels and ranks.
/// A finished Quest is worth 10 XP and a completed Saga 50. Going from level L to L+1 costs
/// 20 + 5·L XP ("Steady" pace: Lv 5 ≈ 13 Quests, Lv 50 ≈ 711).
/// </summary>
public static class HeroLevels
{
    public const int QuestXp = 10;
    public const int SagaXp = 50;
    public const int MaxLevel = 50;

    /// <summary>The 11 looks, in order. A hero shows the highest stage at or below their level.</summary>
    public static readonly IReadOnlyList<HeroStage> Stages =
    [
        new(1, "Peasant"), new(5, "Wanderer"), new(10, "Explorer"), new(15, "Warrior"),
        new(20, "Berserker"), new(25, "Champion"), new(30, "Jarl"), new(35, "Chieftain"),
        new(40, "King", "Queen"), new(45, "Legend"), new(50, "Norse God", "Norse Goddess"),
    ];

    public static int Xp(int questsCompleted, int sagasCompleted) =>
        questsCompleted * QuestXp + sagasCompleted * SagaXp;

    /// <summary>Total XP needed to reach <paramref name="level"/> (0 for level 1).</summary>
    public static int XpToReach(int level)
    {
        var steps = Math.Clamp(level, 1, MaxLevel) - 1;
        return 20 * steps + 5 * steps * (steps + 1) / 2;
    }

    public static int LevelFor(int xp)
    {
        var level = 1;
        while (level < MaxLevel && xp >= XpToReach(level + 1)) level++;
        return level;
    }

    public static HeroStage StageFor(int level) => Stages.Last(s => s.Level <= Math.Max(level, 1));
}
