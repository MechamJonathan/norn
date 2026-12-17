using FsCheck;
using FsCheck.Fluent;
using Norn.Api.Modules.Board;

namespace Norn.Api.UnitTests;

/// <summary>
/// Design §7.9 S11 as properties: FsCheck tries thousands of random keys, and shrinks any failure
/// to the smallest example that still breaks the rule.
/// </summary>
public sealed class RankPropertyTests
{
    private const string Alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

    /// <summary>Any valid key: 1–12 alphabet characters, not ending in '0'.</summary>
    private static readonly Gen<string> Key =
        from length in Gen.Choose(1, 12)
        from body in Gen.ArrayOf(Gen.Elements(Alphabet.ToCharArray()), length - 1)
        from last in Gen.Elements(Alphabet[1..].ToCharArray())
        select new string(body) + last;

    private static bool Valid(string key) => key.Length > 0 && key.All(Alphabet.Contains) && !key.EndsWith('0');

    [Fact]
    [Trait("Req", "NFR-DATA-02")]
    public void Between_any_two_keys_sorts_strictly_between_them()
    {
        Prop.ForAll(Key.ToArbitrary(), Key.ToArbitrary(), (x, y) =>
        {
            var c = string.CompareOrdinal(x, y);
            if (c == 0) return true;
            var (lower, upper) = c < 0 ? (x, y) : (y, x);
            var key = Rank.Between(lower, upper);
            return Valid(key) && string.CompareOrdinal(lower, key) < 0 && string.CompareOrdinal(key, upper) < 0;
        }).QuickCheckThrowOnFailure();
    }

    [Fact]
    [Trait("Req", "NFR-DATA-02")]
    public void Before_the_first_and_after_the_last_key_always_works()
    {
        Prop.ForAll(Key.ToArbitrary(), k =>
        {
            var before = Rank.Between(null, k);
            var after = Rank.Between(k, null);
            return Valid(before) && Valid(after)
                   && string.CompareOrdinal(before, k) < 0 && string.CompareOrdinal(k, after) < 0;
        }).QuickCheckThrowOnFailure();
    }

    [Fact]
    [Trait("Req", "NFR-DATA-02")]
    public void Renumbering_gives_short_strictly_increasing_keys_for_any_column_size()
    {
        Prop.ForAll(Gen.Choose(0, 5000).ToArbitrary(), n =>
        {
            var keys = Rank.Spread(n);
            return keys.Count == n
                   && keys.All(Valid)
                   && keys.All(k => k.Length <= ColumnOrder.MaxKeyLength)
                   && keys.Zip(keys.Skip(1)).All(p => string.CompareOrdinal(p.First, p.Second) < 0);
        }).QuickCheckThrowOnFailure();
    }

    [Fact]
    public void A_column_of_up_to_1900_cards_renumbers_to_two_character_keys()
    {
        Rank.Spread(1900).ShouldAllBe(k => k.Length == 2);
        Rank.Spread(0).ShouldBeEmpty();
    }
}
