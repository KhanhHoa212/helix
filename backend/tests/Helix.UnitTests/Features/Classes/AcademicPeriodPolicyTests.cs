using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.Classes;

public class AcademicPeriodPolicyTests
{
    [Theory]
    [InlineData(0, AcademicTimeProgress.BeforeStart)]
    [InlineData(1, AcademicTimeProgress.WithinPeriod)]
    [InlineData(2, AcademicTimeProgress.WithinPeriod)]
    [InlineData(3, AcademicTimeProgress.PeriodEnded)]
    public void Progress_WithInclusiveLocalDates_ReturnsCalendarProgress(int offset, AcademicTimeProgress expected)
    {
        var start = new DateOnly(2026, 10, 20);
        var utc = new DateTime(2026, 10, 19, 17, 0, 0, DateTimeKind.Utc).AddDays(offset - 1);
        Assert.Equal(expected, AcademicPeriodPolicy.Progress(start, start.AddDays(1), utc));
    }

    [Fact]
    public void Progress_WhenDatesMissing_DoesNotInventPeriod()
    {
        Assert.Equal(AcademicTimeProgress.NotScheduled,
            AcademicPeriodPolicy.Progress(null, null, DateTime.UtcNow));
    }

    [Fact]
    public void RequireClassPeriod_WithProgramBoundaryDates_AcceptsBothEdges()
    {
        var item = Item();
        AcademicPeriodPolicy.RequireClassPeriod(item, item.Course.Program.StartDate, item.Course.Program.EndDate);
    }

    [Theory]
    [InlineData(19, 30)]
    [InlineData(20, 31)]
    public void RequireClassPeriod_WhenOutsideProgram_Rejects(int startDay, int endDay)
    {
        Assert.Throws<ConflictException>(() => AcademicPeriodPolicy.RequireClassPeriod(Item(),
            new DateOnly(2026, 10, startDay), new DateOnly(2026, 10, endDay)));
    }

    [Fact]
    public void Progress_WhenClassPeriodStartsBeforeEveningSession_DoesNotLockDelivery()
    {
        var item = Item();
        item.StartDate = new(2026, 10, 20);
        item.EndDate = new(2026, 10, 30);
        item.Sessions.Add(new Session { SessionDate = item.StartDate.Value, StartTime = new(19, 0), EndTime = new(20, 0) });
        var now = new DateTime(2026, 10, 20, 1, 0, 0, DateTimeKind.Utc);

        Assert.Equal(AcademicTimeProgress.WithinPeriod, AcademicPeriodPolicy.Progress(item.StartDate, item.EndDate, now));
        Assert.False(AcademicDeliveryPolicy.HasDeliveryStarted(item, now));
        Assert.Equal(ClassStatus.Upcoming, item.Status);
        Assert.Equal(ProgramStatus.Draft, item.Course.Program.Status);
    }

    private static Class Item() => new()
    {
        Course = new Course { Program = new Helix.Domain.Entities.Program
        { StartDate = new(2026, 10, 20), EndDate = new(2026, 10, 30) } }
    };
}
