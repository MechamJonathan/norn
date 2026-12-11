using System.Security.Cryptography;
using System.Text;

namespace Norn.Api.Modules.Accounts;

/// <summary>
/// Who may create an account. Norn is a personal tool shared with a few people, so sign-up
/// needs an invite code (decision log 2026-12-11). With no code configured, sign-up is closed:
/// the safe default if production is ever started without one.
/// </summary>
public sealed class RegistrationOptions
{
    public const string Section = "Registration";

    /// <summary>
    /// The code new members must type. Set in production through the environment variable
    /// <c>Registration__InviteCode</c>, never in the repo. Empty = sign-up closed.
    /// </summary>
    public string? InviteCode { get; set; }

    public bool IsOpen => !string.IsNullOrWhiteSpace(InviteCode);

    /// <summary>Compares in constant time, so response timing reveals nothing about the code.</summary>
    public bool Accepts(string? candidate)
    {
        if (!IsOpen || candidate is null) return false;
        var expected = Encoding.UTF8.GetBytes(InviteCode!.Trim());
        var actual = Encoding.UTF8.GetBytes(candidate.Trim());
        return CryptographicOperations.FixedTimeEquals(expected, actual);
    }
}
