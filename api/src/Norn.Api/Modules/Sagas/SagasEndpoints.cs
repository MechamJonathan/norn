using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Norn.Api.Modules.Hero;
using Norn.Api.Modules.Quests;
using Norn.Api.Shared;
using Norn.Api.Shared.Persistence;
using Norn.Api.Shared.Security;

namespace Norn.Api.Modules.Sagas;

public sealed record CreateSagaRequest(string? Name, string? Key, string? Color = null);
public sealed record UpdateSagaRequest(string? Name = null, string? Color = null);
public sealed record DeleteSagaRequest(string? ConfirmName);

/// <summary>A Saga. <c>CompletedAt</c> is set when it has been marked completed (archived, FR-SAGA-04).</summary>
public sealed record SagaDto(Guid Id, string Key, string Name, string Color, DateTimeOffset? CompletedAt)
{
    public static SagaDto From(Saga s) => new(s.Id, s.Key, s.Name, s.Color, s.ArchivedAt);
}

/// <summary>One row of the Manage Sagas page: the Saga plus how much of it is done.</summary>
public sealed record SagaOverviewDto(
    Guid Id, string Key, string Name, string Color, DateTimeOffset? CompletedAt, int QuestCount, int DoneCount);

/// <summary>Create, list, edit, complete (archive), restore, and delete Sagas (FR-SAGA-01–05).</summary>
public static partial class SagasEndpoints
{
    [GeneratedRegex("^[A-Z]{2,5}$")] private static partial Regex KeyPattern();
    [GeneratedRegex("^#[0-9a-fA-F]{6}$")] private static partial Regex ColorPattern();

    public static RouteGroupBuilder MapSagas(this RouteGroupBuilder api)
    {
        var sagas = api.MapGroup("/sagas").WithTags("Sagas").RequireAuthorization();

        sagas.MapGet("", List).Produces<List<SagaDto>>();
        sagas.MapPost("", Create).Produces<SagaDto>(201);
        sagas.MapPatch("/{id:guid}", Update).Produces<SagaDto>();
        sagas.MapGet("/overview", Overview).Produces<List<SagaOverviewDto>>();
        sagas.MapPost("/{id:guid}/archive", Archive).Produces<SagaDto>();
        sagas.MapPost("/{id:guid}/restore", Restore).Produces<SagaDto>();
        sagas.MapDelete("/{id:guid}", Delete).Produces(204);

        return api;
    }

    // FR-SAGA-02: all active Sagas, alphabetical.
    private static async Task<IResult> List(NornDbContext db) =>
        Results.Ok(await db.Sagas
            .Where(s => s.ArchivedAt == null)
            .OrderBy(s => s.Name)
            .Select(s => new SagaDto(s.Id, s.Key, s.Name, s.Color, s.ArchivedAt))
            .ToListAsync());

    private static async Task<IResult> Create(CreateSagaRequest request, NornDbContext db, ICurrentMember member, TimeProvider clock)
    {
        var name = request.Name?.Trim() ?? "";
        var key = request.Key?.Trim().ToUpperInvariant() ?? "";
        var color = string.IsNullOrWhiteSpace(request.Color) ? SagaRules.DefaultColor : request.Color.Trim();

        var validation = new Validation()
            .Require(name.Length is >= 1 and <= SagaRules.MaxNameLength, "name", $"Name must be 1–{SagaRules.MaxNameLength} characters.")
            .Require(KeyPattern().IsMatch(key), "key", "Key must be 2–5 letters.")
            .Require(ColorPattern().IsMatch(color), "color", "Color must look like #8ec5e8.");
        if (!validation.IsValid) return validation.Problem();

        // Keys are unique per member, including archived Sagas (FR-SAGA-01).
        if (await db.Sagas.AnyAsync(s => s.Key == key))
            return Validation.Single("key", $"You already have a Saga with the key {key}.");

        var now = clock.GetUtcNow();
        var saga = new Saga { MemberId = member.Id, Key = key, Name = name, Color = color, CreatedAt = now, UpdatedAt = now };
        db.Sagas.Add(saga);
        await db.SaveChangesAsync();

        return Results.Created($"/api/v1/sagas/{saga.Id}", SagaDto.From(saga));
    }

    // FR-SAGA-03: rename or recolor. The key can't change, so it isn't accepted here.
    private static async Task<IResult> Update(Guid id, UpdateSagaRequest request, NornDbContext db, TimeProvider clock)
    {
        var saga = await db.Sagas.FirstOrDefaultAsync(s => s.Id == id);
        if (saga is null) return Problems.NotFound();

        var name = request.Name?.Trim();
        var color = request.Color?.Trim();
        var validation = new Validation()
            .Require(name is null || name.Length is >= 1 and <= SagaRules.MaxNameLength, "name", $"Name must be 1–{SagaRules.MaxNameLength} characters.")
            .Require(color is null || ColorPattern().IsMatch(color), "color", "Color must look like #8ec5e8.");
        if (!validation.IsValid) return validation.Problem();

        if (name is not null) saga.Name = name;
        if (color is not null) saga.Color = color;
        saga.UpdatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();

        return Results.Ok(SagaDto.From(saga));
    }

    // The Manage Sagas page: every Saga, active first (alphabetical), then completed (newest first).
    private static async Task<IResult> Overview(NornDbContext db)
    {
        var sagas = await db.Sagas.ToListAsync();
        var counts = await db.Quests
            .Where(q => q.ArchivedAt == null)
            .GroupBy(q => q.SagaId)
            .Select(g => new { SagaId = g.Key, Total = g.Count(), Done = g.Count(q => q.Status == QuestStatus.Urd) })
            .ToDictionaryAsync(c => c.SagaId);

        var rows = sagas
            .OrderBy(s => s.ArchivedAt is not null)
            .ThenBy(s => s.ArchivedAt is null ? s.Name : null)
            .ThenByDescending(s => s.ArchivedAt)
            .Select(s =>
            {
                var c = counts.GetValueOrDefault(s.Id);
                return new SagaOverviewDto(s.Id, s.Key, s.Name, s.Color, s.ArchivedAt, c?.Total ?? 0, c?.Done ?? 0);
            });

        return Results.Ok(rows);
    }

    // FR-SAGA-04: "Mark as completed" in the UI. Hidden from the switcher, untouched otherwise.
    private static async Task<IResult> Archive(Guid id, NornDbContext db, TimeProvider clock)
    {
        var saga = await db.Sagas.FirstOrDefaultAsync(s => s.Id == id);
        if (saga is null) return Problems.NotFound();

        if (saga.ArchivedAt is null)
        {
            var now = clock.GetUtcNow();
            saga.ArchivedAt = now;
            saga.UpdatedAt = now;
            await db.SaveChangesAsync();
        }
        return Results.Ok(SagaDto.From(saga));
    }

    // FR-SAGA-04: bring a completed Saga back exactly as it was.
    private static async Task<IResult> Restore(Guid id, NornDbContext db, TimeProvider clock)
    {
        var saga = await db.Sagas.FirstOrDefaultAsync(s => s.Id == id);
        if (saga is null) return Problems.NotFound();

        if (saga.ArchivedAt is not null)
        {
            saga.ArchivedAt = null;
            saga.UpdatedAt = clock.GetUtcNow();
            await db.SaveChangesAsync();
        }
        return Results.Ok(SagaDto.From(saga));
    }

    /// <summary>
    /// FR-SAGA-05: permanent delete. The request must repeat the Saga's name, so a stray click or
    /// script can't delete one by accident. The database cascades to its Quests.
    /// </summary>
    private static async Task<IResult> Delete(
        Guid id, [Microsoft.AspNetCore.Mvc.FromBody] DeleteSagaRequest request, NornDbContext db, TimeProvider clock)
    {
        var saga = await db.Sagas.FirstOrDefaultAsync(s => s.Id == id);
        if (saga is null) return Problems.NotFound();

        var typed = request.ConfirmName?.Trim() ?? "";
        if (!string.Equals(typed, saga.Name.Trim(), StringComparison.OrdinalIgnoreCase))
            return Validation.Single("confirmName", $"Type the Saga's name, {saga.Name}, to confirm.");

        // Its finished Quests (and the Saga, if completed) keep counting toward the hero (FR-HERO-01).
        var doneQuests = await db.Quests.CountAsync(q => q.SagaId == saga.Id && q.Status == QuestStatus.Urd);
        await HeroProgress.RetireAsync(
            db, saga.MemberId, quests: doneQuests, sagas: saga.ArchivedAt is null ? 0 : 1, clock.GetUtcNow());

        db.Sagas.Remove(saga);
        await db.SaveChangesAsync();
        return Results.NoContent();
    }
}
