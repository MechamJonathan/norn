using System.Net.Mail;
using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;
using Norn.Api.Shared;
using Norn.Api.Shared.Security;

namespace Norn.Api.Modules.Accounts;

public sealed record RegisterRequest(string? Email, string? Password, string? DisplayName, string? TimeZone, string? InviteCode);
public sealed record RegistrationStatus(bool Open);
public sealed record LoginRequest(string? Email, string? Password);
public sealed record ChangePasswordRequest(string? CurrentPassword, string? NewPassword);
/// <summary>The signed-in member and their settings. The <c>Show…</c> switches turn extras off (FR-AUTH-06).</summary>
public sealed record MeResponse(
    Guid Id, string Email, string DisplayName, string TimeZone, bool MustChangePassword,
    bool ShowProgressBar, bool ShowQuestComplete, bool ShowHero)
{
    public static MeResponse From(Member m) => new(
        m.Id, m.Email!, m.DisplayName, m.TimeZone, m.MustChangePassword, m.ShowProgressBar, m.ShowQuestComplete, m.ShowHero);
}

/// <summary>Only the settings being changed; anything left out (null) stays as it is.</summary>
public sealed record UpdateMeRequest(
    string? DisplayName = null, string? TimeZone = null, bool? ShowProgressBar = null, bool? ShowQuestComplete = null, bool? ShowHero = null);

/// <summary>Registration, login, logout, and "who am I" (FR-AUTH-01–04, design §6.5).</summary>
public static class AccountsEndpoints
{
    // Hashed once, used to make "unknown email" take as long as "wrong password" (design §8.1).
    private static readonly Lazy<string> DummyHash =
        new(() => new PasswordHasher<Member>().HashPassword(new Member(), "norn-timing-dummy-password"));

    public static RouteGroupBuilder MapAccounts(this RouteGroupBuilder api)
    {
        var auth = api.MapGroup("/auth").WithTags("Accounts");

        auth.MapGet("/csrf", IssueCsrfToken).Produces(204);
        auth.MapGet("/registration", (IOptions<RegistrationOptions> options) => Results.Ok(new RegistrationStatus(options.Value.IsOpen)))
            .Produces<RegistrationStatus>();
        auth.MapPost("/register", Register).Produces<MeResponse>(201).RequireRateLimiting(RateLimits.Register);
        auth.MapPost("/login", Login).Produces<MeResponse>().RequireRateLimiting(RateLimits.Login);
        auth.MapPost("/logout", Logout).Produces(204).RequireAuthorization();
        auth.MapGet("/me", Me).Produces<MeResponse>().RequireAuthorization();
        auth.MapPatch("/me", UpdateMe).Produces<MeResponse>().RequireAuthorization();
        auth.MapPost("/change-password", ChangePassword).Produces<MeResponse>().RequireAuthorization().RequireRateLimiting(RateLimits.Login);

        return api;
    }

    private static IResult IssueCsrfToken(HttpContext http, IAntiforgery antiforgery, IWebHostEnvironment env)
    {
        WriteCsrfCookie(http, antiforgery, env);
        return Results.NoContent();
    }

    private static async Task<IResult> Register(
        RegisterRequest request, UserManager<Member> users, SignInManager<Member> signIn,
        HttpContext http, IAntiforgery antiforgery, IWebHostEnvironment env, TimeProvider clock,
        IOptions<RegistrationOptions> registration)
    {
        // Sign-up is by invite only. Check the code before anything else, so strangers and bots
        // learn nothing (not even whether an email is already registered).
        if (!registration.Value.IsOpen)
            return Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Sign-up is closed.");
        if (!registration.Value.Accepts(request.InviteCode))
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["inviteCode"] = ["That invite code isn't valid."],
            });

        var errors = new Dictionary<string, string[]>();
        var email = request.Email?.Trim() ?? "";
        var displayName = request.DisplayName?.Trim() ?? "";
        var password = request.Password ?? "";
        var timeZone = string.IsNullOrWhiteSpace(request.TimeZone) ? "UTC" : request.TimeZone.Trim();

        if (!IsValidEmail(email)) errors["email"] = ["Enter a valid email address."];
        if (displayName.Length is < 1 or > AccountRules.MaxDisplayNameLength)
            errors["displayName"] = [$"Display name must be 1–{AccountRules.MaxDisplayNameLength} characters."];
        if (password.Length is < AccountRules.MinPasswordLength or > AccountRules.MaxPasswordLength)
            errors["password"] = [$"Password must be {AccountRules.MinPasswordLength}–{AccountRules.MaxPasswordLength} characters."];
        if (!MemberToday.IsTimeZone(timeZone))
            errors["timeZone"] = ["Unknown time zone."];
        if (errors.Count > 0) return Results.ValidationProblem(errors);

        var member = new Member
        {
            UserName = email,
            Email = email,
            DisplayName = displayName,
            TimeZone = timeZone,
            CreatedAt = clock.GetUtcNow(),
        };

        var result = await users.CreateAsync(member, password);
        if (!result.Succeeded)
        {
            if (result.Errors.Any(e => e.Code is "DuplicateEmail" or "DuplicateUserName"))
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["email"] = ["An account with this email already exists."],
                });

            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["password"] = result.Errors.Select(e => e.Description).ToArray(),
            });
        }

        await SignInAndRefreshCsrf(member, signIn, http, antiforgery, env);
        return Results.Created("/api/v1/auth/me", MeResponse.From(member));
    }

    private static async Task<IResult> Login(
        LoginRequest request, UserManager<Member> users, SignInManager<Member> signIn,
        HttpContext http, IAntiforgery antiforgery, IWebHostEnvironment env)
    {
        var email = request.Email?.Trim() ?? "";
        var password = request.Password ?? "";

        var member = email.Length == 0 ? null : await users.FindByEmailAsync(email);
        if (member is null)
        {
            // Spend the same effort as a real check so timing doesn't reveal which emails exist.
            users.PasswordHasher.VerifyHashedPassword(new Member(), DummyHash.Value, password);
            return InvalidCredentials();
        }

        var check = await signIn.CheckPasswordSignInAsync(member, password, lockoutOnFailure: true);
        if (check.IsLockedOut)
        {
            return Results.Problem(
                statusCode: StatusCodes.Status429TooManyRequests,
                title: "Too many failed attempts. Try again in 15 minutes.");
        }
        if (!check.Succeeded) return InvalidCredentials();

        await SignInAndRefreshCsrf(member, signIn, http, antiforgery, env);
        return Results.Ok(MeResponse.From(member));
    }

    private static async Task<IResult> Logout(
        SignInManager<Member> signIn, HttpContext http, IAntiforgery antiforgery, IWebHostEnvironment env)
    {
        await signIn.SignOutAsync();
        http.User = new ClaimsPrincipal(new ClaimsIdentity());
        WriteCsrfCookie(http, antiforgery, env);
        return Results.NoContent();
    }

    private static async Task<IResult> Me(HttpContext http, UserManager<Member> users)
    {
        var member = await users.GetUserAsync(http.User);
        return member is null ? Results.Unauthorized() : Results.Ok(MeResponse.From(member));
    }

    /// <summary>Change your name, time zone, or which extras show (FR-AUTH-06).</summary>
    private static async Task<IResult> UpdateMe(UpdateMeRequest request, HttpContext http, UserManager<Member> users)
    {
        var member = await users.GetUserAsync(http.User);
        if (member is null) return Results.Unauthorized();

        var displayName = request.DisplayName?.Trim();
        var timeZone = request.TimeZone?.Trim();
        var validation = new Validation()
            .Require(displayName is null || displayName.Length is >= 1 and <= AccountRules.MaxDisplayNameLength, "displayName",
                $"Display name must be 1–{AccountRules.MaxDisplayNameLength} characters.")
            .Require(timeZone is null || MemberToday.IsTimeZone(timeZone), "timeZone", "Unknown time zone.");
        if (!validation.IsValid) return validation.Problem();

        member.DisplayName = displayName ?? member.DisplayName;
        member.TimeZone = timeZone ?? member.TimeZone;
        member.ShowProgressBar = request.ShowProgressBar ?? member.ShowProgressBar;
        member.ShowQuestComplete = request.ShowQuestComplete ?? member.ShowQuestComplete;
        member.ShowHero = request.ShowHero ?? member.ShowHero;

        // Fails only if the account changed in the same instant, e.g. from another device.
        var result = await users.UpdateAsync(member);
        return result.Succeeded ? Results.Ok(MeResponse.From(member)) : Problems.Conflict("Your settings just changed somewhere else. Try again.");
    }

    /// <summary>
    /// Change password (FR-AUTH-09: required after an Operator reset). Other sessions are logged out
    /// (the security stamp changes); this one is signed in again so it stays logged in.
    /// </summary>
    private static async Task<IResult> ChangePassword(
        ChangePasswordRequest request, UserManager<Member> users, SignInManager<Member> signIn,
        HttpContext http, IAntiforgery antiforgery, IWebHostEnvironment env)
    {
        var member = await users.GetUserAsync(http.User);
        if (member is null) return Results.Unauthorized();

        var current = request.CurrentPassword ?? "";
        var next = request.NewPassword ?? "";
        if (next.Length is < AccountRules.MinPasswordLength or > AccountRules.MaxPasswordLength)
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["newPassword"] = [$"Password must be {AccountRules.MinPasswordLength}–{AccountRules.MaxPasswordLength} characters."],
            });
        if (next == current)
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["newPassword"] = ["Choose a password that's different from the current one."],
            });

        if (!await users.CheckPasswordAsync(member, current))
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["currentPassword"] = ["That isn't your current password."],
            });

        var result = await users.ChangePasswordAsync(member, current, next);
        if (!result.Succeeded)
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["newPassword"] = result.Errors.Select(e => e.Description).ToArray(),
            });

        member.MustChangePassword = false;
        await users.UpdateAsync(member);

        await SignInAndRefreshCsrf(member, signIn, http, antiforgery, env);
        return Results.Ok(MeResponse.From(member));
    }

    // FR-AUTH-02: the same message whether the email is unknown or the password is wrong.
    private static IResult InvalidCredentials() =>
        Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Email or password is incorrect.");

    private static async Task SignInAndRefreshCsrf(
        Member member, SignInManager<Member> signIn, HttpContext http, IAntiforgery antiforgery, IWebHostEnvironment env)
    {
        await signIn.SignInAsync(member, isPersistent: true);

        // Antiforgery tokens are tied to the signed-in identity, so issue a new one for the new session.
        http.User = await signIn.CreateUserPrincipalAsync(member);
        WriteCsrfCookie(http, antiforgery, env);
    }

    /// <summary>Puts the request token in a cookie the SPA can read and copy into the X-XSRF-TOKEN header.</summary>
    private static void WriteCsrfCookie(HttpContext http, IAntiforgery antiforgery, IWebHostEnvironment env)
    {
        var tokens = antiforgery.GetAndStoreTokens(http);
        http.Response.Cookies.Append("XSRF-TOKEN", tokens.RequestToken!, new CookieOptions
        {
            HttpOnly = false,
            SameSite = SameSiteMode.Strict,
            Secure = env.IsProduction(),
            Path = "/",
        });
    }

    private static bool IsValidEmail(string email) =>
        email.Length is > 3 and <= 254 && MailAddress.TryCreate(email, out var parsed) && parsed.Address == email;
}
