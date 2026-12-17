using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Norn.Api.Shared.Persistence;

namespace Norn.Api.IntegrationTests;

/// <summary>
/// A Quest's Tasks stay in a safe order when changes arrive at once, e.g. from two tabs (FR-QUEST-06,
/// NFR-DATA-02). Every Task change takes the Quest's row lock (design §5.8, §7.7), so they run one at a time.
/// </summary>
public sealed class TaskOrderTests(NornApiFactory factory) : IClassFixture<NornApiFactory>
{
    private async Task<(NornClient Tab1, NornClient Tab2, string Quest)> TwoTabsAsync()
    {
        var tab1 = factory.CreateNornClient();
        var (email, password) = await tab1.RegisterNewMemberAsync();
        var tab2 = factory.CreateNornClient();
        (await tab2.PostAsync("/api/v1/auth/login", new { email, password })).EnsureSuccessStatusCode();
        var saga = await tab1.CreateSagaAsync("Job search", "JOB");
        var quest = await tab1.CreateQuestAsync(saga, "Prep for interview");
        return (tab1, tab2, quest);
    }

    private static async Task<string> AddAsync(NornClient client, string questId, string title) =>
        (await client.JsonAsync(HttpMethod.Post, $"/api/v1/quests/{questId}/tasks", new { title })).GetProperty("id").GetString()!;

    private static Task<HttpResponseMessage> MoveAsync(NornClient client, string taskId, string? aboveId = null, string? belowId = null) =>
        client.PostAsync($"/api/v1/tasks/{taskId}/move", new { aboveId, belowId });

    private static async Task<List<string>> TitlesAsync(NornClient client, string questId) =>
        (await client.JsonAsync(HttpMethod.Get, $"/api/v1/quests/{questId}/tasks")).EnumerateArray()
            .Select(t => t.GetProperty("title").GetString()!)
            .ToList();

    [Fact]
    [Trait("Req", "NFR-DATA-02")]
    public async Task Many_Tasks_dropped_into_the_same_gap_at_once_all_land_and_none_is_lost()
    {
        var (tab1, tab2, quest) = await TwoTabsAsync();
        var a = await AddAsync(tab1, quest, "A");
        var b = await AddAsync(tab1, quest, "B");
        var moving = new List<string>();
        for (var i = 0; i < 8; i++) moving.Add(await AddAsync(tab1, quest, $"C{i}"));

        var results = await Task.WhenAll(moving.Select((id, i) => MoveAsync(i % 2 == 0 ? tab1 : tab2, id, aboveId: a, belowId: b)));

        results.ShouldAllBe(r => r.StatusCode == HttpStatusCode.OK);
        var titles = await TitlesAsync(tab1, quest);
        titles.Count.ShouldBe(10);
        titles.Distinct().Count().ShouldBe(10);
        titles[0].ShouldBe("A");
        titles[^1].ShouldBe("B");
    }

    [Fact]
    [Trait("Req", "NFR-DATA-02")]
    public async Task Tasks_added_from_two_tabs_at_once_all_land_in_order_of_arrival()
    {
        var (tab1, tab2, quest) = await TwoTabsAsync();

        var results = await Task.WhenAll(Enumerable.Range(0, 10).Select(i =>
            (i % 2 == 0 ? tab1 : tab2).PostAsync($"/api/v1/quests/{quest}/tasks", new { title = $"Step {i}" })));

        results.ShouldAllBe(r => r.StatusCode == HttpStatusCode.Created);
        (await TitlesAsync(tab1, quest)).OrderBy(t => t).ShouldBe(Enumerable.Range(0, 10).Select(i => $"Step {i}"));
    }

    [Fact]
    [Trait("Req", "FR-QUEST-06")]
    public async Task The_50_Task_limit_holds_when_Tasks_are_added_at_once()
    {
        var (tab1, tab2, quest) = await TwoTabsAsync();
        for (var i = 1; i <= 48; i++) await AddAsync(tab1, quest, $"Step {i}");

        var results = await Task.WhenAll(Enumerable.Range(0, 6).Select(i =>
            (i % 2 == 0 ? tab1 : tab2).PostAsync($"/api/v1/quests/{quest}/tasks", new { title = $"Extra {i}" })));

        results.Count(r => r.StatusCode == HttpStatusCode.Created).ShouldBe(2);
        results.Count(r => r.StatusCode == HttpStatusCode.BadRequest).ShouldBe(4);   // "already has 50 Tasks"
        (await TitlesAsync(tab1, quest)).Count.ShouldBe(50);
    }

    /// <summary>"X below Y" and "Y below X" at the same moment must never deadlock or lose a Task.</summary>
    [Fact]
    [Trait("Req", "NFR-DATA-02")]
    public async Task Crossing_Task_moves_never_deadlock_or_lose_a_Task()
    {
        var (tab1, tab2, quest) = await TwoTabsAsync();
        var x = await AddAsync(tab1, quest, "X");
        var y = await AddAsync(tab1, quest, "Y");

        for (var round = 0; round < 10; round++)
        {
            var results = await Task.WhenAll(MoveAsync(tab1, x, aboveId: y), MoveAsync(tab2, y, aboveId: x));

            results.ShouldAllBe(r => r.StatusCode == HttpStatusCode.OK || r.StatusCode == HttpStatusCode.Conflict);
            (await TitlesAsync(tab1, quest)).OrderBy(t => t).ShouldBe(["X", "Y"]);
        }
    }

    /// <summary>
    /// Dropping Tasks into the same spot again and again makes order keys longer. Past 32 characters the
    /// list is renumbered with short keys, and the order stays exactly the same (design §7.6).
    /// </summary>
    [Fact]
    [Trait("Req", "NFR-DATA-02")]
    public async Task Task_keys_that_grow_too_long_are_rebalanced_without_changing_the_order()
    {
        var (tab, _, quest) = await TwoTabsAsync();
        var top = await AddAsync(tab, quest, "Top");
        await AddAsync(tab, quest, "Bottom");
        var c = await AddAsync(tab, quest, "C");
        var d = await AddAsync(tab, quest, "D");

        // Keep putting one of C and D directly under Top, above the other, so the gap under Top keeps halving.
        var (lower, upper) = (c, d);
        string[] expected = [];
        for (var i = 0; i < 250; i++)
        {
            (await MoveAsync(tab, upper, aboveId: top, belowId: lower)).StatusCode.ShouldBe(HttpStatusCode.OK);
            expected = ["Top", upper == c ? "C" : "D", lower == c ? "C" : "D", "Bottom"];
            (lower, upper) = (upper, lower);
        }

        (await TitlesAsync(tab, quest)).ShouldBe(expected);
        (await LongestRankAsync(quest)).ShouldBeLessThanOrEqualTo(32);
    }

    /// <summary>Locking the Quest to change its Tasks must not change the Quest's version, or an open drawer would go stale.</summary>
    [Fact]
    [Trait("Req", "NFR-DATA-01")]
    public async Task Task_changes_leave_the_Quest_version_alone()
    {
        var (tab, _, quest) = await TwoTabsAsync();
        var before = await tab.VersionAsync(quest);

        var a = await AddAsync(tab, quest, "A");
        var b = await AddAsync(tab, quest, "B");
        await tab.JsonAsync(HttpMethod.Patch, $"/api/v1/tasks/{a}", new { isDone = true });
        (await MoveAsync(tab, a, aboveId: b)).EnsureSuccessStatusCode();
        (await tab.DeleteAsync($"/api/v1/tasks/{b}")).EnsureSuccessStatusCode();

        (await tab.VersionAsync(quest)).ShouldBe(before);
    }

    [Fact]
    [Trait("Req", "FR-QUEST-06")]
    public async Task A_Task_deleted_in_another_tab_cant_be_used_as_a_neighbour()
    {
        var (tab1, tab2, quest) = await TwoTabsAsync();
        var a = await AddAsync(tab1, quest, "A");
        var b = await AddAsync(tab1, quest, "B");
        (await tab2.DeleteAsync($"/api/v1/tasks/{a}")).EnsureSuccessStatusCode();

        var moved = await MoveAsync(tab1, b, belowId: a);

        moved.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await TitlesAsync(tab1, quest)).ShouldBe(["B"]);
    }

    private async Task<int> LongestRankAsync(string questId)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<NornDbContext>();
        var id = Guid.Parse(questId);
        return await db.Tasks.IgnoreQueryFilters().Where(t => t.QuestId == id).MaxAsync(t => t.Rank.Length);
    }
}
