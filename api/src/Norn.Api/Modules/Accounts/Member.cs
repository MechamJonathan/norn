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

    // Extras a member can switch off in their settings (FR-AUTH-06). All start on.

    /// <summary>The Saga progress bar under the board (FR-BOARD-08).</summary>
    public bool ShowProgressBar { get; set; } = true;

    /// <summary>The "Quest complete" moment (FR-BOARD-09).</summary>
    public bool ShowQuestComplete { get; set; } = true;

    /// <summary>The hero: its tool, its badge and "Level up" (FR-HERO-01). Levels are still earned while it's off.</summary>
    public bool ShowHero { get; set; } = true;

    public DateTimeOffset CreatedAt { get; set; }
}
