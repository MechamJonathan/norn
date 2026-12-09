using Norn.Api.Modules.Board;

namespace Norn.Api.UnitTests;

/// <summary>Design §7.9 S11: for any a &lt; b, a &lt; Between(a, b) &lt; b.</summary>
public sealed class RankTests
{
    [Fact]
    public void First_key_in_an_empty_column_is_a_single_character()
    {
        Rank.Between(null, null).Length.ShouldBe(1);
    }

    [Theory]
    [InlineData(null, "V")]
    [InlineData("V", null)]
    [InlineData("V", "k")]
    [InlineData("V", "W")]
    [InlineData("a0V", "a1")]
    [InlineData("Vz", "W")]
    public void Between_sorts_strictly_between_its_bounds(string? lower, string? upper)
    {
        var key = Rank.Between(lower, upper);

        if (lower is not null) string.CompareOrdinal(lower, key).ShouldBeLessThan(0);
        if (upper is not null) string.CompareOrdinal(key, upper).ShouldBeLessThan(0);
        key.ShouldNotEndWith("0");
    }

    [Fact]
    public void Rejects_bounds_in_the_wrong_order()
    {
        Should.Throw<ArgumentException>(() => Rank.Between("k", "V"));
        Should.Throw<ArgumentException>(() => Rank.Between("V", "V"));
    }

    [Fact]
    public void Thousands_of_random_inserts_always_keep_a_strict_order()
    {
        var random = new Random(20261209);   // fixed seed: the same "random" moves every run
        var keys = new List<string> { Rank.Between(null, null) };

        for (var i = 0; i < 5_000; i++)
        {
            // Pick a random gap (including the very top and bottom) and insert into it.
            var gap = random.Next(keys.Count + 1);
            var lower = gap == 0 ? null : keys[gap - 1];
            var upper = gap == keys.Count ? null : keys[gap];
            keys.Insert(gap, Rank.Between(lower, upper));
        }

        for (var i = 1; i < keys.Count; i++)
            string.CompareOrdinal(keys[i - 1], keys[i]).ShouldBeLessThan(0, $"keys {i - 1} and {i} are out of order");
        keys.Distinct().Count().ShouldBe(keys.Count);
    }

    [Fact]
    public void Repeatedly_inserting_at_the_same_spot_grows_keys_slowly()
    {
        // Worst case for key length: always dropping into the gap just after one card (design §7.6).
        var first = Rank.Between(null, null);
        var upper = Rank.Between(first, null);
        for (var i = 0; i < 50; i++) upper = Rank.Between(first, upper);

        upper.Length.ShouldBeLessThan(20);
    }
}
