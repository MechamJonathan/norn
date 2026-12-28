using Norn.Api.Shared;

namespace Norn.Api.UnitTests;

/// <summary>The member's "today" and where a due date stands (design §10.1–10.2, FR-QUEST-05).</summary>
public sealed class MemberTodayTests
{
    /// <summary>The Denver example from design §10.2, as written.</summary>
    [Theory]
    [InlineData("2026-12-03T06:30:00Z", "2026-12-02")]   // Dec 2, 23:30 in Denver
    [InlineData("2026-12-03T07:01:00Z", "2026-12-03")]   // Dec 3, 00:01 in Denver
    public void Today_is_the_date_in_the_members_time_zone(string utc, string today)
    {
        MemberToday.In("America/Denver", DateTimeOffset.Parse(utc)).ShouldBe(DateOnly.Parse(today));
    }

    [Fact]
    public void An_unknown_time_zone_falls_back_to_UTC()
    {
        MemberToday.In("Not/AZone", DateTimeOffset.Parse("2026-12-03T06:30:00Z")).ShouldBe(new DateOnly(2026, 12, 3));
    }

    [Theory]
    [InlineData("America/Denver", true)]
    [InlineData("Asia/Kolkata", true)]
    [InlineData("UTC", true)]
    [InlineData("Not/AZone", false)]
    [InlineData("", false)]
    [InlineData("Mountain Standard Time", false)]   // a Windows name: .NET knows it, browsers don't
    public void Only_IANA_time_zones_are_accepted(string name, bool accepted)
    {
        MemberToday.IsTimeZone(name).ShouldBe(accepted);
    }

    [Theory]
    [InlineData("2026-12-01", false, DueState.Overdue)]
    [InlineData("2026-12-02", false, DueState.Today)]
    [InlineData("2026-12-03", false, DueState.Soon)]       // tomorrow
    [InlineData("2026-12-04", false, DueState.Soon)]       // the day after
    [InlineData("2026-12-05", false, DueState.ThisWeek)]
    [InlineData("2026-12-09", false, DueState.ThisWeek)]   // a week from today
    [InlineData("2026-12-10", false, DueState.Upcoming)]
    [InlineData("2026-12-01", true, DueState.None)]        // done Quests are never overdue
    [InlineData(null, false, DueState.None)]
    public void A_due_date_is_overdue_today_soon_this_week_or_upcoming(string? due, bool done, DueState expected)
    {
        var today = new DateOnly(2026, 12, 2);
        MemberToday.DueState(due is null ? null : DateOnly.Parse(due), done, today).ShouldBe(expected);
    }
}
