using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;

namespace Helix.UnitTests.Features.Classes;

public class ScheduleOverlapCheckerTests
{
    [Fact]
    public void FormatSchedulePattern_WhenAllSlotsHaveSameTime_ReturnsCombinedDaysString()
    {
        // Arrange
        var slots = new List<ClassScheduleSlot>
        {
            new(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 30)),
            new(DayOfWeek.Wednesday, new TimeOnly(18, 0), new TimeOnly(19, 30)),
            new(DayOfWeek.Friday, new TimeOnly(18, 0), new TimeOnly(19, 30))
        };

        // Act
        var result = ScheduleFormatter.FormatSchedulePattern(slots);

        // Assert
        Assert.Equal("T2, T4, T6 (18:00 - 19:30)", result);
    }

    [Fact]
    public void FormatSchedulePattern_WhenSlotsHaveDifferentTimes_ReturnsPerSlotString()
    {
        // Arrange
        var slots = new List<ClassScheduleSlot>
        {
            new(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 30)),
            new(DayOfWeek.Wednesday, new TimeOnly(19, 30), new TimeOnly(21, 0)),
            new(DayOfWeek.Saturday, new TimeOnly(8, 30), new TimeOnly(10, 0))
        };

        // Act
        var result = ScheduleFormatter.FormatSchedulePattern(slots);

        // Assert
        Assert.Equal("T2 (18:00 - 19:30), T4 (19:30 - 21:00), T7 (08:30 - 10:00)", result);
    }

    [Fact]
    public void DoSlotsConflict_WhenSameDayAndOverlapping_ReturnsTrue()
    {
        // Arrange: Monday 18:00-19:30 vs Monday 19:00-20:30
        var s1 = new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 30));
        var s2 = new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(20, 30));

        // Act
        var conflict = ScheduleFormatter.DoSlotsConflict(s1, s2);

        // Assert
        Assert.True(conflict);
    }

    [Fact]
    public void DoSlotsConflict_WhenAdjacentTimes_ReturnsFalse()
    {
        // Arrange: Monday 18:00-19:30 vs Monday 19:30-21:00 (adjacent, not overlapping)
        var s1 = new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 30));
        var s2 = new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(19, 30), new TimeOnly(21, 0));

        // Act
        var conflict = ScheduleFormatter.DoSlotsConflict(s1, s2);

        // Assert
        Assert.False(conflict);
    }

    [Fact]
    public void DoSlotsConflict_WhenDifferentDays_ReturnsFalse()
    {
        // Arrange: Monday 18:00-19:30 vs Wednesday 18:00-19:30
        var s1 = new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 30));
        var s2 = new ClassScheduleSlot(DayOfWeek.Wednesday, new TimeOnly(18, 0), new TimeOnly(19, 30));

        // Act
        var conflict = ScheduleFormatter.DoSlotsConflict(s1, s2);

        // Assert
        Assert.False(conflict);
    }

    [Fact]
    public void ValidateSlots_WhenStartTimeEqualsOrAfterEndTime_ThrowsArgumentException()
    {
        // Arrange
        var slots = new List<ClassScheduleSlot>
        {
            new(DayOfWeek.Monday, new TimeOnly(20, 0), new TimeOnly(19, 0))
        };

        // Act & Assert
        Assert.Throws<ArgumentException>(() => ScheduleFormatter.ValidateSlots(slots));
    }

    [Fact]
    public void ValidateSlots_WhenSelfConflictingSlotsOnSameDay_ThrowsArgumentException()
    {
        // Arrange
        var slots = new List<ClassScheduleSlot>
        {
            new(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 30)),
            new(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(20, 0))
        };

        // Act & Assert
        Assert.Throws<ArgumentException>(() => ScheduleFormatter.ValidateSlots(slots));
    }

    [Fact]
    public void DoDateRangesOverlap_WhenOverlapping_ReturnsTrue()
    {
        // Range 1: 01/09/2026 -> 30/10/2026
        // Range 2: 15/10/2026 -> 15/12/2026
        var r = ScheduleFormatter.DoDateRangesOverlap(
            new DateOnly(2026, 9, 1), new DateOnly(2026, 10, 30),
            new DateOnly(2026, 10, 15), new DateOnly(2026, 12, 15));

        Assert.True(r);
    }

    [Fact]
    public void DoDateRangesOverlap_WhenDisjoint_ReturnsFalse()
    {
        // Range 1: 01/09/2026 -> 30/09/2026
        // Range 2: 01/10/2026 -> 31/10/2026
        var r = ScheduleFormatter.DoDateRangesOverlap(
            new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 30),
            new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31));

        Assert.False(r);
    }
}
