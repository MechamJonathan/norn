using Norn.Api.Shared.Persistence;

namespace Norn.Api.Modules.Sagas;

/// <summary>A long-running area of work that groups Quests, e.g. "Job search" (glossary, design §5).</summary>
public sealed class Saga : IMemberOwned
{
    public Guid Id { get; init; } = Guid.CreateVersion7();
    public Guid MemberId { get; init; }

    /// <summary>2–5 uppercase letters, unique per member, never changes (FR-SAGA-03). Prefix of Quest IDs: JOB-12.</summary>
    public string Key { get; init; } = "";

    public string Name { get; set; } = "";
    public string Color { get; set; } = SagaRules.DefaultColor;

    /// <summary>Next Quest number to hand out; only ever goes up (design §5.4).</summary>
    public int NextQuestNumber { get; set; } = 1;

    public DateTimeOffset? ArchivedAt { get; set; }
    public DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public static class SagaRules
{
    public const int MaxNameLength = 80;
    public const string DefaultColor = "#8ec5e8";
}
