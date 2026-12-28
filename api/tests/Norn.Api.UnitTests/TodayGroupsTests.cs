using Norn.Api.Modules.Board;
using Norn.Api.Modules.Quests;
using Norn.Api.Modules.Sagas;
using Norn.Api.Modules.Today;
using Norn.Api.Shared;

namespace Norn.Api.UnitTests;

/// <summary>How the Today view groups and orders Quests (FR-TODAY-01).</summary>
[Trait("Req", "FR-TODAY-01")]
public sealed class TodayGroupsTests
{
    private static readonly DateOnly Today = new(2026, 12, 2);
    private static readonly SagaDto Saga = new(Guid.NewGuid(), "JOB", "Job search", "#8ec5e8", null);

    private static TodayItem Item(string title, QuestStatus status, int? dueInDays, QuestPriority priority = QuestPriority.Medium)
    {
        DateOnly? due = dueInDays is { } days ? Today.AddDays(days) : null;
        return new TodayItem(Saga, new BoardCard(
            Guid.CreateVersion7(), "JOB-1", title, status, priority, due, MemberToday.DueState(due, status == QuestStatus.Urd, Today),
            0, 0, null, 0, "1"));
    }

    private static string[] Titles(IEnumerable<TodayItem> items) => items.Select(i => i.Quest.Title).ToArray();

    [Fact]
    public void Each_Quest_appears_once_in_the_first_group_it_fits()
    {
        var view = TodayDto.From(Today, [
            Item("Late and started", QuestStatus.Verdandi, -1),
            Item("Due and started", QuestStatus.Verdandi, 0),
            Item("Started, due later", QuestStatus.Verdandi, 5),
            Item("Started, no date", QuestStatus.Verdandi, null),
            Item("Late in the backlog", QuestStatus.Backlog, -2),
            Item("Not started, due later", QuestStatus.Skuld, 1),
            Item("Done late", QuestStatus.Urd, -1),
        ]);

        Titles(view.Overdue).ShouldBe(["Late in the backlog", "Late and started"]);
        Titles(view.DueToday).ShouldBe(["Due and started"]);
        Titles(view.InProgress).ShouldBe(["Started, due later", "Started, no date"]);
    }

    [Fact]
    public void Overdue_runs_oldest_first_then_by_priority()
    {
        var view = TodayDto.From(Today, [
            Item("Yesterday, low", QuestStatus.Skuld, -1, QuestPriority.Low),
            Item("Yesterday, urgent", QuestStatus.Skuld, -1, QuestPriority.Urgent),
            Item("Last week, low", QuestStatus.Skuld, -7, QuestPriority.Low),
        ]);

        Titles(view.Overdue).ShouldBe(["Last week, low", "Yesterday, urgent", "Yesterday, low"]);
    }

    [Fact]
    public void Due_today_and_in_progress_run_by_priority_then_due_date()
    {
        var view = TodayDto.From(Today, [
            Item("Today, medium", QuestStatus.Skuld, 0),
            Item("Today, high", QuestStatus.Skuld, 0, QuestPriority.High),
            Item("High, no date", QuestStatus.Verdandi, null, QuestPriority.High),
            Item("Low, tomorrow", QuestStatus.Verdandi, 1, QuestPriority.Low),
            Item("High, next week", QuestStatus.Verdandi, 7, QuestPriority.High),
            Item("High, tomorrow", QuestStatus.Verdandi, 1, QuestPriority.High),
        ]);

        Titles(view.DueToday).ShouldBe(["Today, high", "Today, medium"]);
        Titles(view.InProgress).ShouldBe(["High, tomorrow", "High, next week", "High, no date", "Low, tomorrow"]);
    }
}
