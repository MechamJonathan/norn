using System.Net;

namespace Norn.Api.IntegrationTests;

/// <summary>The backlog: Quests not committed to yet, kept off the board (FR-BACKLOG-01–04, design §7.7).</summary>
public sealed class BacklogTests(NornApiFactory factory) : IClassFixture<NornApiFactory>
{
    private async Task<(NornClient Client, string Saga)> NewSagaAsync()
    {
        var client = factory.CreateNornClient();
        await client.RegisterNewMemberAsync();
        return (client, await client.CreateSagaAsync("Job search", "JOB"));
    }

    [Fact]
    [Trait("Req", "FR-BACKLOG-01")]
    public async Task The_backlog_lists_uncommitted_Quests_as_cards_and_the_board_leaves_them_out()
    {
        var (client, saga) = await NewSagaAsync();
        await client.CreateQuestAsync(saga, "Learn Rust", status: "backlog");
        await client.CreateQuestAsync(saga, "Write a blog post", status: "backlog");
        await client.CreateQuestAsync(saga, "Apply to Acme");

        var backlog = await client.JsonAsync(HttpMethod.Get, $"/api/v1/sagas/{saga}/backlog");

        backlog.GetProperty("saga").GetProperty("key").GetString().ShouldBe("JOB");
        var cards = backlog.GetProperty("quests").EnumerateArray().ToList();
        cards.Select(c => c.GetProperty("title").GetString()).ShouldBe(["Write a blog post", "Learn Rust"]);   // newest on top
        cards[0].GetProperty("key").GetString().ShouldStartWith("JOB-");
        cards[0].GetProperty("status").GetString().ShouldBe("backlog");
        cards[0].GetProperty("version").GetString().ShouldNotBeNullOrEmpty();
        (await client.ColumnAsync(saga, "skuld")).ShouldBe(["Apply to Acme"]);
    }

    [Fact]
    [Trait("Req", "FR-BACKLOG-02")]
    public async Task Reordering_the_backlog_persists()
    {
        var (client, saga) = await NewSagaAsync();
        var c = await client.CreateQuestAsync(saga, "C", status: "backlog");
        var b = await client.CreateQuestAsync(saga, "B", status: "backlog");
        var a = await client.CreateQuestAsync(saga, "A", status: "backlog");   // A, B, C

        (await client.MoveAsync(c, "backlog", aboveId: a, belowId: b)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await client.BacklogAsync(saga)).ShouldBe(["A", "C", "B"]);
    }

    [Fact]
    [Trait("Req", "FR-BACKLOG-03")]
    public async Task Committing_a_Quest_puts_it_at_the_bottom_of_that_column()
    {
        var (client, saga) = await NewSagaAsync();
        var idea = await client.CreateQuestAsync(saga, "Idea", status: "backlog");
        await client.CreateQuestAsync(saga, "Second");
        await client.CreateQuestAsync(saga, "First");   // Skuld: First, Second
        var bottom = (await client.JsonAsync(HttpMethod.Get, $"/api/v1/sagas/{saga}/board"))
            .GetProperty("columns")[0].GetProperty("quests")[1].GetProperty("id").GetString();

        (await client.MoveAsync(idea, "skuld", aboveId: bottom)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await client.ColumnAsync(saga, "skuld")).ShouldBe(["First", "Second", "Idea"]);
        (await client.BacklogAsync(saga)).ShouldBeEmpty();
    }

    [Fact]
    [Trait("Req", "FR-BACKLOG-04")]
    public async Task Sending_a_Quest_back_puts_it_at_the_top_of_the_backlog_and_reopens_it()
    {
        var (client, saga) = await NewSagaAsync();
        var waiting = await client.CreateQuestAsync(saga, "Already waiting", status: "backlog");
        var done = await client.CreateQuestAsync(saga, "Finished, then not", status: "urd");

        var moved = await client.MoveAsync(done, "backlog", belowId: waiting);

        moved.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await client.BacklogAsync(saga)).ShouldBe(["Finished, then not", "Already waiting"]);
        (await client.ColumnAsync(saga, "urd")).ShouldBeEmpty();
        var quest = await client.JsonAsync(HttpMethod.Get, $"/api/v1/quests/{done}");
        quest.GetProperty("status").GetString().ShouldBe("backlog");
        quest.GetProperty("completedAt").ValueKind.ShouldBe(System.Text.Json.JsonValueKind.Null);
    }

    [Fact]
    [Trait("Req", "FR-BACKLOG-01")]
    public async Task A_Saga_that_doesnt_exist_has_no_backlog()
    {
        var (client, _) = await NewSagaAsync();

        (await client.GetAsync($"/api/v1/sagas/{Guid.NewGuid()}/backlog")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
