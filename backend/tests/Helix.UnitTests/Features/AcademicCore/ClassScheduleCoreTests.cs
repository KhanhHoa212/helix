using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;

namespace Helix.UnitTests.Features.AcademicCore;

[Trait("Report", "UT-ACAD-07")]
public class ClassScheduleCoreTests
{
    private static ClassScheduleSlot Slot(DayOfWeek day, int start, int end) => new(day, new(start, 0), new(end, 0));

    [Fact]
    public void Validate_WithValidSlots_AcceptsAndFormatsWeeklyPattern()
    {
        ClassScheduleSlot[] slots = [Slot(DayOfWeek.Wednesday, 18, 20), Slot(DayOfWeek.Monday, 18, 20)];
        ScheduleFormatter.ValidateSlots(slots);
        Assert.Equal("T2, T4 (18:00 - 20:00)", ScheduleFormatter.FormatSchedulePattern(slots));
    }

    [Fact]
    public void Validate_WhenStartEqualsEnd_RejectsZeroDuration()
    {
        Assert.Throws<ArgumentException>(() => ScheduleFormatter.ValidateSlots([Slot(DayOfWeek.Monday, 19, 19)]));
    }

    [Fact]
    public void Validate_WhenSameDaySlotsOverlap_RejectsSlots()
    {
        Assert.Throws<ArgumentException>(() => ScheduleFormatter.ValidateSlots(
            [Slot(DayOfWeek.Monday, 18, 20), Slot(DayOfWeek.Monday, 19, 21)]));
    }

    [Fact]
    public void Validate_WhenSlotsAreAdjacent_AcceptsTouchingBoundary()
    {
        var first = Slot(DayOfWeek.Monday, 18, 19);
        var second = Slot(DayOfWeek.Monday, 19, 20);
        ScheduleFormatter.ValidateSlots([first, second]);
        Assert.False(ScheduleFormatter.DoSlotsConflict(first, second));
    }

    [Fact]
    public void Validate_WhenTimesMatchOnDifferentDays_AcceptsSlots()
    {
        var first = Slot(DayOfWeek.Monday, 19, 20);
        var second = Slot(DayOfWeek.Wednesday, 19, 20);
        ScheduleFormatter.ValidateSlots([first, second]);
        Assert.False(ScheduleFormatter.DoSlotsConflict(first, second));
    }

    [Fact]
    public void DateRanges_WhenOneEndsOnTheOthersStart_OverlapInclusively()
    {
        Assert.True(ScheduleFormatter.DoDateRangesOverlap(new(2026, 10, 1), new(2026, 10, 6), new(2026, 10, 6), new(2026, 10, 31)));
    }

    [Fact]
    public void DateRanges_WhenSeparated_DoNotOverlap()
    {
        Assert.False(ScheduleFormatter.DoDateRangesOverlap(new(2026, 10, 1), new(2026, 10, 6), new(2026, 10, 7), new(2026, 10, 31)));
    }
}
