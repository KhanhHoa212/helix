using Helix.Application.Features.LearningCompanion;

namespace Helix.UnitTests.Features.LearningCompanion;

public class ActivityDayCalculatorTests
{
    // 2026-11-18 is a Wednesday.
    private static readonly DateOnly Today = new(2026, 11, 18);

    [Theory]
    [InlineData("2026-11-17T16:30:00Z", "2026-11-17")] // 23:30 in Vietnam: still the 17th
    [InlineData("2026-11-17T17:30:00Z", "2026-11-18")] // 00:30 in Vietnam: already the 18th, though UTC says the 17th
    [InlineData("2026-11-17T17:00:00Z", "2026-11-18")] // midnight in Vietnam belongs to the new day
    [InlineData("2026-11-17T16:59:59Z", "2026-11-17")]
    public void DayOf_FollowsTheVietnamCalendar(string instant, string expected) =>
        Assert.Equal(DateOnly.Parse(expected), ActivityDayCalculator.DayOf(DateTimeOffset.Parse(instant)));

    [Fact]
    public void DayOf_AnInstantWithAnOffsetIsReadAsTheSameMoment() =>
        Assert.Equal(new DateOnly(2026, 11, 18), ActivityDayCalculator.DayOf(DateTimeOffset.Parse("2026-11-18T00:30:00+07:00")));

    [Fact]
    public void ActiveDays_CollapsesSeveralActivitiesOfOneDayIntoOne()
    {
        var days = ActivityDayCalculator.ActiveDays([
            DateTimeOffset.Parse("2026-11-17T17:30:00Z"), // 00:30 on the 18th
            DateTimeOffset.Parse("2026-11-18T10:00:00Z"), // 17:00 on the 18th
            DateTimeOffset.Parse("2026-11-16T05:00:00Z"),
        ]);

        Assert.Equal([new DateOnly(2026, 11, 16), new DateOnly(2026, 11, 18)], days.OrderBy(d => d));
    }

    [Fact]
    public void CurrentStreak_WithNoActivity_IsZero() =>
        Assert.Equal(0, ActivityDayCalculator.CurrentStreak(new HashSet<DateOnly>(), Today));

    [Fact]
    public void CurrentStreak_CountsBackFromTodayThroughConsecutiveDays() =>
        Assert.Equal(3, ActivityDayCalculator.CurrentStreak(
            new HashSet<DateOnly> { Today, Today.AddDays(-1), Today.AddDays(-2), Today.AddDays(-4) }, Today));

    [Fact]
    public void CurrentStreak_ADayNotOverYetDoesNotBreakIt() =>
        Assert.Equal(2, ActivityDayCalculator.CurrentStreak(
            new HashSet<DateOnly> { Today.AddDays(-1), Today.AddDays(-2) }, Today));

    [Fact]
    public void CurrentStreak_AWholeDayWithoutActivityEndsIt() =>
        Assert.Equal(0, ActivityDayCalculator.CurrentStreak(
            new HashSet<DateOnly> { Today.AddDays(-2), Today.AddDays(-3) }, Today));

    [Fact]
    public void CurrentStreak_ASessionAtHalfPastMidnightCountsForTheNewDay()
    {
        // 00:30 on the 18th in Vietnam, with the 17th also active: a streak of two on the 18th, not one.
        var days = ActivityDayCalculator.ActiveDays([
            DateTimeOffset.Parse("2026-11-17T17:30:00Z"),
            DateTimeOffset.Parse("2026-11-16T09:00:00Z"),
        ]);

        Assert.Equal(1, ActivityDayCalculator.CurrentStreak(days, Today));          // the 18th, then a gap on the 17th
        Assert.Equal(1, ActivityDayCalculator.CurrentStreak(days, Today.AddDays(-1))); // on the 17th only the 16th exists
    }

    [Fact]
    public void StreakStart_IsTheFirstDayTheStreakCounts()
    {
        Assert.Null(ActivityDayCalculator.StreakStart(new HashSet<DateOnly> { Today.AddDays(-2) }, Today));
        Assert.Equal(Today.AddDays(-2), ActivityDayCalculator.StreakStart(
            new HashSet<DateOnly> { Today, Today.AddDays(-1), Today.AddDays(-2), Today.AddDays(-4) }, Today));
        // Today not studied yet: the streak runs back from yesterday.
        Assert.Equal(Today.AddDays(-2), ActivityDayCalculator.StreakStart(
            new HashSet<DateOnly> { Today.AddDays(-1), Today.AddDays(-2) }, Today));
    }

    [Fact]
    public void ActiveWeekdays_AreMondayBasedAndOnlyOfTheCurrentWeek()
    {
        var days = new HashSet<DateOnly>
        {
            new(2026, 11, 15), // Sunday of the previous week
            new(2026, 11, 16), // Monday
            new(2026, 11, 18), // Wednesday (today)
            new(2026, 11, 22), // Sunday
            new(2026, 11, 23), // Monday of the next week
        };

        Assert.Equal([0, 2, 6], ActivityDayCalculator.ActiveWeekdays(days, Today));
    }

    [Fact]
    public void ActiveWeekdays_OnASundayStillBelongToTheWeekThatEndsThatDay()
    {
        var sunday = new DateOnly(2026, 11, 22);

        Assert.Equal([0, 6], ActivityDayCalculator.ActiveWeekdays(new HashSet<DateOnly> { new(2026, 11, 16), sunday }, sunday));
    }
}
