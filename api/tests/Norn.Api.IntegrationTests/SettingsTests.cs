using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Norn.Api.IntegrationTests;

/// <summary>PATCH /auth/me: name, time zone and which extras show (FR-AUTH-06).</summary>
[Trait("Req", "FR-AUTH-06")]
public sealed class SettingsTests(ClockedApiFactory factory) : IClassFixture<ClockedApiFactory>
{
    private const string Me = "/api/v1/auth/me";

    private async Task<NornClient> MemberAsync()
    {
        var client = factory.CreateNornClient();
        await client.RegisterNewMemberAsync();   // "Test Member" in America/Denver
        return client;
    }

    [Fact]
    public async Task Settings_change_one_at_a_time_and_are_remembered()
    {
        var client = await MemberAsync();
        var before = await client.JsonAsync(HttpMethod.Get, Me);
        foreach (var extra in new[] { "showProgressBar", "showQuestComplete", "showHero" })
            before.GetProperty(extra).GetBoolean().ShouldBeTrue($"{extra} starts on");

        await client.JsonAsync(HttpMethod.Patch, Me, new { displayName = "  Astrid  " });
        await client.JsonAsync(HttpMethod.Patch, Me, new { timeZone = "Europe/Oslo" });
        await client.JsonAsync(HttpMethod.Patch, Me, new { showHero = false });

        var after = await client.JsonAsync(HttpMethod.Get, Me);
        after.GetProperty("displayName").GetString().ShouldBe("Astrid");
        after.GetProperty("timeZone").GetString().ShouldBe("Europe/Oslo");
        after.GetProperty("showHero").GetBoolean().ShouldBeFalse();
        after.GetProperty("showProgressBar").GetBoolean().ShouldBeTrue();
        after.GetProperty("email").GetString().ShouldBe(before.GetProperty("email").GetString());

        await client.JsonAsync(HttpMethod.Patch, Me, new { showHero = true });
        (await client.JsonAsync(HttpMethod.Get, Me)).GetProperty("showHero").GetBoolean().ShouldBeTrue();
    }

    [Fact]
    public async Task Todays_groups_follow_the_new_time_zone()
    {
        // Noon UTC: the same date in Denver, but already tomorrow in Kiritimati (UTC+14).
        factory.Clock.Offset = TimeProvider.System.GetUtcNow().UtcDateTime.Date.AddDays(3).AddHours(12) - TimeProvider.System.GetUtcNow().UtcDateTime;
        try
        {
            var client = await MemberAsync();
            var saga = await client.CreateSagaAsync("Job search", "JOB");
            var quest = await client.CreateQuestAsync(saga, "Apply to Acme");
            var denver = (await client.JsonAsync(HttpMethod.Get, "/api/v1/today")).GetProperty("today").GetString();
            await client.JsonAsync(HttpMethod.Patch, $"/api/v1/quests/{quest}", new { dueDate = denver });
            (await client.JsonAsync(HttpMethod.Get, "/api/v1/today")).GetProperty("dueToday").GetArrayLength().ShouldBe(1);

            await client.JsonAsync(HttpMethod.Patch, Me, new { timeZone = "Pacific/Kiritimati" });

            var view = await client.JsonAsync(HttpMethod.Get, "/api/v1/today");
            view.GetProperty("dueToday").GetArrayLength().ShouldBe(0);
            view.GetProperty("overdue").GetArrayLength().ShouldBe(1);
        }
        finally
        {
            factory.Clock.Offset = TimeSpan.Zero;
        }
    }

    [Fact]
    public async Task Bad_values_are_refused_and_nothing_changes()
    {
        var client = await MemberAsync();

        foreach (var (field, body) in new (string, object)[]
        {
            ("displayName", new { displayName = "   ", showHero = false }),
            ("displayName", new { displayName = new string('x', 81) }),
            ("timeZone", new { timeZone = "Mars/Olympus_Mons" }),
            ("timeZone", new { timeZone = "Mountain Standard Time" }),
        })
        {
            var response = await client.PatchAsync(Me, body);
            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            var problem = await response.Content.ReadFromJsonAsync<JsonElement>(TestContext.Current.CancellationToken);
            problem.GetProperty("errors").TryGetProperty(field, out _).ShouldBeTrue();
        }

        var me = await client.JsonAsync(HttpMethod.Get, Me);
        me.GetProperty("displayName").GetString().ShouldBe("Test Member");
        me.GetProperty("timeZone").GetString().ShouldBe("America/Denver");
        me.GetProperty("showHero").GetBoolean().ShouldBeTrue();
    }

    [Fact]
    public async Task Settings_belong_to_the_signed_in_member_only()
    {
        var alice = await MemberAsync();
        var bob = await MemberAsync();
        await bob.JsonAsync(HttpMethod.Patch, Me, new { displayName = "Bob", showHero = false });

        (await alice.JsonAsync(HttpMethod.Get, Me)).GetProperty("displayName").GetString().ShouldBe("Test Member");
        (await alice.JsonAsync(HttpMethod.Get, Me)).GetProperty("showHero").GetBoolean().ShouldBeTrue();
        (await factory.CreateNornClient().PatchAsync(Me, new { displayName = "Nobody" })).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
