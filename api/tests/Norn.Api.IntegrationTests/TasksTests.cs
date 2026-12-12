using System.Net;
using System.Text.Json;

namespace Norn.Api.IntegrationTests;

/// <summary>A Quest's checklist of Tasks (FR-QUEST-06).</summary>
public sealed class TasksTests(NornApiFactory factory) : IClassFixture<NornApiFactory>
{
    private async Task<(NornClient Client, string SagaId, string QuestId)> QuestAsync()
    {
        var client = factory.CreateNornClient();
        await client.RegisterNewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        var quest = await client.CreateQuestAsync(saga, "Prep for interview");
        return (client, saga, quest);
    }

    private static async Task<string> AddAsync(NornClient client, string questId, string title) =>
        (await client.JsonAsync(HttpMethod.Post, $"/api/v1/quests/{questId}/tasks", new { title })).GetProperty("id").GetString()!;

    private static async Task<List<(string Title, bool Done)>> ListAsync(NornClient client, string questId) =>
        (await client.JsonAsync(HttpMethod.Get, $"/api/v1/quests/{questId}/tasks")).EnumerateArray()
            .Select(t => (t.GetProperty("title").GetString()!, t.GetProperty("isDone").GetBoolean()))
            .ToList();

    private static async Task<JsonElement> CardAsync(NornClient client, string sagaId, string questId) =>
        (await client.JsonAsync(HttpMethod.Get, $"/api/v1/sagas/{sagaId}/board")).GetProperty("columns").EnumerateArray()
            .SelectMany(c => c.GetProperty("quests").EnumerateArray())
            .Single(q => q.GetProperty("id").GetString() == questId);

    [Fact]
    [Trait("Req", "FR-QUEST-06")]
    public async Task Tasks_can_be_added_renamed_checked_and_deleted_and_it_all_persists()
    {
        var (client, _, quest) = await QuestAsync();
        var research = await AddAsync(client, quest, "Research the company");
        var stories = await AddAsync(client, quest, "  Write STAR stories  ");
        var mock = await AddAsync(client, quest, "Mock interview");

        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/tasks/{research}", new { isDone = true });
        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/tasks/{stories}", new { title = "Write 5 STAR stories" });
        (await client.DeleteAsync($"/api/v1/tasks/{mock}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await ListAsync(client, quest)).ShouldBe([("Research the company", true), ("Write 5 STAR stories", false)]);

        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/tasks/{research}", new { isDone = false });
        (await ListAsync(client, quest))[0].Done.ShouldBeFalse();
    }

    [Fact]
    [Trait("Req", "FR-QUEST-06")]
    public async Task Tasks_can_be_reordered_to_the_top_the_bottom_and_in_between()
    {
        var (client, _, quest) = await QuestAsync();
        var a = await AddAsync(client, quest, "A");
        var b = await AddAsync(client, quest, "B");
        var c = await AddAsync(client, quest, "C");

        await client.JsonAsync(HttpMethod.Post, $"/api/v1/tasks/{c}/move", new { belowId = a });              // top
        (await ListAsync(client, quest)).Select(t => t.Title).ShouldBe(["C", "A", "B"]);

        await client.JsonAsync(HttpMethod.Post, $"/api/v1/tasks/{c}/move", new { aboveId = b });              // bottom
        (await ListAsync(client, quest)).Select(t => t.Title).ShouldBe(["A", "B", "C"]);

        await client.JsonAsync(HttpMethod.Post, $"/api/v1/tasks/{c}/move", new { aboveId = a, belowId = b }); // between
        (await ListAsync(client, quest)).Select(t => t.Title).ShouldBe(["A", "C", "B"]);
    }

    [Fact]
    [Trait("Req", "FR-QUEST-06")]
    public async Task Moving_next_to_a_Task_from_another_Quest_is_refused()
    {
        var (client, saga, quest) = await QuestAsync();
        var mine = await AddAsync(client, quest, "Mine");
        var other = await client.CreateQuestAsync(saga, "Other Quest");
        var theirs = await AddAsync(client, other, "Theirs");

        var response = await client.PostAsync($"/api/v1/tasks/{mine}/move", new { aboveId = theirs });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Fact]
    [Trait("Req", "FR-QUEST-06")]
    public async Task A_Quest_holds_at_most_50_Tasks()
    {
        var (client, _, quest) = await QuestAsync();
        for (var i = 1; i <= 50; i++) await AddAsync(client, quest, $"Step {i}");

        var response = await client.PostAsync($"/api/v1/quests/{quest}/tasks", new { title = "One too many" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).ShouldContain("50 Tasks");
        (await ListAsync(client, quest)).Count.ShouldBe(50);
    }

    [Fact]
    [Trait("Req", "FR-QUEST-06")]
    public async Task Task_titles_must_be_1_to_200_characters()
    {
        var (client, _, quest) = await QuestAsync();
        var task = await AddAsync(client, quest, "Fine");

        (await client.PostAsync($"/api/v1/quests/{quest}/tasks", new { title = "   " })).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.PostAsync($"/api/v1/quests/{quest}/tasks", new { title = new string('x', 201) })).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.PatchAsync($"/api/v1/tasks/{task}", new { title = "" })).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ListAsync(client, quest)).ShouldBe([("Fine", false)]);
    }

    [Fact]
    [Trait("Req", "FR-QUEST-06")]
    public async Task Checking_every_Task_does_not_move_the_Quest_and_the_card_shows_progress()
    {
        var (client, saga, quest) = await QuestAsync();
        var one = await AddAsync(client, quest, "One");
        var two = await AddAsync(client, quest, "Two");
        await AddAsync(client, quest, "Three");

        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/tasks/{one}", new { isDone = true });
        var card = await CardAsync(client, saga, quest);
        card.GetProperty("taskCount").GetInt32().ShouldBe(3);
        card.GetProperty("tasksDone").GetInt32().ShouldBe(1);

        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/tasks/{two}", new { isDone = true });
        var three = (await client.JsonAsync(HttpMethod.Get, $"/api/v1/quests/{quest}/tasks"))[2].GetProperty("id").GetString();
        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/tasks/{three}", new { isDone = true });

        card = await CardAsync(client, saga, quest);
        card.GetProperty("tasksDone").GetInt32().ShouldBe(3);
        card.GetProperty("status").GetString().ShouldBe("skuld");
    }

    [Fact]
    [Trait("Req", "FR-QUEST-09")]
    public async Task Deleting_a_Quest_deletes_its_Tasks()
    {
        var (client, _, quest) = await QuestAsync();
        var task = await AddAsync(client, quest, "Goes with it");

        (await client.DeleteAsync($"/api/v1/quests/{quest}")).EnsureSuccessStatusCode();

        (await client.PatchAsync($"/api/v1/tasks/{task}", new { isDone = true })).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync($"/api/v1/quests/{quest}/tasks")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    [Trait("Req", "NFR-SEC-01")]
    public async Task Another_member_cannot_see_or_touch_my_Tasks()
    {
        var (alice, _, quest) = await QuestAsync();
        var task = await AddAsync(alice, quest, "Private");
        var bob = factory.CreateNornClient();
        await bob.RegisterNewMemberAsync();

        (await bob.GetAsync($"/api/v1/quests/{quest}/tasks")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await bob.PostAsync($"/api/v1/quests/{quest}/tasks", new { title = "Sneaky" })).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await bob.PatchAsync($"/api/v1/tasks/{task}", new { isDone = true })).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await bob.PostAsync($"/api/v1/tasks/{task}/move", new { })).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await bob.DeleteAsync($"/api/v1/tasks/{task}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        (await ListAsync(alice, quest)).ShouldBe([("Private", false)]);
    }
}
