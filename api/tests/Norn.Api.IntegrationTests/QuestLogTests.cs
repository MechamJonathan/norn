using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Norn.Api.IntegrationTests;

/// <summary>The API's clock, which a test can move forward.</summary>
public sealed class TestClock : TimeProvider
{
    public TimeSpan Offset { get; set; }
    public override DateTimeOffset GetUtcNow() => System.GetUtcNow() + Offset;
}

/// <summary>An API whose clock the tests control, to step past the Quest Log's two-minute merge window.</summary>
public sealed class ClockedApiFactory : NornApiFactory
{
    public TestClock Clock { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services => services.AddSingleton<TimeProvider>(Clock));
    }
}

/// <summary>The Quest Log: automatic entries and notes (FR-QUEST-13).</summary>
public sealed class QuestLogTests(ClockedApiFactory factory) : IClassFixture<ClockedApiFactory>
{
    private async Task<(NornClient Client, string SagaId, string QuestId)> QuestAsync(string status = "skuld")
    {
        var client = factory.CreateNornClient();
        await client.RegisterNewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        var quest = await client.CreateQuestAsync(saga, "Apply to Acme", status);
        return (client, saga, quest);
    }

    private static Task<JsonElement> PageAsync(NornClient client, string questId, string? before = null) =>
        client.JsonAsync(HttpMethod.Get, $"/api/v1/quests/{questId}/log" + (before is null ? "" : $"?before={before}"));

    private static async Task<List<JsonElement>> EntriesAsync(NornClient client, string questId) =>
        (await PageAsync(client, questId)).GetProperty("entries").EnumerateArray().ToList();

    /// <summary>An entry in a compact form: "moved skuld→verdandi", "edited title Apply→Apply now", "task checked Research".</summary>
    private static string Describe(JsonElement e)
    {
        var kind = e.GetProperty("kind").GetString()!;
        if (kind == "note") return $"note {e.GetProperty("body").GetString()}";
        var d = e.GetProperty("data");
        string? S(string name) => d.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
        return kind switch
        {
            "created" => $"created {S("to")}",
            "moved" => $"moved {S("from")}→{S("to")}",
            "edited" when S("field") == "description" => "edited description",
            "edited" => $"edited {S("field")} {S("from") ?? "none"}→{S("to") ?? "none"}",
            "task" => $"task {S("action")} {S("title")}",
            _ => kind,
        };
    }

    private static async Task<List<string>> LogAsync(NornClient client, string questId) =>
        (await EntriesAsync(client, questId)).Select(Describe).ToList();

    private static async Task<string> AddNoteAsync(NornClient client, string questId, string body) =>
        (await client.JsonAsync(HttpMethod.Post, $"/api/v1/quests/{questId}/log", new { body })).GetProperty("id").GetString()!;

    private static async Task<string> AddTaskAsync(NornClient client, string questId, string title) =>
        (await client.JsonAsync(HttpMethod.Post, $"/api/v1/quests/{questId}/tasks", new { title })).GetProperty("id").GetString()!;

    [Fact]
    [Trait("Req", "FR-QUEST-13")]
    public async Task Changes_to_a_Quest_are_recorded_newest_first()
    {
        var (client, saga, quest) = await QuestAsync("backlog");
        var other = await client.CreateQuestAsync(saga, "Other");

        (await client.MoveAsync(quest, "skuld")).EnsureSuccessStatusCode();
        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/quests/{quest}", new { title = "Apply to Acme Corp", priority = "urgent" });
        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/quests/{quest}", new { description = "Cover letter first.", dueDate = "2026-12-31" });
        var research = await AddTaskAsync(client, quest, "Research");
        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/tasks/{research}", new { isDone = true });
        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/tasks/{research}", new { title = "Research the team" });   // not logged
        var spare = await AddTaskAsync(client, quest, "Spare");
        await client.DeleteAsync($"/api/v1/tasks/{spare}");
        (await client.MoveAsync(quest, "skuld", belowId: other)).EnsureSuccessStatusCode();                           // reorder: not logged
        (await client.MoveAsync(quest, "urd")).EnsureSuccessStatusCode();

        (await LogAsync(client, quest)).ShouldBe([
            "moved skuld→urd",
            "task deleted Spare",
            "task added Spare",
            "task checked Research",
            "task added Research",
            "edited dueDate none→2026-12-31",
            "edited description",
            "edited priority medium→urgent",
            "edited title Apply to Acme→Apply to Acme Corp",
            "moved backlog→skuld",
            "created backlog",
        ], ignoreOrder: true);   // entries from one request share a moment; the order across requests is checked next

        var log = await LogAsync(client, quest);
        log[0].ShouldBe("moved skuld→urd");
        log[^1].ShouldBe("created backlog");
        (await EntriesAsync(client, quest)).ShouldAllBe(e => e.GetProperty("at").GetDateTimeOffset() > DateTimeOffset.UtcNow.AddMinutes(-5));
    }

    [Fact]
    [Trait("Req", "FR-QUEST-13")]
    public async Task Changes_to_the_same_thing_within_two_minutes_become_one_entry()
    {
        var (client, _, quest) = await QuestAsync();
        async Task Rename(string title) => await client.JsonAsync(HttpMethod.Patch, $"/api/v1/quests/{quest}", new { title });

        await Rename("Apply to Acme Corp");
        await Rename("Apply to Acme Corporation");
        (await LogAsync(client, quest))[0].ShouldBe("edited title Apply to Acme→Apply to Acme Corporation");

        // Back where it started: no change, so no entry.
        await Rename("Apply to Acme");
        (await LogAsync(client, quest)).ShouldBe(["created skuld"]);

        // Same for the column, and for a Task checked then unchecked.
        (await client.MoveAsync(quest, "verdandi")).EnsureSuccessStatusCode();
        (await client.MoveAsync(quest, "urd")).EnsureSuccessStatusCode();
        (await LogAsync(client, quest))[0].ShouldBe("moved skuld→urd");
        var task = await AddTaskAsync(client, quest, "Research");
        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/tasks/{task}", new { isDone = true });
        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/tasks/{task}", new { isDone = false });
        (await LogAsync(client, quest)).ShouldBe(["task added Research", "moved skuld→urd", "created skuld"]);

        // After two minutes, a change is a new entry.
        await Rename("Apply to Acme Corp");
        factory.Clock.Offset += TimeSpan.FromMinutes(3);
        await Rename("Apply to Acme Inc");
        (await LogAsync(client, quest)).Take(2).ShouldBe([
            "edited title Apply to Acme Corp→Apply to Acme Inc",
            "edited title Apply to Acme→Apply to Acme Corp",
        ]);
    }

    [Fact]
    [Trait("Req", "FR-QUEST-13")]
    public async Task Notes_can_be_written_edited_and_deleted_but_automatic_entries_cannot()
    {
        var (client, _, quest) = await QuestAsync();
        var note = await AddNoteAsync(client, quest, "  Recruiter said they'd reply Friday.  ");

        var entries = await EntriesAsync(client, quest);
        Describe(entries[0]).ShouldBe("note Recruiter said they'd reply Friday.");
        entries[0].GetProperty("editedAt").ValueKind.ShouldBe(JsonValueKind.Null);

        var edited = await client.JsonAsync(HttpMethod.Patch, $"/api/v1/log/{note}", new { body = "Recruiter replied: interview Monday." });
        edited.GetProperty("body").GetString().ShouldBe("Recruiter replied: interview Monday.");
        edited.GetProperty("editedAt").ValueKind.ShouldBe(JsonValueKind.String);

        var created = entries[1].GetProperty("id").GetString();
        (await client.PatchAsync($"/api/v1/log/{created}", new { body = "Rewriting history" })).StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await client.DeleteAsync($"/api/v1/log/{created}")).StatusCode.ShouldBe(HttpStatusCode.Conflict);

        (await client.DeleteAsync($"/api/v1/log/{note}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await LogAsync(client, quest)).ShouldBe(["created skuld"]);
    }

    [Theory]
    [Trait("Req", "FR-QUEST-13")]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(2_001)]
    public async Task Empty_or_too_long_notes_are_refused(object body)
    {
        var (client, _, quest) = await QuestAsync();
        var text = body is int length ? new string('x', length) : (string)body;

        var response = await client.PostAsync($"/api/v1/quests/{quest}/log", new { body = text });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).ShouldContain("\"body\"");
    }

    [Fact]
    [Trait("Req", "FR-QUEST-13")]
    public async Task A_long_log_comes_50_at_a_time_and_stops_at_200_notes()
    {
        var (client, _, quest) = await QuestAsync();
        for (var i = 1; i <= 200; i++) await AddNoteAsync(client, quest, $"Note {i}");

        var refused = await client.PostAsync($"/api/v1/quests/{quest}/log", new { body = "One too many" });
        refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await refused.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).ShouldContain("200 notes");

        var seen = new List<string>();
        string? before = null;
        var pages = 0;
        while (true)
        {
            var page = await PageAsync(client, quest, before);
            var entries = page.GetProperty("entries").EnumerateArray().ToList();
            entries.Count.ShouldBeLessThanOrEqualTo(50);
            seen.AddRange(entries.Select(Describe));
            pages++;
            if (!page.GetProperty("hasMore").GetBoolean()) break;
            before = entries[^1].GetProperty("id").GetString();
        }

        pages.ShouldBe(5);   // 201 entries: 50, 50, 50, 50, 1
        seen.ShouldBe([.. Enumerable.Range(1, 200).Reverse().Select(i => $"note Note {i}"), "created skuld"]);
    }

    [Fact]
    [Trait("Req", "FR-QUEST-13")]
    public async Task Writing_to_the_log_leaves_the_Quests_version_alone()
    {
        var (client, _, quest) = await QuestAsync();
        var version = await client.VersionAsync(quest);

        await AddNoteAsync(client, quest, "Thinking about this one.");
        var task = await AddTaskAsync(client, quest, "Research");
        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/tasks/{task}", new { isDone = true });

        (await client.VersionAsync(quest)).ShouldBe(version);   // an open Quest's edits stay valid
    }

    [Fact]
    [Trait("Req", "FR-QUEST-09")]
    public async Task Deleting_a_Quest_deletes_its_log()
    {
        var (client, _, quest) = await QuestAsync();
        await AddNoteAsync(client, quest, "Soon gone.");

        (await client.DeleteAsync($"/api/v1/quests/{quest}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await client.GetAsync($"/api/v1/quests/{quest}/log")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
