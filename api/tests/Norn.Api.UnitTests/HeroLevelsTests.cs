using Norn.Api.Modules.Hero;

namespace Norn.Api.UnitTests;

/// <summary>FR-HERO-01: XP, levels and ranks ("Steady" pace).</summary>
public sealed class HeroLevelsTests
{
    [Fact]
    public void A_Quest_is_worth_10_XP_and_a_Saga_50()
    {
        HeroLevels.Xp(questsCompleted: 3, sagasCompleted: 2).ShouldBe(130);
    }

    [Theory]
    [InlineData(0, 1)]
    [InlineData(24, 1)]
    [InlineData(25, 2)]     // Lv 1 → 2 costs 25
    [InlineData(129, 4)]
    [InlineData(130, 5)]    // 13 Quests
    [InlineData(405, 10)]
    [InlineData(1980, 25)]
    [InlineData(7104, 49)]
    [InlineData(7105, 50)]  // about 711 Quests
    [InlineData(1_000_000, 50)]
    public void Levels_follow_the_steady_curve(int xp, int level)
    {
        HeroLevels.LevelFor(xp).ShouldBe(level);
    }

    [Fact]
    public void Each_level_costs_a_little_more_than_the_last()
    {
        for (var level = 1; level < HeroLevels.MaxLevel; level++)
            (HeroLevels.XpToReach(level + 1) - HeroLevels.XpToReach(level)).ShouldBe(20 + 5 * level);
    }

    [Theory]
    [InlineData(1, 1, "Peasant")]
    [InlineData(4, 1, "Peasant")]
    [InlineData(5, 5, "Wanderer")]
    [InlineData(7, 5, "Wanderer")]
    [InlineData(20, 20, "Berserker")]
    [InlineData(30, 30, "Jarl")]
    [InlineData(49, 45, "Legend")]
    [InlineData(50, 50, "Norse God")]
    public void The_look_is_the_highest_stage_reached(int level, int stage, string rank)
    {
        var s = HeroLevels.StageFor(level);
        s.Level.ShouldBe(stage);
        s.Rank.ShouldBe(rank);
    }

    [Fact]
    public void There_are_eleven_stages_from_1_to_50()
    {
        HeroLevels.Stages.Select(s => s.Level).ShouldBe([1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
    }

    [Theory]
    [InlineData(40, "King", "Queen")]
    [InlineData(50, "Norse God", "Norse Goddess")]
    [InlineData(30, "Jarl", "Jarl")]
    [InlineData(1, "Peasant", "Peasant")]
    public void Two_ranks_differ_for_the_female_hero(int level, string male, string female)
    {
        var stage = HeroLevels.StageFor(level);
        stage.RankFor(HeroCharacter.Male).ShouldBe(male);
        stage.RankFor(HeroCharacter.Female).ShouldBe(female);
    }
}
