using Norn.Api.Shared.Persistence;

namespace Norn.Api.Modules.Quests;

/// <summary>Where a Quest is in its life (glossary). Backlog is off the board; the other three are its columns.</summary>
public enum QuestStatus { Backlog, Skuld, Verdandi, Urd }

public enum QuestPriority { Urgent, High, Medium, Low }

/// <summary>A single piece of work: the card that moves across the board (design §5).</summary>
public sealed class Quest : IMemberOwned
{
    public Guid Id { get; init; } = Guid.CreateVersion7();
    public Guid SagaId { get; set; }
    public Guid MemberId { get; init; }

    /// <summary>Per-Saga number: JOB-13 → 13. Never reused (FR-QUEST-01).</summary>
    public int Number { get; init; }

    public string Title { get; set; } = "";
    public string? Description { get; set; }
    public QuestStatus Status { get; set; } = QuestStatus.Skuld;

    /// <summary>Fractional order key within (Saga, Status); sorts byte by byte (design §7).</summary>
    public string Rank { get; set; } = "";

    public QuestPriority Priority { get; set; } = QuestPriority.Medium;
    public DateOnly? DueDate { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }
    public DateTimeOffset? ArchivedAt { get; set; }
    public DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public static class QuestRules
{
    public const int MaxTitleLength = 200;
    public const int MaxDescriptionLength = 10_000;
}
