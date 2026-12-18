using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Norn.Api.Shared.Persistence;

namespace Norn.Api.Modules.Quests;

/// <summary>What a Quest Log entry records (FR-QUEST-13). Archived and Restored arrive with FR-QUEST-08.</summary>
public enum LogKind { Created, Moved, Edited, Task, Archived, Restored, Note }

/// <summary>
/// The details of an automatic entry, stored as jsonb. Which fields are set depends on the kind:
/// <list type="bullet">
/// <item>Created: <c>To</c> is the status it started in.</item>
/// <item>Moved: <c>From</c> and <c>To</c> are statuses ("skuld", "backlog", …).</item>
/// <item>Edited: <c>Field</c> ("title", "priority", "dueDate", "description"), with <c>From</c>/<c>To</c>
///   except for the description, whose text is never copied.</item>
/// <item>Task: <c>Action</c> ("added", "checked", "unchecked", "deleted"), <c>TaskId</c> and the Task's <c>Title</c>.</item>
/// </list>
/// </summary>
public sealed record LogData(
    string? Field = null, string? From = null, string? To = null,
    string? Action = null, Guid? TaskId = null, string? Title = null);

/// <summary>
/// One line of a Quest's story: something that happened to it, or a note the member wrote (FR-QUEST-13, design §5.2).
/// Ids are UUIDv7, so ordering by id is ordering by time.
/// </summary>
public sealed class QuestLogEntry : IMemberOwned
{
    public Guid Id { get; init; } = Guid.CreateVersion7();
    public Guid QuestId { get; init; }
    public Guid MemberId { get; init; }
    public LogKind Kind { get; init; }

    /// <summary>The <see cref="LogData"/> of an automatic entry, as JSON. Null for notes.</summary>
    public string? Data { get; set; }

    /// <summary>A note's text. Null for automatic entries.</summary>
    public string? Body { get; set; }

    public DateTimeOffset At { get; init; }
    public DateTimeOffset? EditedAt { get; set; }
}

public static class LogRules
{
    public const int MaxNoteLength = 2_000;
    public const int MaxNotesPerQuest = 200;
    public const int PageSize = 50;

    /// <summary>Changes to the same thing within this window become one entry (FR-QUEST-13).</summary>
    public static readonly TimeSpan MergeWindow = TimeSpan.FromMinutes(2);
}

/// <summary>
/// Writes automatic Quest Log entries. Each is added to the context by the endpoint making the change, so it's
/// saved in the same transaction as the change it records (design §5.2). Writing an entry never touches the
/// Quest's row, so its version and UpdatedAt stay the same.
/// </summary>
public static class QuestLog
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public static LogData? Read(string? data) => data is null ? null : JsonSerializer.Deserialize<LogData>(data, Json);

    /// <summary>The API's name for a status or priority: "skuld", "urgent".</summary>
    public static string Name<T>(T value) where T : struct, Enum => value.ToString().ToLowerInvariant();

    public static void Created(NornDbContext db, Quest quest, DateTimeOffset now) =>
        Add(db, quest.Id, quest.MemberId, LogKind.Created, new LogData(To: Name(quest.Status)), now);

    /// <summary>A change of column. Reordering within a column isn't logged.</summary>
    public static Task MovedAsync(NornDbContext db, Quest quest, QuestStatus from, DateTimeOffset now) =>
        from == quest.Status ? Task.CompletedTask
            : ChangedAsync(db, quest, LogKind.Moved, field: null, Name(from), Name(quest.Status), now);

    /// <summary>A field changed from <paramref name="from"/> to <paramref name="to"/> (title, priority, due date).</summary>
    public static Task EditedAsync(NornDbContext db, Quest quest, string field, string? from, string? to, DateTimeOffset now) =>
        from == to ? Task.CompletedTask : ChangedAsync(db, quest, LogKind.Edited, field, from, to, now);

    /// <summary>"Description edited", once per burst of edits; the text itself isn't copied.</summary>
    public static async Task DescriptionEditedAsync(NornDbContext db, Quest quest, DateTimeOffset now)
    {
        var recent = await RecentAsync(db, quest.Id, LogKind.Edited, now);
        if (recent.Any(e => Read(e.Data)?.Field == "description")) return;
        Add(db, quest.Id, quest.MemberId, LogKind.Edited, new LogData(Field: "description"), now);
    }

    public static void TaskAdded(NornDbContext db, QuestTask task, DateTimeOffset now) =>
        Add(db, task.QuestId, task.MemberId, LogKind.Task, new LogData(Action: "added", TaskId: task.Id, Title: task.Title), now);

    public static void TaskDeleted(NornDbContext db, QuestTask task, DateTimeOffset now) =>
        Add(db, task.QuestId, task.MemberId, LogKind.Task, new LogData(Action: "deleted", TaskId: task.Id, Title: task.Title), now);

    /// <summary>
    /// A Task was checked or unchecked. Flipping it back within the merge window cancels the earlier entry
    /// instead of adding a second one, so a mis-click leaves no trace.
    /// </summary>
    public static async Task TaskToggledAsync(NornDbContext db, QuestTask task, DateTimeOffset now)
    {
        var recent = await RecentAsync(db, task.QuestId, LogKind.Task, now);
        var earlier = recent.FirstOrDefault(e => Read(e.Data) is { Action: "checked" or "unchecked" } d && d.TaskId == task.Id);
        if (earlier is not null)
        {
            db.QuestLog.Remove(earlier);
            return;
        }
        Add(db, task.QuestId, task.MemberId, LogKind.Task,
            new LogData(Action: task.IsDone ? "checked" : "unchecked", TaskId: task.Id, Title: task.Title), now);
    }

    /// <summary>
    /// Records a change of one thing (a field, or the column), merging it into an entry for the same thing written
    /// in the last two minutes with nothing else in between: that entry keeps its original "from" and takes the new "to". If the result is no
    /// change at all, the entry is removed (design §5.2).
    /// </summary>
    private static async Task ChangedAsync(
        NornDbContext db, Quest quest, LogKind kind, string? field, string? from, string? to, DateTimeOffset now)
    {
        var recent = await RecentAsync(db, quest.Id, kind, now);
        var earlier = recent.Select(e => (Entry: e, Data: Read(e.Data)!)).FirstOrDefault(x => x.Data.Field == field);
        if (earlier.Entry is null)
        {
            Add(db, quest.Id, quest.MemberId, kind, new LogData(Field: field, From: from, To: to), now);
            return;
        }

        if (earlier.Data.From == to) db.QuestLog.Remove(earlier.Entry);
        else earlier.Entry.Data = Write(earlier.Data with { To = to });
    }

    /// <summary>
    /// The entries a new one of <paramref name="kind"/> may merge with: this Quest's latest run of entries of that
    /// kind, from the merge window, newest first. Anything of another kind in between ends the run, so a Quest that
    /// was committed, worked on, then completed keeps all three steps even if it all took a minute.
    /// </summary>
    private static async Task<List<QuestLogEntry>> RecentAsync(NornDbContext db, Guid questId, LogKind kind, DateTimeOffset now)
    {
        var since = now - LogRules.MergeWindow;
        var recent = await db.QuestLog.Where(e => e.QuestId == questId && e.At >= since)
            .OrderByDescending(e => e.Id)
            .ToListAsync();
        return recent.TakeWhile(e => e.Kind == kind).ToList();
    }

    private static void Add(NornDbContext db, Guid questId, Guid memberId, LogKind kind, LogData data, DateTimeOffset now) =>
        db.QuestLog.Add(new QuestLogEntry { QuestId = questId, MemberId = memberId, Kind = kind, Data = Write(data), At = now });

    private static string Write(LogData data) => JsonSerializer.Serialize(data, Json);
}
