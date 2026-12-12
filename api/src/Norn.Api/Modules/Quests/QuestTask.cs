using Norn.Api.Shared.Persistence;

namespace Norn.Api.Modules.Quests;

/// <summary>
/// One step in a Quest's checklist (FR-QUEST-06). Named QuestTask so it doesn't clash with
/// System.Threading.Tasks.Task; the table is <c>tasks</c>.
/// </summary>
public sealed class QuestTask : IMemberOwned
{
    public Guid Id { get; init; } = Guid.CreateVersion7();
    public Guid QuestId { get; init; }
    public Guid MemberId { get; init; }
    public string Title { get; set; } = "";
    public bool IsDone { get; set; }

    /// <summary>Fractional order key within the Quest, like a card's rank (design §7.7).</summary>
    public string Rank { get; set; } = "";

    public DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public static class TaskRules
{
    public const int MaxTitleLength = 200;
    public const int MaxPerQuest = 50;
}
