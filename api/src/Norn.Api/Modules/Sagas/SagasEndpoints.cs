using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Norn.Api.Shared;
using Norn.Api.Shared.Persistence;
using Norn.Api.Shared.Security;

namespace Norn.Api.Modules.Sagas;

public sealed record CreateSagaRequest(string? Name, string? Key, string? Color);
public sealed record UpdateSagaRequest(string? Name, string? Color);
public sealed record SagaDto(Guid Id, string Key, string Name, string Color)
{
    public static SagaDto From(Saga s) => new(s.Id, s.Key, s.Name, s.Color);
}

/// <summary>Create, list, and edit Sagas (FR-SAGA-01–03).</summary>
public static partial class SagasEndpoints
{
    [GeneratedRegex("^[A-Z]{2,5}$")] private static partial Regex KeyPattern();
    [GeneratedRegex("^#[0-9a-fA-F]{6}$")] private static partial Regex ColorPattern();

    public static RouteGroupBuilder MapSagas(this RouteGroupBuilder api)
    {
        var sagas = api.MapGroup("/sagas").WithTags("Sagas").RequireAuthorization();

        sagas.MapGet("", List);
        sagas.MapPost("", Create);
        sagas.MapPatch("/{id:guid}", Update);

        return api;
    }

    // FR-SAGA-02: all active Sagas, alphabetical.
    private static async Task<IResult> List(NornDbContext db) =>
        Results.Ok(await db.Sagas
            .Where(s => s.ArchivedAt == null)
            .OrderBy(s => s.Name)
            .Select(s => new SagaDto(s.Id, s.Key, s.Name, s.Color))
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
}
