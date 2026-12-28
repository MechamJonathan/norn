using System.Text.Json;

namespace Norn.Api.IntegrationTests;

/// <summary>What a card says besides its title: due state, time in its column, and notes (FR-QUEST-05, FR-QUEST-13).</summary>
public sealed class CardSignalsTests(ClockedApiFactory factory) : IClassFixture<ClockedApiFactory>
{
    /// <summary>
    /// Sets the API's clock. Only ever forward: sign-in keys made now aren't valid at an earlier moment.
    /// </summary>
    private void SetNow(DateTimeOffset utc) => factory.Clock.Offset = utc - TimeProvider.System.GetUtcNow();

    /// <summary>A day a little in the future, at midnight UTC, to build test moments from.</summary>
    private static DateTimeOffset Day => new(TimeProvider.System.GetUtcNow().UtcDateTime.Date.AddDays(3), TimeSpan.Zero);

    private static string Date(DateOnly d) => d.ToString("yyyy-MM-dd");

    private async Task<(NornClient Client, string SagaId)> MemberInDenverAsync()
    {
        var client = factory.CreateNornClient();
        await client.RegisterNewMemberAsync();   // test members live in America/Denver
        return (client, await client.CreateSagaAsync("Job search", "JOB"));
    }

    private static async Task<JsonElement> CardAsync(NornClient client, string sagaId, string questId)
    {
        var board = await client.JsonAsync(HttpMethod.Get, $"/api/v1/sagas/{sagaId}/board");
        var backlog = await client.JsonAsync(HttpMethod.Get, $"/api/v1/sagas/{sagaId}/backlog");
        return board.GetProperty("columns").EnumerateArray().SelectMany(c => c.GetProperty("quests").EnumerateArray())
            .Concat(backlog.GetProperty("quests").EnumerateArray())
            .Single(q => q.GetProperty("id").GetString() == questId);
    }

    [Fact]
    [Trait("Req", "FR-QUEST-05")]
    public async Task Cards_say_whether_they_are_overdue_due_denverTodayor_due_soon_in_the_members_time_zone()
    {
        // 06:30 UTC is 23:30 the evening before in Denver (design §10.2), so Denver's today is the day before.
        SetNow(Day.AddHours(6.5));
        var denverToday = DateOnly.FromDateTime(Day.UtcDateTime).AddDays(-1);
        var (client, saga) = await MemberInDenverAsync();
        async Task<string> Due(string title, string due, string status = "skuld")
        {
            var quest = await client.CreateQuestAsync(saga, title, status);
            await client.JsonAsync(HttpMethod.Patch, $"/api/v1/quests/{quest}", new { dueDate = due });
            return quest;
        }

        var overdue = await Due("Overdue", Date(denverToday.AddDays(-1)));
        var today = await Due("Today", Date(denverToday));
        var soon = await Due("Soon", Date(denverToday.AddDays(2)));
        var week = await Due("This week", Date(denverToday.AddDays(7)));
        var later = await Due("Later", Date(denverToday.AddDays(8)));
        var done = await Due("Done", Date(denverToday.AddDays(-1)), "urd");
        var someday = await Due("Someday", Date(denverToday.AddDays(-1)), "backlog");
        string State(JsonElement card) => card.GetProperty("dueState").GetString()!;

        State(await CardAsync(client, saga, overdue)).ShouldBe("overdue");
        State(await CardAsync(client, saga, today)).ShouldBe("today");
        State(await CardAsync(client, saga, soon)).ShouldBe("soon");
        State(await CardAsync(client, saga, week)).ShouldBe("thisWeek");
        State(await CardAsync(client, saga, later)).ShouldBe("upcoming");
        State(await CardAsync(client, saga, done)).ShouldBe("none");          // done is never overdue (FR-QUEST-05)
        State(await CardAsync(client, saga, someday)).ShouldBe("overdue");    // backlog cards say so too

        SetNow(Day.AddHours(7).AddMinutes(1));   // 00:01 in Denver: a new day
        State(await CardAsync(client, saga, today)).ShouldBe("overdue");
        factory.Clock.Offset = TimeSpan.Zero;
    }

    [Fact]
    [Trait("Req", "FR-QUEST-13")]
    public async Task Cards_know_when_they_entered_their_column_and_how_many_notes_they_have()
    {
        SetNow(Day.AddHours(12));
        var (client, saga) = await MemberInDenverAsync();
        var quest = await client.CreateQuestAsync(saga, "Apply to Acme");
        var other = await client.CreateQuestAsync(saga, "Other", "verdandi");

        DateTimeOffset? Since(JsonElement card) => card.GetProperty("inColumnSince").GetDateTimeOffset();

        Since(await CardAsync(client, saga, quest))!.Value.ShouldBe(Day.AddHours(12), TimeSpan.FromSeconds(5));

        SetNow(Day.AddDays(3).AddHours(9));
        (await client.MoveAsync(quest, "verdandi")).EnsureSuccessStatusCode();
        SetNow(Day.AddDays(4).AddHours(9));
        (await client.MoveAsync(quest, "verdandi", belowId: other)).EnsureSuccessStatusCode();   // a reorder doesn't reset it
        Since(await CardAsync(client, saga, quest))!.Value.ShouldBe(Day.AddDays(3).AddHours(9), TimeSpan.FromSeconds(5));

        (await CardAsync(client, saga, quest)).GetProperty("noteCount").GetInt32().ShouldBe(0);
        await client.JsonAsync(HttpMethod.Post, $"/api/v1/quests/{quest}/log", new { body = "Applied." });
        await client.JsonAsync(HttpMethod.Post, $"/api/v1/quests/{quest}/log", new { body = "Recruiter replied." });
        (await CardAsync(client, saga, quest)).GetProperty("noteCount").GetInt32().ShouldBe(2);
        factory.Clock.Offset = TimeSpan.Zero;
    }
}
