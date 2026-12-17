namespace Norn.Api.Modules.Board;

/// <summary>
/// Fractional order keys (design §7.2): strings that sort byte by byte, where there is always
/// room for another key between any two. A move changes only the moved card's key.
/// Port of the well-known "fractional indexing" midpoint algorithm, base 62.
/// </summary>
public static class Rank
{
    // ASCII order: digits < uppercase < lowercase, so ordinal string comparison matches PostgreSQL COLLATE "C".
    private const string Digits = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    private const char Zero = '0';

    /// <summary>
    /// A key strictly between <paramref name="lower"/> and <paramref name="upper"/>.
    /// Null means "the start" (lower) or "the end" (upper) of the column.
    /// </summary>
    public static string Between(string? lower, string? upper)
    {
        lower ??= "";
        if (upper is not null && string.CompareOrdinal(lower, upper) >= 0)
            throw new ArgumentException($"Lower key '{lower}' must sort before upper key '{upper}'.");
        if (lower.EndsWith(Zero) || (upper?.EndsWith(Zero) ?? false))
            throw new ArgumentException("Keys must not end with '0'.");

        return Midpoint(lower, upper);
    }

    /// <summary>
    /// <paramref name="count"/> short, evenly spaced keys in increasing order, for renumbering a whole
    /// column (design §7.6). They all have the same length: 2 characters for up to ~1,900 cards.
    /// </summary>
    public static IReadOnlyList<string> Spread(int count)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(count);

        // The narrowest width that leaves a gap of at least 2 between neighbours, so nudging a key off a
        // trailing '0' (not allowed) can never make it collide with the next one.
        var width = 1;
        var space = (long)Digits.Length;
        while (space < 2L * (count + 1)) { width++; space *= Digits.Length; }

        var keys = new string[count];
        for (var i = 0; i < count; i++)
        {
            var value = (i + 1) * space / (count + 1);
            if (value % Digits.Length == 0) value++;
            keys[i] = Encode(value, width);
        }
        return keys;
    }

    private static string Encode(long value, int width)
    {
        var chars = new char[width];
        for (var i = width - 1; i >= 0; i--)
        {
            chars[i] = Digits[(int)(value % Digits.Length)];
            value /= Digits.Length;
        }
        return new string(chars);
    }

    private static string Midpoint(string a, string? b)
    {
        if (b is not null)
        {
            // Skip the shared prefix, treating a missing character in 'a' as zero.
            var n = 0;
            while ((n < a.Length ? a[n] : Zero) == b[n]) n++;
            if (n > 0) return b[..n] + Midpoint(n < a.Length ? a[n..] : "", b[n..]);
        }

        var digitA = a.Length > 0 ? Digits.IndexOf(a[0]) : 0;
        var digitB = b is not null ? Digits.IndexOf(b[0]) : Digits.Length;

        if (digitB - digitA > 1)
            return Digits[(int)Math.Round(0.5 * (digitA + digitB), MidpointRounding.AwayFromZero)].ToString();

        // The first digits are adjacent: keep a's digit and find room after it.
        if (b is not null && b.Length > 1) return b[..1];
        return Digits[digitA] + Midpoint(a.Length > 0 ? a[1..] : "", null);
    }
}
