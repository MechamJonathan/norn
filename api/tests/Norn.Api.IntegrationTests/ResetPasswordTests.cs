using System.Net;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Norn.Api.Modules.Accounts;

namespace Norn.Api.IntegrationTests;

/// <summary>
/// Sessions are re-checked against the security stamp on every request (instead of once a minute),
/// so "logged out everywhere" can be tested without waiting.
/// </summary>
public sealed class ImmediateLogoutFactory : NornApiFactory
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
            services.Configure<SecurityStampValidatorOptions>(o => o.ValidationInterval = TimeSpan.Zero));
    }
}

/// <summary>Operator password reset and change password (FR-AUTH-09).</summary>
public sealed class ResetPasswordTests(ImmediateLogoutFactory factory) : IClassFixture<ImmediateLogoutFactory>
{
    private async Task<(int ExitCode, string Output, string? Temporary)> ResetAsync(string email)
    {
        var output = new StringWriter();
        var exit = await ResetPasswordCommand.RunAsync(factory.Services, email, output, NullLogger.Instance, TimeProvider.System);
        var match = Regex.Match(output.ToString(), @"Temporary password:\s+(\S+)");
        return (exit, output.ToString(), match.Success ? match.Groups[1].Value : null);
    }

    private static Task<HttpResponseMessage> LoginAsync(NornClient client, string email, string password) =>
        client.PostAsync("/api/v1/auth/login", new { email, password });

    private static Task<HttpResponseMessage> ChangeAsync(NornClient client, string current, string next) =>
        client.PostAsync("/api/v1/auth/change-password", new { currentPassword = current, newPassword = next });

    [Fact]
    [Trait("Req", "FR-AUTH-09")]
    public async Task A_reset_logs_the_member_out_and_makes_them_choose_a_new_password()
    {
        var oldSession = factory.CreateNornClient();
        var (email, oldPassword) = await oldSession.RegisterNewMemberAsync();

        var (exit, output, temporary) = await ResetAsync(email);
        exit.ShouldBe(0);
        temporary.ShouldNotBeNull();
        output.ShouldContain("shown only this once");

        // Logged out everywhere.
        (await oldSession.GetAsync("/api/v1/sagas")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);

        // The old password no longer works; the temporary one does, but only for choosing a new one.
        var browser = factory.CreateNornClient();
        (await LoginAsync(browser, email, oldPassword)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await LoginAsync(browser, email, temporary)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await browser.JsonAsync(HttpMethod.Get, "/api/v1/auth/me")).GetProperty("mustChangePassword").GetBoolean().ShouldBeTrue();
        (await browser.GetAsync("/api/v1/sagas")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        // Choosing the new password.
        (await ChangeAsync(browser, "not the temporary one", "a brand new passphrase")).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ChangeAsync(browser, temporary, temporary)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ChangeAsync(browser, temporary, "short")).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var changed = await ChangeAsync(browser, temporary, "a brand new passphrase");
        changed.StatusCode.ShouldBe(HttpStatusCode.OK);

        // This session carries on; the member can use Norn again.
        (await browser.JsonAsync(HttpMethod.Get, "/api/v1/auth/me")).GetProperty("mustChangePassword").GetBoolean().ShouldBeFalse();
        (await browser.GetAsync("/api/v1/sagas")).StatusCode.ShouldBe(HttpStatusCode.OK);

        // The temporary password was one-time.
        (await LoginAsync(factory.CreateNornClient(), email, temporary)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await LoginAsync(factory.CreateNornClient(), email, "a brand new passphrase")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    [Trait("Req", "FR-AUTH-09")]
    public async Task A_reset_clears_a_lockout()
    {
        var (email, _) = await factory.CreateNornClient().RegisterNewMemberAsync();
        var browser = factory.CreateNornClient();
        for (var i = 0; i < 5; i++) await LoginAsync(browser, email, "wrong password, again");
        (await LoginAsync(browser, email, "wrong password, again")).StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);

        var (_, _, temporary) = await ResetAsync(email);

        (await LoginAsync(browser, email, temporary!)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    [Trait("Req", "FR-AUTH-09")]
    public async Task Resetting_an_unknown_email_changes_nothing()
    {
        var (exit, output, temporary) = await ResetAsync("nobody@example.com");

        exit.ShouldBe(1);
        temporary.ShouldBeNull();
        output.ShouldContain("Nothing changed");
    }

    [Fact]
    [Trait("Req", "FR-AUTH-09")]
    public async Task Changing_your_password_logs_out_your_other_sessions_but_not_this_one()
    {
        var phone = factory.CreateNornClient();
        var (email, password) = await phone.RegisterNewMemberAsync();
        var laptop = factory.CreateNornClient();
        (await LoginAsync(laptop, email, password)).EnsureSuccessStatusCode();

        (await ChangeAsync(laptop, password, "another fine passphrase")).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await laptop.GetAsync("/api/v1/sagas")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await phone.GetAsync("/api/v1/sagas")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
