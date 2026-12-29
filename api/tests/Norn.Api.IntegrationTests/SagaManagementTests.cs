using System.Net;
using System.Text.Json;

namespace Norn.Api.IntegrationTests;

/// <summary>The Manage Sagas page: rename, complete (archive), restore, delete (FR-SAGA-03–05).</summary>
public sealed class SagaManagementTests(NornApiFactory factory) : IClassFixture<NornApiFactory>
{
    private async Task<NornClient> NewMemberAsync()
    {
        var client = factory.CreateNornClient();
        await client.RegisterNewMemberAsync();
        return client;
    }

    private static async Task<JsonElement> OverviewRowAsync(NornClient client, string sagaId) =>
        (await client.JsonAsync(HttpMethod.Get, "/api/v1/sagas/overview")).EnumerateArray()
            .Single(s => s.GetProperty("id").GetString() == sagaId);

    [Fact]
    [Trait("Req", "FR-SAGA-03")]
    public async Task Renaming_a_Saga_keeps_its_key_and_color()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        var before = await OverviewRowAsync(client, saga);

        var renamed = await client.JsonAsync(HttpMethod.Patch, $"/api/v1/sagas/{saga}", new { name = "  New job  " });

        renamed.GetProperty("name").GetString().ShouldBe("New job");
        var after = await OverviewRowAsync(client, saga);
        after.GetProperty("name").GetString().ShouldBe("New job");
        after.GetProperty("key").GetString().ShouldBe("JOB");
        after.GetProperty("color").GetString().ShouldBe(before.GetProperty("color").GetString());
    }

    [Fact]
    [Trait("Req", "FR-SAGA-04")]
    public async Task Completing_a_Saga_hides_it_from_the_switcher_but_keeps_it_in_the_overview()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        var done = await client.CreateQuestAsync(saga, "Done one");
        await client.CreateQuestAsync(saga, "Still open");
        await client.JsonAsync(HttpMethod.Post, $"/api/v1/quests/{done}/move", new { toStatus = "urd" });

        var completed = await client.JsonAsync(HttpMethod.Post, $"/api/v1/sagas/{saga}/archive");

        completed.GetProperty("completedAt").ValueKind.ShouldBe(JsonValueKind.String);
        (await client.JsonAsync(HttpMethod.Get, "/api/v1/sagas")).GetArrayLength().ShouldBe(0);
        var row = await OverviewRowAsync(client, saga);
        row.GetProperty("completedAt").ValueKind.ShouldBe(JsonValueKind.String);
        row.GetProperty("questCount").GetInt32().ShouldBe(2);
        row.GetProperty("doneCount").GetInt32().ShouldBe(1);
    }

    [Fact]
    [Trait("Req", "FR-SAGA-04")]
    public async Task Restoring_brings_a_Saga_back_unchanged()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        await client.CreateQuestAsync(saga, "Keep me");
        await client.JsonAsync(HttpMethod.Post, $"/api/v1/sagas/{saga}/archive");

        var restored = await client.JsonAsync(HttpMethod.Post, $"/api/v1/sagas/{saga}/restore");

        restored.GetProperty("completedAt").ValueKind.ShouldBe(JsonValueKind.Null);
        (await client.JsonAsync(HttpMethod.Get, "/api/v1/sagas")).GetArrayLength().ShouldBe(1);
        (await client.ColumnAsync(saga, "skuld")).ShouldBe(["Keep me"]);
    }

    [Fact]
    [Trait("Req", "FR-SAGA-01")]
    public async Task A_completed_Saga_still_reserves_its_key()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        await client.JsonAsync(HttpMethod.Post, $"/api/v1/sagas/{saga}/archive");

        var duplicate = await client.PostAsync("/api/v1/sagas", new { name = "Jobs again", key = "JOB" });

        duplicate.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    [Trait("Req", "FR-SAGA-05")]
    public async Task Delete_with_the_wrong_name_is_refused_and_nothing_is_removed()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");

        var response = await client.SendAsync(HttpMethod.Delete, $"/api/v1/sagas/{saga}", new { confirmName = "Job" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.JsonAsync(HttpMethod.Get, "/api/v1/sagas")).GetArrayLength().ShouldBe(1);
    }

    [Fact]
    [Trait("Req", "FR-SAGA-05")]
    public async Task Delete_with_the_right_name_removes_the_Saga_and_its_Quests()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        var quest = await client.CreateQuestAsync(saga, "Goes with it");

        // Case and surrounding spaces don't matter when typing the name.
        var response = await client.SendAsync(HttpMethod.Delete, $"/api/v1/sagas/{saga}", new { confirmName = "  job SEARCH " });

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await client.JsonAsync(HttpMethod.Get, "/api/v1/sagas/overview")).GetArrayLength().ShouldBe(0);
        (await client.GetAsync($"/api/v1/quests/{quest}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    [Trait("Req", "FR-SAGA-05")]
    public async Task A_completed_Saga_can_be_deleted_too()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Old project", "OLD");
        await client.JsonAsync(HttpMethod.Post, $"/api/v1/sagas/{saga}/archive");

        var response = await client.SendAsync(HttpMethod.Delete, $"/api/v1/sagas/{saga}", new { confirmName = "Old project" });

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }
}
