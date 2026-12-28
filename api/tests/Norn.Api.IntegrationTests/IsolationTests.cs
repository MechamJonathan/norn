using System.Net;

namespace Norn.Api.IntegrationTests;

/// <summary>
/// NFR-SEC-01: another member's data must look exactly like data that doesn't exist.
/// Bob tries every operation on Alice's Saga and Quest and must get 404 every time.
/// </summary>
public sealed class IsolationTests(NornApiFactory factory) : IClassFixture<NornApiFactory>
{
    [Fact]
    [Trait("Req", "NFR-SEC-01")]
    public async Task Another_members_Sagas_and_Quests_are_invisible_and_untouchable()
    {
        var alice = factory.CreateNornClient();
        await alice.RegisterNewMemberAsync("Alice");
        var saga = await alice.CreateSagaAsync("Alice's secrets", "SEC");
        var quest = await alice.CreateQuestAsync(saga, "Private quest", "verdandi");

        var note = (await alice.JsonAsync(HttpMethod.Post, $"/api/v1/quests/{quest}/log", new { body = "Private note" })).GetProperty("id").GetString();

        var bob = factory.CreateNornClient();
        await bob.RegisterNewMemberAsync("Bob");

        var attempts = new (string What, Func<Task<HttpResponseMessage>> Call)[]
        {
            ("view board", () => bob.GetAsync($"/api/v1/sagas/{saga}/board")),
            ("view backlog", () => bob.GetAsync($"/api/v1/sagas/{saga}/backlog")),
            ("rename saga", () => bob.PatchAsync($"/api/v1/sagas/{saga}", new { name = "Mine now" })),
            ("add quest to saga", () => bob.PostAsync($"/api/v1/sagas/{saga}/quests", new { title = "Sneaky" })),
            ("view quest", () => bob.GetAsync($"/api/v1/quests/{quest}")),
            ("edit quest", () => bob.PatchAsync($"/api/v1/quests/{quest}", new { title = "Hacked" })),
            ("move quest", () => bob.PostAsync($"/api/v1/quests/{quest}/move", new { toStatus = "urd" })),
            ("read quest log", () => bob.GetAsync($"/api/v1/quests/{quest}/log")),
            ("add a note", () => bob.PostAsync($"/api/v1/quests/{quest}/log", new { body = "Sneaky" })),
            ("edit a note", () => bob.PatchAsync($"/api/v1/log/{note}", new { body = "Hacked" })),
            ("delete a note", () => bob.DeleteAsync($"/api/v1/log/{note}")),
            ("delete quest", () => bob.DeleteAsync($"/api/v1/quests/{quest}")),
            ("complete saga", () => bob.PostAsync($"/api/v1/sagas/{saga}/archive")),
            ("restore saga", () => bob.PostAsync($"/api/v1/sagas/{saga}/restore")),
            ("delete saga", () => bob.SendAsync(HttpMethod.Delete, $"/api/v1/sagas/{saga}", new { confirmName = "Alice's secrets" })),
        };

        foreach (var (what, call) in attempts)
        {
            var response = await call();
            response.StatusCode.ShouldBe(HttpStatusCode.NotFound, $"Bob tried to {what}");
        }

        // Bob's own list is empty, and Alice's data is untouched.
        (await bob.JsonAsync(HttpMethod.Get, "/api/v1/sagas")).GetArrayLength().ShouldBe(0);
        (await bob.JsonAsync(HttpMethod.Get, "/api/v1/sagas/overview")).GetArrayLength().ShouldBe(0);
        (await alice.JsonAsync(HttpMethod.Get, "/api/v1/today")).GetProperty("inProgress").GetArrayLength().ShouldBe(1);
        (await bob.JsonAsync(HttpMethod.Get, "/api/v1/today")).GetProperty("inProgress").GetArrayLength().ShouldBe(0);
        (await alice.JsonAsync(HttpMethod.Get, $"/api/v1/quests/{quest}")).GetProperty("title").GetString().ShouldBe("Private quest");
        (await alice.JsonAsync(HttpMethod.Get, "/api/v1/sagas")).GetArrayLength().ShouldBe(1);   // still active, not completed by Bob
    }

    [Fact]
    [Trait("Req", "NFR-SEC-01")]
    public async Task Requests_without_logging_in_get_401()
    {
        var anonymous = factory.CreateNornClient();

        (await anonymous.GetAsync("/api/v1/sagas")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await anonymous.GetAsync("/api/v1/today")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await anonymous.PostAsync("/api/v1/sagas", new { name = "X", key = "XX" })).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
