using System.Text.Json;

namespace Norn.Api.IntegrationTests;

/// <summary>The hero who levels up as Quests and Sagas are completed (FR-HERO-01).</summary>
public sealed class HeroTests(NornApiFactory factory) : IClassFixture<NornApiFactory>
{
    private async Task<NornClient> NewMemberAsync()
    {
        var client = factory.CreateNornClient();
        await client.RegisterNewMemberAsync();
        return client;
    }

    private static Task<JsonElement> HeroAsync(NornClient client) => client.JsonAsync(HttpMethod.Get, "/api/v1/hero");

    private static async Task<string> DoneQuestAsync(NornClient client, string sagaId, string title)
    {
        var id = await client.CreateQuestAsync(sagaId, title);
        await client.JsonAsync(HttpMethod.Post, $"/api/v1/quests/{id}/move", new { toStatus = "urd" });
        return id;
    }

    private static void ShouldHave(JsonElement hero, int quests, int sagas, int level)
    {
        hero.GetProperty("questsCompleted").GetInt32().ShouldBe(quests);
        hero.GetProperty("sagasCompleted").GetInt32().ShouldBe(sagas);
        hero.GetProperty("level").GetInt32().ShouldBe(level);
    }

    [Fact]
    [Trait("Req", "FR-HERO-01")]
    public async Task A_new_member_is_a_level_1_Peasant()
    {
        var hero = await HeroAsync(await NewMemberAsync());

        ShouldHave(hero, quests: 0, sagas: 0, level: 1);
        hero.GetProperty("character").GetString().ShouldBe("male");
        hero.GetProperty("rank").GetString().ShouldBe("Peasant");
        hero.GetProperty("stage").GetInt32().ShouldBe(1);
        hero.GetProperty("xp").GetInt32().ShouldBe(0);
        hero.GetProperty("levelXp").GetInt32().ShouldBe(0);
        hero.GetProperty("nextLevelXp").GetInt32().ShouldBe(25);
    }

    [Fact]
    [Trait("Req", "FR-HERO-01")]
    public async Task Quests_in_Urd_count_and_moving_one_back_takes_it_off()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        var first = await DoneQuestAsync(client, saga, "One");
        await DoneQuestAsync(client, saga, "Two");
        await DoneQuestAsync(client, saga, "Three");
        await client.CreateQuestAsync(saga, "Not done");

        ShouldHave(await HeroAsync(client), quests: 3, sagas: 0, level: 2);   // 30 XP

        await client.JsonAsync(HttpMethod.Post, $"/api/v1/quests/{first}/move", new { toStatus = "verdandi" });

        ShouldHave(await HeroAsync(client), quests: 2, sagas: 0, level: 1);   // 20 XP
    }

    [Fact]
    [Trait("Req", "FR-HERO-01")]
    public async Task Completing_a_Saga_adds_50_XP_and_restoring_it_takes_them_off()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Thesis", "THS");

        await client.JsonAsync(HttpMethod.Post, $"/api/v1/sagas/{saga}/archive");
        var hero = await HeroAsync(client);
        ShouldHave(hero, quests: 0, sagas: 1, level: 2);
        hero.GetProperty("xp").GetInt32().ShouldBe(50);

        await client.JsonAsync(HttpMethod.Post, $"/api/v1/sagas/{saga}/restore");
        ShouldHave(await HeroAsync(client), quests: 0, sagas: 0, level: 1);
    }

    [Fact]
    [Trait("Req", "FR-HERO-01")]
    public async Task Deleting_a_finished_Quest_keeps_what_was_earned()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        var done = await DoneQuestAsync(client, saga, "Done");
        var open = await client.CreateQuestAsync(saga, "Open");

        (await client.DeleteAsync($"/api/v1/quests/{done}")).EnsureSuccessStatusCode();
        (await client.DeleteAsync($"/api/v1/quests/{open}")).EnsureSuccessStatusCode();

        ShouldHave(await HeroAsync(client), quests: 1, sagas: 0, level: 1);
    }

    [Fact]
    [Trait("Req", "FR-HERO-01")]
    public async Task Deleting_a_completed_Saga_keeps_it_and_its_finished_Quests()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        await DoneQuestAsync(client, saga, "One");
        await DoneQuestAsync(client, saga, "Two");
        await client.CreateQuestAsync(saga, "Never finished");
        await client.JsonAsync(HttpMethod.Post, $"/api/v1/sagas/{saga}/archive");

        (await client.SendAsync(HttpMethod.Delete, $"/api/v1/sagas/{saga}", new { confirmName = "Job search" }))
            .EnsureSuccessStatusCode();

        ShouldHave(await HeroAsync(client), quests: 2, sagas: 1, level: 3);   // 70 XP

        // Deleting an active Saga keeps its finished Quests but doesn't count the Saga.
        var other = await client.CreateSagaAsync("Thesis", "THS");
        await DoneQuestAsync(client, other, "Chapter one");
        (await client.SendAsync(HttpMethod.Delete, $"/api/v1/sagas/{other}", new { confirmName = "Thesis" }))
            .EnsureSuccessStatusCode();

        ShouldHave(await HeroAsync(client), quests: 3, sagas: 1, level: 3);   // 80 XP
    }

    [Fact]
    [Trait("Req", "NFR-SEC-01")]
    public async Task Each_member_sees_only_their_own_hero()
    {
        var alice = await NewMemberAsync();
        var saga = await alice.CreateSagaAsync("Job search", "JOB");
        var done = await DoneQuestAsync(alice, saga, "Mine");
        (await alice.DeleteAsync($"/api/v1/quests/{done}")).EnsureSuccessStatusCode();   // retired counter too
        await DoneQuestAsync(alice, saga, "Also mine");

        var bob = await NewMemberAsync();

        ShouldHave(await HeroAsync(bob), quests: 0, sagas: 0, level: 1);
        ShouldHave(await HeroAsync(alice), quests: 2, sagas: 0, level: 1);
    }

    [Fact]
    [Trait("Req", "FR-AUTH-04")]
    public async Task The_hero_needs_a_signed_in_member()
    {
        var response = await factory.CreateNornClient().GetAsync("/api/v1/hero");

        response.StatusCode.ShouldBe(System.Net.HttpStatusCode.Unauthorized);
    }

    [Fact]
    [Trait("Req", "FR-HERO-01")]
    public async Task Choosing_the_female_hero_is_remembered_and_keeps_progress()
    {
        var client = await NewMemberAsync();
        var saga = await client.CreateSagaAsync("Job search", "JOB");
        var done = await DoneQuestAsync(client, saga, "One");
        await DoneQuestAsync(client, saga, "Two");
        await DoneQuestAsync(client, saga, "Three");

        var chosen = await client.JsonAsync(HttpMethod.Put, "/api/v1/hero/character", new { character = "female" });

        chosen.GetProperty("character").GetString().ShouldBe("female");
        ShouldHave(chosen, quests: 3, sagas: 0, level: 2);

        // Banking a delete must not reset the choice, and the choice must not touch the totals.
        (await client.DeleteAsync($"/api/v1/quests/{done}")).EnsureSuccessStatusCode();
        var hero = await HeroAsync(client);
        hero.GetProperty("character").GetString().ShouldBe("female");
        ShouldHave(hero, quests: 3, sagas: 0, level: 2);

        var back = await client.JsonAsync(HttpMethod.Put, "/api/v1/hero/character", new { character = "male" });
        back.GetProperty("character").GetString().ShouldBe("male");
    }

    [Fact]
    [Trait("Req", "FR-HERO-01")]
    public async Task Choosing_a_hero_needs_a_valid_choice()
    {
        var client = await NewMemberAsync();

        (await client.SendAsync(HttpMethod.Put, "/api/v1/hero/character", new { })).StatusCode
            .ShouldBe(System.Net.HttpStatusCode.BadRequest);
        (await client.SendAsync(HttpMethod.Put, "/api/v1/hero/character", new { character = "dragon" })).StatusCode
            .ShouldBe(System.Net.HttpStatusCode.BadRequest);
    }
}
