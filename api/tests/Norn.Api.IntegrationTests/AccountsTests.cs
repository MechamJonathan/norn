using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Norn.Api.IntegrationTests;

public sealed class AccountsTests(NornApiFactory factory) : IClassFixture<NornApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    [Trait("Req", "FR-AUTH-01")]
    public async Task Register_creates_an_account_and_logs_in()
    {
        var client = factory.CreateNornClient();
        var email = $"new-{Guid.NewGuid():N}@example.com";

        var response = await client.PostAsync("/api/v1/auth/register",
            new { email, password = "a long enough password", displayName = "Jonathan", timeZone = "America/Denver", inviteCode = NornApiFactory.InviteCode });

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var me = await client.GetAsync("/api/v1/auth/me");
        me.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await me.Content.ReadFromJsonAsync<JsonElement>(Ct);
        body.GetProperty("email").GetString().ShouldBe(email);
        body.GetProperty("displayName").GetString().ShouldBe("Jonathan");
        body.GetProperty("timeZone").GetString().ShouldBe("America/Denver");
    }

    [Fact]
    [Trait("Req", "FR-AUTH-01")]
    public async Task Register_with_an_existing_email_is_rejected()
    {
        var first = factory.CreateNornClient();
        var (email, _) = await first.RegisterNewMemberAsync();

        var second = factory.CreateNornClient();
        var response = await second.PostAsync("/api/v1/auth/register",
            new { email, password = "another long password", displayName = "Copy", timeZone = "UTC", inviteCode = NornApiFactory.InviteCode });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorsFor(response)).ShouldContainKey("email");
    }

    [Fact]
    [Trait("Req", "NFR-SEC-02")]
    public async Task Register_with_a_short_password_says_which_rule_it_breaks()
    {
        var client = factory.CreateNornClient();

        var response = await client.PostAsync("/api/v1/auth/register",
            new { email = $"short-{Guid.NewGuid():N}@example.com", password = "short", displayName = "X", timeZone = "UTC", inviteCode = NornApiFactory.InviteCode });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorsFor(response)).ShouldContainKey("password");
    }

    [Fact]
    [Trait("Req", "FR-AUTH-02")]
    public async Task Login_succeeds_with_correct_credentials()
    {
        var (email, password) = await factory.CreateNornClient().RegisterNewMemberAsync();
        var client = factory.CreateNornClient();

        var response = await client.PostAsync("/api/v1/auth/login", new { email, password });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await client.GetAsync("/api/v1/auth/me")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    [Trait("Req", "FR-AUTH-02")]
    public async Task Wrong_password_and_unknown_email_get_the_same_answer()
    {
        var (email, _) = await factory.CreateNornClient().RegisterNewMemberAsync();
        var client = factory.CreateNornClient();

        var wrongPassword = await client.PostAsync("/api/v1/auth/login", new { email, password = "not the right password" });
        var unknownEmail = await client.PostAsync("/api/v1/auth/login",
            new { email = $"nobody-{Guid.NewGuid():N}@example.com", password = "not the right password" });

        wrongPassword.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        unknownEmail.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await TitleOf(wrongPassword)).ShouldBe("Email or password is incorrect.");
        (await TitleOf(unknownEmail)).ShouldBe("Email or password is incorrect.");
    }

    [Fact]
    [Trait("Req", "FR-AUTH-05")]
    public async Task Five_failed_logins_lock_the_account_even_for_the_right_password()
    {
        var (email, password) = await factory.CreateNornClient().RegisterNewMemberAsync();
        var client = factory.CreateNornClient();

        for (var i = 0; i < 5; i++)
            await client.PostAsync("/api/v1/auth/login", new { email, password = "wrong password attempt" });
        var response = await client.PostAsync("/api/v1/auth/login", new { email, password });

        response.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
    }

    [Fact]
    [Trait("Req", "FR-AUTH-03")]
    public async Task Logout_ends_the_session()
    {
        var client = factory.CreateNornClient();
        await client.RegisterNewMemberAsync();

        var response = await client.PostAsync("/api/v1/auth/logout");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await client.GetAsync("/api/v1/auth/me")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    [Trait("Req", "FR-AUTH-04")]
    public async Task Me_without_logging_in_is_401_not_a_redirect()
    {
        var response = await factory.CreateNornClient().GetAsync("/api/v1/auth/me");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    [Trait("Req", "NFR-SEC-03")]
    public async Task State_changing_requests_without_a_CSRF_token_are_rejected()
    {
        var response = await factory.CreateNornClient().PostAsync("/api/v1/auth/register",
            new { email = $"csrf-{Guid.NewGuid():N}@example.com", password = "a long enough password", displayName = "X", timeZone = "UTC", inviteCode = NornApiFactory.InviteCode },
            withCsrf: false);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    private static async Task<Dictionary<string, string[]>> ErrorsFor(HttpResponseMessage response)
    {
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
        return body.GetProperty("errors").Deserialize<Dictionary<string, string[]>>()!;
    }

    private static async Task<string?> TitleOf(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("title").GetString();
}
