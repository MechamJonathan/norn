using Microsoft.EntityFrameworkCore;
using Norn.Api.Modules.Board;
using Norn.Api.Shared;
using Norn.Api.Shared.Persistence;
using Norn.Api.Shared.Security;

namespace Norn.Api.Modules.Quests;

public sealed record NoteRequest(string? Body);

/// <summary>An entry as the client sees it. <c>Data</c> is set for automatic entries, <c>Body</c> for notes.</summary>
public sealed record LogEntryDto(Guid Id, LogKind Kind, LogData? Data, string? Body, DateTimeOffset At, DateTimeOffset? EditedAt)
{
    public static LogEntryDto From(QuestLogEntry e) => new(e.Id, e.Kind, QuestLog.Read(e.Data), e.Body, e.At, e.EditedAt);
}

/// <summary>A page of the log, newest first. <c>HasMore</c> says whether older entries remain.</summary>
public sealed record LogPage(IReadOnlyList<LogEntryDto> Entries, bool HasMore);

/// <summary>
/// The Quest Log (FR-QUEST-13): read a Quest's history a page at a time, and add, edit or delete notes.
/// Automatic entries are written by the endpoints that make the changes (see <see cref="QuestLog"/>) and can't be
/// changed here.
/// </summary>
public static class QuestLogEndpoints
{
    private const string NotANote = "Only notes can be changed. The rest of the log is a record of what happened.";

    public static RouteGroupBuilder MapQuestLog(this RouteGroupBuilder api)
    {
        api.MapGet("/quests/{questId:guid}/log", List).Produces<LogPage>().WithTags("Quest Log").RequireAuthorization();
        api.MapPost("/quests/{questId:guid}/log", AddNote).Produces<LogEntryDto>(201).WithTags("Quest Log").RequireAuthorization();

        var log = api.MapGroup("/log").WithTags("Quest Log").RequireAuthorization();
        log.MapPatch("/{id:guid}", EditNote).Produces<LogEntryDto>();
        log.MapDelete("/{id:guid}", DeleteNote).Produces(204);

        return api;
    }

    /// <summary>The newest 50 entries, or the 50 before entry <paramref name="before"/>.</summary>
    private static async Task<IResult> List(Guid questId, Guid? before, NornDbContext db)
    {
        if (!await db.Quests.AnyAsync(q => q.Id == questId)) return Problems.NotFound();

        var query = db.QuestLog.Where(e => e.QuestId == questId);
        if (before is not null) query = query.Where(e => e.Id.CompareTo(before.Value) < 0);

        var rows = await query.OrderByDescending(e => e.Id).Take(LogRules.PageSize + 1).ToListAsync();
        var entries = rows.Take(LogRules.PageSize).Select(LogEntryDto.From).ToList();
        return Results.Ok(new LogPage(entries, HasMore: rows.Count > LogRules.PageSize));
    }

    private static async Task<IResult> AddNote(Guid questId, NoteRequest request, NornDbContext db, ICurrentMember member, TimeProvider clock)
    {
        var body = request.Body?.Trim() ?? "";
        if (Invalid(body) is { } refused)
            return await db.Quests.AnyAsync(q => q.Id == questId) ? refused : Problems.NotFound();

        return await ColumnOrder.InTransactionAsync(db, async () =>
        {
            // Counted under the Quest's lock, so notes saved at the same moment can't get past the limit.
            if (!await TaskOrder.LockQuestAsync(db, member.Id, questId)) return Problems.NotFound();
            if (await db.QuestLog.CountAsync(e => e.QuestId == questId && e.Kind == LogKind.Note) >= LogRules.MaxNotesPerQuest)
                return Validation.Single("body", $"This Quest already has {LogRules.MaxNotesPerQuest} notes, the most allowed. Delete an old one first.");

            var note = new QuestLogEntry { QuestId = questId, MemberId = member.Id, Kind = LogKind.Note, Body = body, At = clock.GetUtcNow() };
            db.QuestLog.Add(note);
            await db.SaveChangesAsync();
            return Results.Created($"/api/v1/log/{note.Id}", LogEntryDto.From(note));
        }, () => Problems.Conflict("The log changed. Try again."));
    }

    private static async Task<IResult> EditNote(Guid id, NoteRequest request, NornDbContext db, TimeProvider clock)
    {
        var entry = await db.QuestLog.FirstOrDefaultAsync(e => e.Id == id);
        if (entry is null) return Problems.NotFound();
        if (entry.Kind != LogKind.Note) return Problems.Conflict(NotANote);

        var body = request.Body?.Trim() ?? "";
        if (Invalid(body) is { } refused) return refused;

        if (body != entry.Body)
        {
            entry.Body = body;
            entry.EditedAt = clock.GetUtcNow();
            await db.SaveChangesAsync();
        }
        return Results.Ok(LogEntryDto.From(entry));
    }

    private static async Task<IResult> DeleteNote(Guid id, NornDbContext db)
    {
        var entry = await db.QuestLog.FirstOrDefaultAsync(e => e.Id == id);
        if (entry is null) return Problems.NotFound();
        if (entry.Kind != LogKind.Note) return Problems.Conflict(NotANote);

        db.QuestLog.Remove(entry);
        await db.SaveChangesAsync();
        return Results.NoContent();
    }

    private static IResult? Invalid(string body) =>
        body.Length is >= 1 and <= LogRules.MaxNoteLength ? null
            : Validation.Single("body", body.Length == 0
                ? "Write something first."
                : $"A note can be at most {LogRules.MaxNoteLength:N0} characters. This one has {body.Length:N0}.");
}
