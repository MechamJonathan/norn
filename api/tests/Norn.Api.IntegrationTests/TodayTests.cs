using System.Text.Json;

namespace Norn.Api.IntegrationTests;

/// <summary>GET /today: what needs the member today, across their Sagas (FR-TODAY-01–03).</summary>
public sealed class TodayTests(ClockedApiFactory factory) : IClassFixture<ClockedApiFactory>
{
    /// <summary>Sets the API's clock. Only ever forward: sign-in keys made now aren't valid at an earlier moment.</summary>
    private void SetNow(DateTimeOffset utc) => factory.Clock.Offset = utc - TimeProvider.System.GetUtcNow();

    private static async Task<string> DueAsync(NornClient client, string saga, string title, DateOnly due, string status = "skuld")
    {
        var quest = await client.CreateQuestAsync(saga, title, status);
        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/quests/{quest}", new { dueDate = due.ToString("yyyy-MM-dd") });
        return quest;
    }

    private static string[] Titles(JsonElement view, string group) =>
        view.GetProperty(group).EnumerateArray().Select(i => i.GetProperty("quest").GetProperty("title").GetString()!).ToArray();

    private static Task<JsonElement> TodayAsync(NornClient client) => client.JsonAsync(HttpMethod.Get, "/api/v1/today");

    [Fact]
    [Trait("Req", "FR-TODAY-02")]
    public async Task A_Quest_due_today_turns_overdue_at_midnight_in_the_members_time_zone()
    {
        // Midnight UTC, a few days ahead. Denver is 6 or 7 hours behind, so 05:00 UTC is still the evening before there,
        // and 08:00 UTC is after its midnight. (The exact minute is a unit test: MemberTodayTests, design §10.2.)
        var midnightUtc = new DateTimeOffset(TimeProvider.System.GetUtcNow().UtcDateTime.Date.AddDays(3), TimeSpan.Zero);
        var denverToday = DateOnly.FromDateTime(midnightUtc.UtcDateTime).AddDays(-1);
        try
        {
            SetNow(midnightUtc.AddHours(5));
            var client = factory.CreateNornClient();
            await client.RegisterNewMemberAsync();   // test members live in America/Denver
            var saga = await client.CreateSagaAsync("Job search", "JOB");
            await DueAsync(client, saga, "Apply to Acme", denverToday);

            var before = await TodayAsync(client);
            before.GetProperty("today").GetString().ShouldBe(denverToday.ToString("yyyy-MM-dd"));
            Titles(before, "dueToday").ShouldBe(["Apply to Acme"]);
            Titles(before, "overdue").ShouldBeEmpty();

            SetNow(midnightUtc.AddHours(8));
            var after = await TodayAsync(client);
            after.GetProperty("today").GetString().ShouldBe(denverToday.AddDays(1).ToString("yyyy-MM-dd"));
            Titles(after, "overdue").ShouldBe(["Apply to Acme"]);
            Titles(after, "dueToday").ShouldBeEmpty();
        }
        finally
        {
            factory.Clock.Offset = TimeSpan.Zero;
        }
    }

    [Fact]
    [Trait("Req", "FR-TODAY-01")]
    public async Task It_gathers_every_active_Saga_and_leaves_out_completed_ones()
    {
        var client = factory.CreateNornClient();
        await client.RegisterNewMemberAsync();
        var job = await client.CreateSagaAsync("Job search", "JOB");
        var thesis = await client.CreateSagaAsync("Thesis", "THES");
        var old = await client.CreateSagaAsync("Old", "OLD");
        var today = DateOnly.Parse((await TodayAsync(client)).GetProperty("today").GetString()!);

        await DueAsync(client, job, "Email recruiter", today.AddDays(-3), "backlog");   // a deadline counts before it's on the board
        await client.CreateQuestAsync(thesis, "Write chapter 2", "verdandi");
        await client.CreateQuestAsync(thesis, "Someday");
        await DueAsync(client, thesis, "Handed in", today.AddDays(-1), "urd");
        await DueAsync(client, old, "Forgotten", today.AddDays(-9));
        await client.JsonAsync(HttpMethod.Post, $"/api/v1/sagas/{old}/archive");

        var view = await TodayAsync(client);

        Titles(view, "overdue").ShouldBe(["Email recruiter"]);
        Titles(view, "dueToday").ShouldBeEmpty();
        Titles(view, "inProgress").ShouldBe(["Write chapter 2"]);
        var item = view.GetProperty("overdue")[0];
        item.GetProperty("saga").GetProperty("name").GetString().ShouldBe("Job search");
        item.GetProperty("quest").GetProperty("key").GetString().ShouldBe("JOB-1");
        item.GetProperty("quest").GetProperty("dueState").GetString().ShouldBe("overdue");
        view.GetProperty("inProgress")[0].GetProperty("quest").GetProperty("key").GetString().ShouldBe("THES-1");
    }

    [Fact]
    [Trait("Req", "FR-TODAY-03")]
    public async Task A_Quest_can_be_moved_with_the_version_Today_gave_and_leaves_once_done()
    {
        var client = factory.CreateNornClient();
        await client.RegisterNewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        await client.CreateQuestAsync(saga, "Finished before", "urd");
        var quest = await client.CreateQuestAsync(saga, "Apply to Acme", "verdandi");

        var version = (await TodayAsync(client)).GetProperty("inProgress")[0].GetProperty("quest").GetProperty("version").GetString();
        (await client.MoveAsync(quest, "urd", version: $"\"{version}\"")).EnsureSuccessStatusCode();   // no neighbours: Today doesn't show them

        Titles(await TodayAsync(client), "inProgress").ShouldBeEmpty();
        (await client.ColumnAsync(saga, "urd")).ShouldBe(["Finished before", "Apply to Acme"]);         // it goes to the bottom
    }
}
