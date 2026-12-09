using Microsoft.AspNetCore.Identity;

namespace Norn.Api.Modules.Accounts;

/// <summary>
/// A registered member (design §5.1). Extends ASP.NET Core Identity's user,
/// which already provides email, password hash, lockout, and security stamp.
/// </summary>
public sealed class Member : IdentityUser<Guid>
{
    public Member()
    {
        Id = Guid.CreateVersion7();               // design §5.3: UUIDv7 keys
        SecurityStamp = Guid.NewGuid().ToString();
    }

    public string DisplayName { get; set; } = "";

    /// <summary>IANA timezone, e.g. "America/Denver". Defines the member's "today" (design §10).</summary>
    public string TimeZone { get; set; } = "UTC";

    /// <summary>Set by the Operator password reset; forces a password change at next login (FR-AUTH-09).</summary>
    public bool MustChangePassword { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
