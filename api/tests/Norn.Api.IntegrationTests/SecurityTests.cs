using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Norn.Api.Shared.Persistence;

namespace Norn.Api.IntegrationTests;

/// <summary>Sign-up by invite only, weak-password rejection, and persisted encryption keys.</summary>
public sealed class SecurityTests(NornApiFactory factory) : IClassFixture<NornApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static object SignUp(string? inviteCode, string password = "quiet lantern by the fjord", string displayName = "New Member") => new
    {
        email = $"signup-{Guid.NewGuid():N}@example.com",
        password,
        displayName,
        timeZone = "UTC",
        inviteCode,
    };

    [Fact]
    [Trait("Req", "NFR-SEC-06")]
    public async Task Sign_up_without_the_invite_code_is_refused_and_creates_nothing()
    {
        var client = factory.CreateNornClient();

        var missing = await client.PostAsync("/api/v1/auth/register", SignUp(inviteCode: null));
        var wrong = await client.PostAsync("/api/v1/auth/register", SignUp(inviteCode: "guess-123"));

        missing.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        wrong.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorsFor(wrong)).ShouldContainKey("inviteCode");
        (await client.GetAsync("/api/v1/auth/me")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    [Trait("Req", "NFR-SEC-06")]
    public async Task Sign_up_with_the_invite_code_works_and_the_status_says_open()
    {
        var client = factory.CreateNornClient();

        var status = await client.JsonAsync(HttpMethod.Get, "/api/v1/auth/registration");
        var response = await client.PostAsync("/api/v1/auth/register", SignUp(NornApiFactory.InviteCode));

        status.GetProperty("open").GetBoolean().ShouldBeTrue();
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Theory]
    [Trait("Req", "NFR-SEC-02")]
    [InlineData("password1234")]          // well-known breached password
    [InlineData("123456789012")]          // number row
    [InlineData("qwertyuiopas")]          // keyboard row
    [InlineData("aaaaaaaaaaaaaa")]        // too few different characters
    [InlineData("Correct Horse Battery Staple")]   // famous example, spaces and case ignored
    public async Task Common_or_easy_passwords_are_refused(string password)
    {
        var response = await factory.CreateNornClient().PostAsync("/api/v1/auth/register", SignUp(NornApiFactory.InviteCode, password));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorsFor(response)).ShouldContainKey("password");
    }

    [Fact]
    [Trait("Req", "NFR-SEC-02")]
    public async Task A_password_built_from_your_own_name_is_refused()
    {
        var response = await factory.CreateNornClient().PostAsync("/api/v1/auth/register",
            SignUp(NornApiFactory.InviteCode, password: "Jonathan2026!", displayName: "Jonathan"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    [Trait("Req", "NFR-SEC-03")]
    public async Task Cookie_encryption_keys_are_stored_in_the_database()
    {
        await factory.CreateNornClient().RegisterNewMemberAsync();

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<NornDbContext>();
        (await db.DataProtectionKeys.CountAsync(Ct)).ShouldBeGreaterThan(0);
    }

    private static async Task<Dictionary<string, string[]>> ErrorsFor(HttpResponseMessage response)
    {
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
        return body.GetProperty("errors").Deserialize<Dictionary<string, string[]>>()!;
    }
}

/// <summary>With no invite code configured (a misconfigured production), sign-up is closed.</summary>
public sealed class ClosedRegistrationTests(ClosedRegistrationFactory factory) : IClassFixture<ClosedRegistrationFactory>
{
    [Fact]
    [Trait("Req", "NFR-SEC-06")]
    public async Task Sign_up_is_closed_without_an_invite_code_configured()
    {
        var client = factory.CreateNornClient();

        var status = await client.JsonAsync(HttpMethod.Get, "/api/v1/auth/registration");
        var response = await client.PostAsync("/api/v1/auth/register", new
        {
            email = "someone@example.com", password = "quiet lantern by the fjord", displayName = "X", timeZone = "UTC", inviteCode = "",
        });

        status.GetProperty("open").GetBoolean().ShouldBeFalse();
        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }
}

/// <summary>Per-IP rate limits with real, low numbers (NFR-SEC-06).</summary>
public sealed class RateLimitTests(StrictRateLimitFactory factory) : IClassFixture<StrictRateLimitFactory>
{
    [Fact]
    [Trait("Req", "NFR-SEC-06")]
    public async Task Too_many_sign_up_attempts_from_one_IP_get_429()
    {
        var client = factory.CreateNornClient();
        var statuses = new List<HttpStatusCode>();

        for (var i = 0; i < 4; i++)
        {
            var response = await client.PostAsync("/api/v1/auth/register", new
            {
                email = $"burst-{Guid.NewGuid():N}@example.com", password = "quiet lantern by the fjord",
                displayName = "Bot", timeZone = "UTC", inviteCode = "wrong",
            });
            statuses.Add(response.StatusCode);
        }

        statuses.Take(3).ShouldAllBe(s => s == HttpStatusCode.BadRequest);   // limit is 3 per hour here
        statuses[3].ShouldBe(HttpStatusCode.TooManyRequests);
    }

    [Fact]
    [Trait("Req", "NFR-SEC-06")]
    public async Task Too_many_login_attempts_from_one_IP_get_429()
    {
        var client = factory.CreateNornClient();
        HttpStatusCode last = default;

        for (var i = 0; i < 4; i++)
            last = (await client.PostAsync("/api/v1/auth/login", new { email = $"x{i}@example.com", password = "whatever password" })).StatusCode;

        last.ShouldBe(HttpStatusCode.TooManyRequests);
    }
}
