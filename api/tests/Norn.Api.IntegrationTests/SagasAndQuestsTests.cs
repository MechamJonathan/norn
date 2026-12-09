using System.Net;
using System.Text.Json;

namespace Norn.Api.IntegrationTests;

public sealed class SagasAndQuestsTests(NornApiFactory factory) : IClassFixture<NornApiFactory>
{
    private async Task<NornClient> NewMemberAsync()
    {
        var client = factory.CreateNornClient();
        await client.RegisterNewMemberAsync();
        return client;
    }

    [Fact]
    [Trait("Req", "FR-SAGA-01")]
    public async Task Create_a_Saga_and_see_it_in_the_list()
    {
        var client = await NewMemberAsync();

        await client.CreateSagaAsync("Job search", "JOB");
        await client.CreateSagaAsync("Home", "HOME");

        var sagas = await client.JsonAsync(HttpMethod.Get, "/api/v1/sagas");
        sagas.EnumerateArray().Select(s => s.GetProperty("name").GetString())
            .ShouldBe(["Home", "Job search"]);   // FR-SAGA-02: alphabetical
    }

    [Fact]
    [Trait("Req", "FR-SAGA-01")]
    public async Task A_Saga_key_can_only_be_used_once_per_member()
    {
        var client = await NewMemberAsync();
        await client.CreateSagaAsync("Job search", "JOB");

        var duplicate = await client.PostAsync("/api/v1/sagas", new { name = "Jobs again", key = "JOB" });

        duplicate.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    [Trait("Req", "FR-SAGA-01")]
    public async Task Two_members_can_both_use_the_same_key()
    {
        var alice = await NewMemberAsync();
        var bob = await NewMemberAsync();

        await alice.CreateSagaAsync("Alice's jobs", "JOB");
        var response = await bob.PostAsync("/api/v1/sagas", new { name = "Bob's jobs", key = "JOB" });

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Fact]
    [Trait("Req", "FR-QUEST-01")]
    public async Task Quests_get_sequential_ids_and_land_at_the_top_of_their_column()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");

        var first = await client.JsonAsync(HttpMethod.Post, $"/api/v1/sagas/{saga}/quests", new { title = "Update résumé" });
        var second = await client.JsonAsync(HttpMethod.Post, $"/api/v1/sagas/{saga}/quests", new { title = "Email recruiter" });

        first.GetProperty("key").GetString().ShouldBe("JOB-1");
        second.GetProperty("key").GetString().ShouldBe("JOB-2");
        second.GetProperty("priority").GetString().ShouldBe("medium");          // FR-QUEST-04 default
        (await client.ColumnAsync(saga, "skuld")).ShouldBe(["Email recruiter", "Update résumé"]);
    }

    [Fact]
    [Trait("Req", "FR-QUEST-01")]
    public async Task Quest_numbers_are_never_reused_after_a_delete()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        var quest = await client.CreateQuestAsync(saga, "Temporary");

        (await client.DeleteAsync($"/api/v1/quests/{quest}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var next = await client.JsonAsync(HttpMethod.Post, $"/api/v1/sagas/{saga}/quests", new { title = "Next one" });

        next.GetProperty("key").GetString().ShouldBe("JOB-2");
    }

    [Fact]
    [Trait("Req", "FR-QUEST-01")]
    public async Task An_empty_title_is_rejected()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");

        var response = await client.PostAsync($"/api/v1/sagas/{saga}/quests", new { title = "   " });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    [Trait("Req", "FR-QUEST-02")]
    [Trait("Req", "FR-QUEST-05")]
    public async Task Edit_fields_and_clear_the_due_date()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        var quest = await client.CreateQuestAsync(saga, "Draft");

        await client.JsonAsync(HttpMethod.Patch, $"/api/v1/quests/{quest}",
            new { title = "Final title", priority = "urgent", dueDate = "2026-12-24", description = "Notes" });
        var cleared = await client.JsonAsync(HttpMethod.Patch, $"/api/v1/quests/{quest}", new { dueDate = (string?)null });

        cleared.GetProperty("title").GetString().ShouldBe("Final title");
        cleared.GetProperty("priority").GetString().ShouldBe("urgent");
        cleared.GetProperty("description").GetString().ShouldBe("Notes");
        cleared.GetProperty("dueDate").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Fact]
    [Trait("Req", "FR-BOARD-02")]
    public async Task Moving_into_Urd_records_completion_and_moving_out_clears_it()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        var quest = await client.CreateQuestAsync(saga, "Finish it");

        var done = await client.JsonAsync(HttpMethod.Post, $"/api/v1/quests/{quest}/move", new { toStatus = "urd" });
        done.GetProperty("status").GetString().ShouldBe("urd");
        done.GetProperty("completedAt").ValueKind.ShouldBe(JsonValueKind.String);

        var reopened = await client.JsonAsync(HttpMethod.Post, $"/api/v1/quests/{quest}/move", new { toStatus = "verdandi" });
        reopened.GetProperty("completedAt").ValueKind.ShouldBe(JsonValueKind.Null);
        (await client.ColumnAsync(saga, "verdandi")).ShouldBe(["Finish it"]);
    }

    [Fact]
    [Trait("Req", "FR-BOARD-03")]
    public async Task Reorder_within_a_column_and_the_order_persists()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        var c = await client.CreateQuestAsync(saga, "C");
        var b = await client.CreateQuestAsync(saga, "B");
        var a = await client.CreateQuestAsync(saga, "A");   // column is now A, B, C

        // Drop C between A and B.
        await client.JsonAsync(HttpMethod.Post, $"/api/v1/quests/{c}/move", new { toStatus = "skuld", aboveId = a, belowId = b });

        (await client.ColumnAsync(saga, "skuld")).ShouldBe(["A", "C", "B"]);
    }

    [Fact]
    [Trait("Req", "FR-BOARD-07")]
    public async Task Moving_next_to_a_card_that_left_the_column_is_a_conflict()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        var moving = await client.CreateQuestAsync(saga, "Moving");
        var neighbour = await client.CreateQuestAsync(saga, "Neighbour");
        await client.JsonAsync(HttpMethod.Post, $"/api/v1/quests/{neighbour}/move", new { toStatus = "urd" });

        // The client still thinks "Neighbour" is in Verdandi.
        var response = await client.PostAsync($"/api/v1/quests/{moving}/move", new { toStatus = "verdandi", aboveId = neighbour });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }
}
