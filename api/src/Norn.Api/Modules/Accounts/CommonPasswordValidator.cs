using Microsoft.AspNetCore.Identity;

namespace Norn.Api.Modules.Accounts;

/// <summary>
/// NFR-SEC-02: reject passwords that are easy to guess even though they're long enough.
/// Checks, after lowercasing and removing spaces:
/// - well-known breached passwords of 12+ characters (shorter ones are already refused),
/// - straight runs on a keyboard or number row ("123456789012", "qwertyuiopas"),
/// - passwords built from the member's own email name, display name, or "norn".
/// (Too few distinct characters, like "aaaaaaaaaaaa", is refused by Identity's RequiredUniqueChars.)
/// A full breached-password list (millions of entries) can replace the small list later.
/// </summary>
public sealed class CommonPasswordValidator : IPasswordValidator<Member>
{
    private static readonly HashSet<string> Common = new(StringComparer.Ordinal)
    {
        "passwordpassword", "password1234", "password12345", "password123456", "password123!", "passw0rd1234",
        "p@ssw0rd1234", "p@ssword1234", "mypassword123", "thisismypassword", "secretpassword", "letmein12345",
        "letmeinletmein", "welcome12345", "welcome123456", "administrator", "admin1234567", "changeme1234",
        "trustno1trustno1", "iloveyou1234", "iloveyou12345", "football1234", "baseball1234", "superman1234",
        "starwars1234", "monkey123456", "dragon123456", "sunshine1234", "princess1234", "qwerty123456",
        "qwertyuiop123", "1q2w3e4r5t6y", "1qaz2wsx3edc", "zaq12wsxcde3", "asdfghjkl123", "abc123abc123",
        "123qweasdzxc", "qweasdzxc123", "1234qwerasdf", "qwer1234asdf", "correcthorsebatterystaple",
        "abcdefghijkl", "abcdefghijklmnop", "000000000000",
    };

    // Rows people slide a finger along. Each is also checked reversed.
    private static readonly string[] Runs =
    [
        "0123456789012345678901234567890",
        "abcdefghijklmnopqrstuvwxyz",
        "qwertyuiopasdfghjklzxcvbnm",
        "1qaz2wsx3edc4rfv5tgb6yhn7ujm8ik9ol0p",
    ];

    public Task<IdentityResult> ValidateAsync(UserManager<Member> manager, Member member, string? password)
    {
        var normalized = new string((password ?? "").ToLowerInvariant().Where(c => !char.IsWhiteSpace(c)).ToArray());

        if (Common.Contains(normalized) || IsRun(normalized))
            return Fail("This password is too common or easy to guess. A short sentence of your own works well.");

        if (ContainsPersonal(normalized, member))
            return Fail("Your password can't be built from your name, your email, or \"Norn\".");

        return Task.FromResult(IdentityResult.Success);
    }

    private static bool IsRun(string password) =>
        password.Length >= 8 && Runs.Any(run => run.Contains(password) || Reverse(run).Contains(password));

    /// <summary>The password is mostly the member's own name or email, e.g. "jonathan2026!!".</summary>
    private static bool ContainsPersonal(string password, Member member)
    {
        var emailName = (member.Email ?? "").Split('@')[0].ToLowerInvariant();
        var displayName = new string(member.DisplayName.ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray());
        string[] personal = [emailName, displayName, "norn"];

        return personal.Any(word =>
            word.Length >= 4
            && password.Contains(word, StringComparison.Ordinal)
            && word.Length * 2 >= password.Length);   // only when it's most of the password
    }

    private static string Reverse(string s) => new(s.Reverse().ToArray());

    private static Task<IdentityResult> Fail(string message) =>
        Task.FromResult(IdentityResult.Failed(new IdentityError { Code = "WeakPassword", Description = message }));
}
