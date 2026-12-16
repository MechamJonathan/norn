using System.Security.Cryptography;
using Microsoft.AspNetCore.Identity;

namespace Norn.Api.Modules.Accounts;

/// <summary>
/// Operator password reset (FR-AUTH-09, design §8.5). Norn sends no email, so when a member forgets
/// their password the Operator runs, on the server:
/// <code>cd /opt/norn &amp;&amp; docker compose run --rm api reset-password --email member@example.com</code>
/// It sets a one-time temporary password (printed once, never logged), makes the member choose a new
/// one at their next login, logs them out everywhere, and clears any lockout. It goes through
/// ASP.NET Identity like the app does, so nobody edits the database by hand.
/// </summary>
public static class ResetPasswordCommand
{
    // No look-alike characters (0/O, 1/l/I), so it can be read out or retyped without mistakes.
    private const string Alphabet = "abcdefghjkmnpqrstuvwxyz23456789";

    public static async Task<int> RunAsync(IServiceProvider services, string email, TextWriter output, ILogger logger, TimeProvider clock)
    {
        using var scope = services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<Member>>();

        var member = await users.FindByEmailAsync(email.Trim());
        if (member is null)
        {
            output.WriteLine($"No member has the email '{email}'. Nothing changed.");
            return 1;
        }

        var temporary = NewTemporaryPassword();

        // Check the new password passes every rule *before* removing the old one, so a failure can't
        // leave the member with no password at all.
        foreach (var validator in users.PasswordValidators)
        {
            var check = await validator.ValidateAsync(users, member, temporary);
            if (!check.Succeeded)
            {
                output.WriteLine("The generated password was rejected; nothing changed. Run the command again.");
                return 1;
            }
        }

        // Remove + add (rather than a reset token) because Norn has no token providers: there's no email.
        // Both steps go through Identity's validators and refresh the security stamp.
        var steps = new[]
        {
            await users.RemovePasswordAsync(member),
            await users.AddPasswordAsync(member, temporary),
            await users.SetLockoutEndDateAsync(member, null),      // a locked-out member is usually why we're here
            await users.ResetAccessFailedCountAsync(member),
        };
        member.MustChangePassword = true;
        steps = [.. steps, await users.UpdateAsync(member), await users.UpdateSecurityStampAsync(member)];

        var failed = steps.FirstOrDefault(r => !r.Succeeded);
        if (failed is not null)
        {
            output.WriteLine("The reset failed: " + string.Join(" ", failed.Errors.Select(e => e.Description)));
            return 1;
        }

        // The audit line says who and when, never the password (design §8.5).
        logger.LogWarning("Operator reset the password for member {MemberId} at {ResetAt:u}.", member.Id, clock.GetUtcNow());

        output.WriteLine();
        output.WriteLine($"Password reset for {member.Email} ({member.DisplayName}).");
        output.WriteLine();
        output.WriteLine($"  Temporary password:  {temporary}");
        output.WriteLine();
        output.WriteLine("It's shown only this once. Send it to them privately (not in a public channel).");
        output.WriteLine("They'll be asked to choose a new password when they log in.");
        output.WriteLine("They've been logged out everywhere, and any lockout is cleared.");
        return 0;
    }

    /// <summary>Four groups of five, e.g. "k7mqz-..." : 20 random characters, ~99 bits.</summary>
    public static string NewTemporaryPassword()
    {
        var groups = Enumerable.Range(0, 4).Select(_ =>
            new string(Enumerable.Range(0, 5).Select(_ => Alphabet[RandomNumberGenerator.GetInt32(Alphabet.Length)]).ToArray()));
        return string.Join('-', groups);
    }
}
