using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.AcademicCore;

[Trait("Report", "UT-ACAD-08")]
public class MentorScheduleConflictsCoreTests
{
    [Fact]
    public void FindReason_WhenActiveRecurringReservationsOverlap_ReturnsConflict()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        Assert.Contains("overlapping recurring schedule", MentorScheduleConflictChecker.FindReason(target, [f.AddOtherClass()], []));
    }

    [Fact]
    public void FindReason_WhenOtherProgramIsDraft_DoesNotReserveRecurringSlots()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        Assert.Null(MentorScheduleConflictChecker.FindReason(target, [f.AddOtherClass(ProgramStatus.Draft)], []));
    }

    [Fact]
    public void FindReason_WhenActualSessionOverlaps_ReturnsConflict()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        var other = new Session { SessionDate = new(2026, 10, 6), StartTime = new(19, 30), EndTime = new(20, 30) };
        Assert.Contains("overlapping session", MentorScheduleConflictChecker.FindReason(target, [], [other]));
    }

    [Fact]
    public void FindReason_WhenActualSessionStartsAtSlotEnd_AllowsBoundary()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        var other = new Session { SessionDate = new(2026, 10, 6), StartTime = new(20, 0), EndTime = new(21, 0) };
        Assert.Null(MentorScheduleConflictChecker.FindReason(target, [], [other]));
    }

    [Fact]
    public void FindReason_WhenClassPeriodsAreDisjoint_DoesNotConflict()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        var other = f.AddOtherClass();
        other.StartDate = new(2027, 1, 1);
        other.EndDate = new(2027, 3, 31);
        Assert.Null(MentorScheduleConflictChecker.FindReason(target, [other], []));
    }

    [Fact]
    public async Task Ensure_WhenOtherSessionCancelled_IgnoresCancelledReservation()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        var other = f.AddOtherClass();
        other.Status = ClassStatus.Completed;
        f.AddSession(other, new(2026, 10, 6), SessionStatus.Cancelled, 9);
        await MentorScheduleConflictChecker.EnsureAsync(f.Db.Object, target, 9, default);
        f.NotSaved();
    }

    [Fact]
    public void HasDeliveryStarted_AtFirstSessionStart_ReturnsTrue()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        f.AddSession(target, new(2026, 10, 6));
        Assert.True(AcademicDeliveryPolicy.HasDeliveryStarted(target, f.Clock.UtcNow));
    }
}
