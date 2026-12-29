using Microsoft.EntityFrameworkCore;
using Norn.Api.Modules.Board;
using Norn.Api.Modules.Quests;
using Norn.Api.Modules.Sagas;
using Norn.Api.Shared;
using Norn.Api.Shared.Persistence;
using Norn.Api.Shared.Security;

namespace Norn.Api.Modules.Today;

/// <summary>A Quest that needs attention, and the Saga it belongs to.</summary>
public sealed record TodayItem(SagaDto Saga, BoardCard Quest);

/// <summary>What needs the member today, across every active Saga (FR-TODAY-01). <c>Today</c> is their date, not the server's.</summary>
public sealed record TodayDto(
    DateOnly Today, IReadOnlyList<TodayItem> Overdue, IReadOnlyList<TodayItem> DueToday, IReadOnlyList<TodayItem> InProgress)
{
    /// <summary>
    /// Sorts items into the three groups. Each lands in the first one it fits: overdue, due today, then in progress.
    /// Overdue runs oldest due date first; the others go by priority, then due date (none last).
    /// </summary>
    public static TodayDto From(DateOnly today, IEnumerable<TodayItem> items)
    {
        var all = items.Where(i => i.Quest.Status != QuestStatus.Urd).ToList();
        return new TodayDto(
            today,
            Overdue: [.. all.Where(i => i.Quest.DueState == DueState.Overdue)
                .OrderBy(i => i.Quest.DueDate).ThenBy(i => i.Quest.Priority).ThenBy(i => i.Quest.Id)],
            DueToday: [.. all.Where(i => i.Quest.DueState == DueState.Today)
                .OrderBy(i => i.Quest.Priority).ThenBy(i => i.Quest.Id)],
            InProgress: [.. all.Where(i => i.Quest.Status == QuestStatus.Verdandi && i.Quest.DueState is not (DueState.Overdue or DueState.Today))
                .OrderBy(i => i.Quest.Priority).ThenBy(i => i.Quest.DueDate ?? DateOnly.MaxValue).ThenBy(i => i.Quest.Id)]);
    }
}

/// <summary>The Today view (FR-TODAY-01–03, design §10). Moving a Quest from it uses the board's move endpoint.</summary>
public static class TodayEndpoints
{
    public static RouteGroupBuilder MapToday(this RouteGroupBuilder api)
    {
        api.MapGet("/today", Get).Produces<TodayDto>().WithTags("Today").RequireAuthorization();
        return api;
    }

    private static async Task<IResult> Get(NornDbContext db, ICurrentMember member, TimeProvider clock)
    {
        var today = await MemberToday.ForAsync(db, member.Id, clock);
        var sagas = await db.Sagas.Where(s => s.ArchivedAt == null).ToDictionaryAsync(s => s.Id);

        // Backlog Quests count too once they're due: a deadline doesn't wait until the Quest is on the board.
        var cards = await db.Quests
            .Where(q => q.ArchivedAt == null && q.Status != QuestStatus.Urd && (q.DueDate <= today || q.Status == QuestStatus.Verdandi))
            .Where(q => sagas.Keys.Contains(q.SagaId))
            .ToCardsAsync(db, sagas.ToDictionary(s => s.Key, s => s.Value.Key), today);

        return Results.Ok(TodayDto.From(today, cards.Select(c => new TodayItem(SagaDto.From(sagas[c.SagaId]), c.Card))));
    }
}
