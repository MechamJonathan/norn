using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Norn.Api.Shared.Persistence;

namespace Norn.Api.IntegrationTests;

/// <summary>
/// Conflict-safe ordering (design §7, FR-BOARD-07, NFR-DATA-01/02). "Tabs" are separate clients logged in
/// as the same member. A tab that loaded the board earlier sends what it saw then: the Quest's version
/// and the neighbours around the drop point.
/// </summary>
public sealed class ConflictSafeMovesTests(NornApiFactory factory) : IClassFixture<NornApiFactory>
{
    private async Task<(NornClient Tab1, NornClient Tab2, string Saga)> TwoTabsAsync()
    {
        var tab1 = factory.CreateNornClient();
        var (email, password) = await tab1.RegisterNewMemberAsync();
        var tab2 = factory.CreateNornClient();
        (await tab2.PostAsync("/api/v1/auth/login", new { email, password })).EnsureSuccessStatusCode();
        var saga = await tab1.CreateSagaAsync("Job search", "JOB");
        return (tab1, tab2, saga);
    }

    private static async Task<JsonElement> ProblemAsync(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

    // ── Versions (design §6.4) ─────────────────────────────────────────────

    [Fact]
    [Trait("Req", "NFR-DATA-01")]
    public async Task Every_Quest_comes_with_its_version()
    {
        var (tab, _, saga) = await TwoTabsAsync();
        var quest = await tab.CreateQuestAsync(saga, "Apply to Acme");

        var response = await tab.GetAsync($"/api/v1/quests/{quest}");
        var etag = response.Headers.ETag?.Tag;
        etag.ShouldNotBeNull();
        var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        $"\"{body.GetProperty("version").GetString()}\"".ShouldBe(etag);

        var board = await tab.JsonAsync(HttpMethod.Get, $"/api/v1/sagas/{saga}/board");
        var card = board.GetProperty("columns")[0].GetProperty("quests")[0];
        card.GetProperty("version").GetString().ShouldBe(body.GetProperty("version").GetString());
    }

    [Fact]
    [Trait("Req", "NFR-DATA-01")]
    public async Task Changing_a_Quest_without_its_version_is_refused()
    {
        var (tab, _, saga) = await TwoTabsAsync();
        var quest = await tab.CreateQuestAsync(saga, "Apply to Acme");

        (await tab.SendAsync(HttpMethod.Patch, $"/api/v1/quests/{quest}", new { title = "x" }, ifMatch: ""))
            .StatusCode.ShouldBe(HttpStatusCode.PreconditionRequired);
        (await tab.SendAsync(HttpMethod.Delete, $"/api/v1/quests/{quest}", ifMatch: ""))
            .StatusCode.ShouldBe(HttpStatusCode.PreconditionRequired);
        (await tab.SendAsync(HttpMethod.Post, $"/api/v1/quests/{quest}/move", new { toStatus = "urd" }, ifMatch: ""))
            .StatusCode.ShouldBe(HttpStatusCode.PreconditionRequired);
    }

    [Fact]
    [Trait("Req", "NFR-DATA-01")]
    public async Task An_edit_based_on_an_old_version_never_overwrites_a_newer_one()
    {
        var (tab1, tab2, saga) = await TwoTabsAsync();
        var quest = await tab1.CreateQuestAsync(saga, "Apply to Acme");
        var seenByBoth = await tab1.VersionAsync(quest);

        var first = await tab1.SendAsync(HttpMethod.Patch, $"/api/v1/quests/{quest}", new { title = "Tab 1's title" }, ifMatch: seenByBoth);
        first.StatusCode.ShouldBe(HttpStatusCode.OK);
        first.Headers.ETag?.Tag.ShouldNotBe(seenByBoth);

        // Tab 2 still has the old version: refused, and told what the Quest looks like now.
        var second = await tab2.SendAsync(HttpMethod.Patch, $"/api/v1/quests/{quest}", new { title = "Tab 2's title" }, ifMatch: seenByBoth);
        second.StatusCode.ShouldBe(HttpStatusCode.PreconditionFailed);
        (await ProblemAsync(second)).GetProperty("quest").GetProperty("title").GetString().ShouldBe("Tab 1's title");

        (await tab2.SendAsync(HttpMethod.Delete, $"/api/v1/quests/{quest}", ifMatch: seenByBoth))
            .StatusCode.ShouldBe(HttpStatusCode.PreconditionFailed);
        (await tab1.JsonAsync(HttpMethod.Get, $"/api/v1/quests/{quest}")).GetProperty("title").GetString().ShouldBe("Tab 1's title");
    }

    // ── Moves (design §7.9) ────────────────────────────────────────────────

    [Fact]
    [Trait("Req", "FR-BOARD-07")]
    public async Task S4_two_tabs_move_the_same_card_the_first_wins_and_the_second_is_told()
    {
        var (tab1, tab2, saga) = await TwoTabsAsync();
        var quest = await tab1.CreateQuestAsync(saga, "Apply to Acme");
        var seenByBoth = await tab1.VersionAsync(quest);

        (await tab1.MoveAsync(quest, "verdandi", version: seenByBoth)).StatusCode.ShouldBe(HttpStatusCode.OK);
        var late = await tab2.MoveAsync(quest, "urd", version: seenByBoth);

        late.StatusCode.ShouldBe(HttpStatusCode.PreconditionFailed);
        (await tab1.ColumnAsync(saga, "verdandi")).ShouldBe(["Apply to Acme"]);   // tab 1's move was not lost
        (await tab1.ColumnAsync(saga, "urd")).ShouldBeEmpty();
    }

    [Fact]
    [Trait("Req", "FR-BOARD-07")]
    public async Task S4_at_the_same_moment_exactly_one_move_of_the_same_card_wins()
    {
        var (tab1, tab2, saga) = await TwoTabsAsync();
        for (var round = 0; round < 5; round++)
        {
            var quest = await tab1.CreateQuestAsync(saga, $"Card {round}");
            var seenByBoth = await tab1.VersionAsync(quest);

            var results = await Task.WhenAll(
                tab1.MoveAsync(quest, "verdandi", version: seenByBoth),
                tab2.MoveAsync(quest, "urd", version: seenByBoth));

            results.Select(r => r.StatusCode).OrderBy(c => c)
                .ShouldBe([HttpStatusCode.OK, HttpStatusCode.PreconditionFailed]);
        }
    }

    /// <summary>With filters on, only A and D are on screen. B and C are hidden between them and keep their order.</summary>
    [Fact]
    [Trait("Req", "FR-FILTER-01")]
    public async Task S8_a_card_dropped_between_two_visible_cards_lands_between_them_in_the_full_order()
    {
        var (tab, _, saga) = await TwoTabsAsync();
        var moving = await tab.CreateQuestAsync(saga, "X", "verdandi");
        var d = await tab.CreateQuestAsync(saga, "D");      // each new Quest goes on top
        await tab.CreateQuestAsync(saga, "C");
        await tab.CreateQuestAsync(saga, "B");
        var a = await tab.CreateQuestAsync(saga, "A");

        (await tab.MoveAsync(moving, "skuld", aboveId: a, belowId: d)).EnsureSuccessStatusCode();
        (await tab.ColumnAsync(saga, "skuld")).ShouldBe(["A", "X", "B", "C", "D"]);

        // Dropped above the first visible card, D this time: right before it.
        (await tab.MoveAsync(moving, "skuld", belowId: d)).EnsureSuccessStatusCode();
        (await tab.ColumnAsync(saga, "skuld")).ShouldBe(["A", "B", "C", "X", "D"]);
    }

    /// <summary>
    /// The two-tab test (design §7.5). Both tabs see A, B. Tab 1 drops X between them; tab 2, not yet
    /// refreshed, drops Y between them too. Both moves are kept: Y lands directly under A, where tab 2 put it.
    /// </summary>
    [Fact]
    [Trait("Req", "FR-BOARD-07")]
    public async Task S5_two_tabs_drop_cards_into_the_same_gap_and_both_are_kept()
    {
        var (tab1, tab2, saga) = await TwoTabsAsync();
        var b = await tab1.CreateQuestAsync(saga, "B");
        var a = await tab1.CreateQuestAsync(saga, "A");
        var x = await tab1.CreateQuestAsync(saga, "X", status: "verdandi");
        var y = await tab1.CreateQuestAsync(saga, "Y", status: "verdandi");

        (await tab1.MoveAsync(x, "skuld", aboveId: a, belowId: b)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await tab2.MoveAsync(y, "skuld", aboveId: a, belowId: b)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await tab1.ColumnAsync(saga, "skuld")).ShouldBe(["A", "Y", "X", "B"]);
    }

    [Fact]
    [Trait("Req", "NFR-DATA-02")]
    public async Task S5_many_drops_into_the_same_gap_at_once_all_land_and_nothing_is_lost()
    {
        var (tab1, tab2, saga) = await TwoTabsAsync();
        var b = await tab1.CreateQuestAsync(saga, "B");
        var a = await tab1.CreateQuestAsync(saga, "A");
        var cards = new List<string>();
        for (var i = 0; i < 8; i++) cards.Add(await tab1.CreateQuestAsync(saga, $"C{i}", status: "verdandi"));

        var results = await Task.WhenAll(cards.Select((id, i) => (i % 2 == 0 ? tab1 : tab2).MoveAsync(id, "skuld", aboveId: a, belowId: b)));

        results.ShouldAllBe(r => r.StatusCode == HttpStatusCode.OK);
        var column = await tab1.ColumnAsync(saga, "skuld");
        column.Count.ShouldBe(10);
        column.Distinct().Count().ShouldBe(10);
        column[0].ShouldBe("A");
        column[^1].ShouldBe("B");
    }

    [Fact]
    [Trait("Req", "FR-BOARD-07")]
    public async Task S3_two_tabs_move_different_cards_at_once_and_both_succeed()
    {
        var (tab1, tab2, saga) = await TwoTabsAsync();
        var first = await tab1.CreateQuestAsync(saga, "First");
        var second = await tab1.CreateQuestAsync(saga, "Second");

        var results = await Task.WhenAll(tab1.MoveAsync(first, "verdandi"), tab2.MoveAsync(second, "urd"));

        results.ShouldAllBe(r => r.StatusCode == HttpStatusCode.OK);
        (await tab1.ColumnAsync(saga, "verdandi")).ShouldBe(["First"]);
        (await tab1.ColumnAsync(saga, "urd")).ShouldBe(["Second"]);
    }

    [Fact]
    [Trait("Req", "FR-BOARD-07")]
    public async Task S6_dropping_next_to_a_card_that_was_deleted_is_a_conflict()
    {
        var (tab1, tab2, saga) = await TwoTabsAsync();
        var moving = await tab1.CreateQuestAsync(saga, "Moving", status: "verdandi");
        var neighbour = await tab1.CreateQuestAsync(saga, "Neighbour");
        (await tab1.DeleteAsync($"/api/v1/quests/{neighbour}")).EnsureSuccessStatusCode();

        var response = await tab2.MoveAsync(moving, "skuld", aboveId: neighbour);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Fact]
    [Trait("Req", "NFR-SEC-01")]
    public async Task S12_another_members_card_as_a_neighbour_looks_exactly_like_a_missing_one()
    {
        var (tab, _, saga) = await TwoTabsAsync();
        var moving = await tab.CreateQuestAsync(saga, "Moving", status: "verdandi");
        var (other, _, otherSaga) = await TwoTabsAsync();
        var theirs = await other.CreateQuestAsync(otherSaga, "Theirs");

        var withTheirs = await tab.MoveAsync(moving, "skuld", aboveId: theirs);
        var withMissing = await tab.MoveAsync(moving, "skuld", aboveId: Guid.NewGuid().ToString());

        withTheirs.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        withMissing.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ProblemAsync(withTheirs)).GetProperty("title").GetString()
            .ShouldBe((await ProblemAsync(withMissing)).GetProperty("title").GetString());
    }

    /// <summary>"X below Y" and "Y below X" at the same moment must never deadlock or lose a card.</summary>
    [Fact]
    [Trait("Req", "NFR-DATA-02")]
    public async Task S7_crossing_moves_never_deadlock_or_lose_a_card()
    {
        var (tab1, tab2, saga) = await TwoTabsAsync();
        var x = await tab1.CreateQuestAsync(saga, "X");
        var y = await tab1.CreateQuestAsync(saga, "Y");

        for (var round = 0; round < 10; round++)
        {
            var results = await Task.WhenAll(
                tab1.MoveAsync(x, "skuld", aboveId: y),
                tab2.MoveAsync(y, "skuld", aboveId: x));

            results.ShouldAllBe(r => r.StatusCode == HttpStatusCode.OK
                                     || r.StatusCode == HttpStatusCode.Conflict
                                     || r.StatusCode == HttpStatusCode.PreconditionFailed);
            (await tab1.ColumnAsync(saga, "skuld")).OrderBy(t => t).ShouldBe(["X", "Y"]);
        }
    }

    /// <summary>
    /// Dropping card after card into the same spot makes order keys longer. Past 32 characters the
    /// column is renumbered with short keys, and the order stays exactly the same (design §7.6).
    /// </summary>
    [Fact]
    [Trait("Req", "NFR-DATA-02")]
    public async Task S10_keys_that_grow_too_long_are_rebalanced_without_changing_the_order()
    {
        var (tab, _, saga) = await TwoTabsAsync();
        var b = await tab.CreateQuestAsync(saga, "B");
        var a = await tab.CreateQuestAsync(saga, "A");

        var expected = new List<string> { "A", "B" };
        var belowA = b;
        for (var i = 0; i < 250; i++)
        {
            var card = await tab.CreateQuestAsync(saga, $"C{i:000}", status: "verdandi");
            (await tab.MoveAsync(card, "skuld", aboveId: a, belowId: belowA)).StatusCode.ShouldBe(HttpStatusCode.OK);
            expected.Insert(1, $"C{i:000}");   // always directly under A
            belowA = card;
        }

        (await tab.ColumnAsync(saga, "skuld")).ShouldBe(expected);
        (await LongestRankAsync(saga)).ShouldBeLessThanOrEqualTo(32);
    }

    [Fact]
    [Trait("Req", "NFR-DATA-02")]
    public async Task Adding_hundreds_of_Quests_to_the_top_keeps_keys_short()
    {
        var (tab, _, saga) = await TwoTabsAsync();
        for (var i = 0; i < 250; i++) await tab.CreateQuestAsync(saga, $"Q{i:000}");

        var column = await tab.ColumnAsync(saga, "skuld");
        column.ShouldBe(Enumerable.Range(0, 250).Reverse().Select(i => $"Q{i:000}").ToList());   // newest on top
        (await LongestRankAsync(saga)).ShouldBeLessThanOrEqualTo(32);
    }

    private async Task<int> LongestRankAsync(string sagaId)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<NornDbContext>();
        var id = Guid.Parse(sagaId);
        return await db.Quests.IgnoreQueryFilters().Where(q => q.SagaId == id).MaxAsync(q => q.Rank.Length);
    }
}
