using Microsoft.EntityFrameworkCore;
using Norn.Api.Shared.Persistence;

namespace Norn.Api.Shared;

/// <summary>
/// Where a due date stands for the member today (design §10.1, FR-QUEST-05). Worked out by the server, in the
/// member's saved time zone, so every view agrees. A done Quest (Urd) is never overdue.
/// </summary>
public enum DueState { None, Overdue, Today, Soon, ThisWeek, Upcoming }

/// <summary>The member's "today": now, converted to their saved time zone (design §10.1).</summary>
public static class MemberToday
{
    /// <summary>Due within this many days after today counts as "soon": tomorrow and the day after.</summary>
    public const int SoonDays = 2;

    /// <summary>"This week" is today and the next 7 days, not a calendar week, so it means as much on a Sunday (FR-FILTER-01).</summary>
    public const int WeekDays = 7;

    public static async Task<DateOnly> ForAsync(NornDbContext db, Guid memberId, TimeProvider clock)
    {
        var timeZone = await db.Users.Where(m => m.Id == memberId).Select(m => m.TimeZone).FirstOrDefaultAsync();
        return In(timeZone ?? "UTC", clock.GetUtcNow());
    }

    /// <summary>
    /// Whether this is an IANA name we know, like "America/Denver" (design §10.4). .NET also accepts Windows names
    /// ("Mountain Standard Time"), but browsers don't, so those are refused.
    /// </summary>
    public static bool IsTimeZone(string name) =>
        name.Length <= 64 && TimeZoneInfo.TryFindSystemTimeZoneById(name, out var zone) && zone.HasIanaId;

    public static DateOnly In(string timeZone, DateTimeOffset now)
    {
        var zone = TimeZoneInfo.TryFindSystemTimeZoneById(timeZone, out var found) ? found : TimeZoneInfo.Utc;
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);
    }

    public static DueState DueState(DateOnly? due, bool done, DateOnly today) => due switch
    {
        null => Shared.DueState.None,
        _ when done => Shared.DueState.None,
        { } d when d < today => Shared.DueState.Overdue,
        { } d when d == today => Shared.DueState.Today,
        { } d when d.DayNumber - today.DayNumber <= SoonDays => Shared.DueState.Soon,
        { } d when d.DayNumber - today.DayNumber <= WeekDays => Shared.DueState.ThisWeek,
        _ => Shared.DueState.Upcoming,
    };
}
