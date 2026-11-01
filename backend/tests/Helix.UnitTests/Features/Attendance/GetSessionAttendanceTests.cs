using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.Queries.GetSessionAttendance;
using Helix.Application.Features.Attendance.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Attendance;

public class GetSessionAttendanceTests
{
    [Fact]
    public async Task Get_RepeatedEnrollmentPeriods_ReturnsEachStudentOnce()
    {
        var fixture = new Fixture();
        fixture.Enrollments.Add(new Enrollment
        {
            ClassId = 10, StudentId = 3, Status = EnrollmentStatus.Dropped, EnrolledAt = DateTimeOffset.UnixEpoch
        });
        var result = await fixture.Get();
        Assert.Equal(2, result.TotalCount);
        Assert.Equal(2, result.Items.Select(item => item.StudentId).Distinct().Count());
    }

    [Fact]
    public async Task Get_StudentActor_ReturnsOnlyOwnRecord()
    {
        var fixture = new Fixture(actorId: 3);
        var result = await fixture.Get();
        Assert.Equal(1, result.TotalCount);
        Assert.Equal(3, Assert.Single(result.Items).StudentId);
    }

    [Fact]
    public async Task Get_LegacyTransferWithAttendance_PreservesHistoricalRecord()
    {
        var fixture = new Fixture();
        fixture.Enrollments[0].Status = EnrollmentStatus.Transferred;
        fixture.Records.Add(new AttendanceRecord { SessionId = 1, StudentId = 3, Status = AttendanceStatus.Late });
        var result = await fixture.Get();
        var historical = Assert.Single(result.Items, item => item.StudentId == 3);
        Assert.False(historical.IsRecorded);
        Assert.Null(historical.Status);
        Assert.Equal("NeedsReview", historical.RecordingState);
    }

    [Fact]
    public async Task Get_LateEnrollmentWithoutRecord_ExcludesEarlierSlot()
    {
        var fixture = new Fixture();
        fixture.Enrollments[0].EnrolledAt = new(2026, 10, 7, 2, 0, 1, TimeSpan.Zero);
        var result = await fixture.Get();
        Assert.DoesNotContain(result.Items, item => item.StudentId == 3);
    }

    [Theory]
    [InlineData(0, true)]
    [InlineData(2, false)]
    [InlineData(17, true)]
    public async Task Get_ServerTime_ControlsMidnightLock(int utcHour, bool locked)
    {
        var fixture = new Fixture();
        fixture.Clock.SetupGet(clock => clock.UtcNow).Returns(new DateTime(2026, 10, 7, utcHour, 0, 0, DateTimeKind.Utc));
        var result = await fixture.Get();
        Assert.All(result.Items, item =>
        {
            Assert.Equal(locked, item.IsLocked);
            Assert.Equal(new DateTimeOffset(2026, 10, 7, 17, 0, 0, TimeSpan.Zero), item.EditableUntil);
            Assert.Equal(new DateTimeOffset(2026, 10, 7, 2, 0, 0, TimeSpan.Zero), item.EditableFrom);
        });
    }

    [Fact]
    public async Task Get_WrongSessionMentor_IsForbidden()
    {
        var fixture = new Fixture();
        fixture.Sessions[0].MentorId = 99;
        await Assert.ThrowsAsync<ForbiddenAccessException>(fixture.Get);
    }

    [Theory]
    [InlineData(4)]
    [InlineData(17)]
    [InlineData(23)]
    public async Task Get_AfterSessionOrEditingDeadline_NeverCreatesAbsence(int utcHour)
    {
        var f = new Fixture();
        f.Clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026,10,7,utcHour,0,0,DateTimeKind.Utc));
        var result = await f.Get();
        Assert.All(result.Items, r => { Assert.Null(r.Status); Assert.False(r.IsRecorded); Assert.Equal("NotRecorded",r.RecordingState); });
        Assert.Equal(0,result.Summary.Absent);
        Assert.Equal(2,result.Summary.NotRecorded);
        Assert.Empty(f.Records);
    }

    [Fact]
    public async Task Get_UnverifiedAutomaticAbsence_IsPendingUntilManuallyConfirmed()
    {
        var f = new Fixture();
        f.Records.Add(new() {SessionId=1, StudentId=3, Status=AttendanceStatus.Absent,
            ConfirmationState=AttendanceConfirmationState.NeedsReview, RecordingSource=AttendanceRecordingSource.LegacyUnknown,
            RecordedAt=DateTimeOffset.UtcNow});
        var result=await f.Get();
        Assert.Equal(0,result.Summary.Absent);
        Assert.Equal(1,result.Summary.NeedsReview);
        Assert.Equal(0,result.Summary.Confirmed);
        Assert.Equal("NeedsReview",Assert.Single(result.Items,r=>r.StudentId==3).RecordingState);
    }

    [Fact]
    public async Task Get_VoidedDecision_IsNotAnAbsence()
    {
        var f=new Fixture();
        f.Records.Add(new(){SessionId=1,StudentId=3,Status=AttendanceStatus.Absent,ConfirmationState=AttendanceConfirmationState.Voided});
        var result=await f.Get();
        Assert.Equal(0,result.Summary.Absent); Assert.Equal(2,result.Summary.NotRecorded);
        Assert.Null(Assert.Single(result.Items,r=>r.StudentId==3).Status);
    }

    [Fact]
    public async Task Get_CancelledSession_DoesNotPublishStoredAbsence()
    {
        var f=new Fixture(); f.Sessions[0].Status=SessionStatus.Cancelled;
        f.Records.Add(new(){SessionId=1,StudentId=3,Status=AttendanceStatus.Absent,ConfirmationState=AttendanceConfirmationState.Confirmed,RecordedBy=7,RecordedAt=DateTimeOffset.UnixEpoch});
        var result=await f.Get();
        Assert.False(result.Summary.Applicable); Assert.Equal(0,result.Summary.Expected);
        Assert.All(result.Items,r=>{Assert.Null(r.Status);Assert.False(r.IsRecorded);Assert.True(r.IsLocked);Assert.Equal("NotApplicable",r.RecordingState);});
    }

    private sealed class Fixture
    {
        public Mock<IDateTimeService> Clock { get; } = new();
        public List<Session> Sessions { get; } = [new()
        {
            Id = 1, ClassId = 10, MentorId = 7, SessionDate = new(2026, 10, 7), StartTime = new(9, 0)
        }];
        public List<Enrollment> Enrollments { get; } = [
            new() { ClassId = 10, StudentId = 3, EnrolledAt = DateTimeOffset.UnixEpoch },
            new() { ClassId = 10, StudentId = 4, EnrolledAt = DateTimeOffset.UnixEpoch }];
        public List<AttendanceRecord> Records { get; } = [];
        private readonly Mock<IApplicationDbContext> _context = new();
        private readonly Mock<ICurrentUserService> _actor = new();

        public Fixture(long actorId = 7)
        {
            _context.SetupGet(context => context.Users).Returns(MockDbSetFactory.Create<User>([
                new() { Id = 7, Role = UserRole.Mentor },
                new() { Id = 3, Role = UserRole.Student, FullName = "A" },
                new() { Id = 4, Role = UserRole.Student, FullName = "B" }]).Object);
            _context.SetupGet(context => context.Sessions).Returns(MockDbSetFactory.Create(Sessions).Object);
            _context.SetupGet(context => context.Enrollments).Returns(MockDbSetFactory.Create(Enrollments).Object);
            _context.SetupGet(context => context.AttendanceRecords).Returns(MockDbSetFactory.Create(Records).Object);
            _actor.SetupGet(actor => actor.IsAuthenticated).Returns(true);
            _actor.SetupGet(actor => actor.UserId).Returns(actorId.ToString());
            Clock.SetupGet(clock => clock.UtcNow).Returns(new DateTime(2026, 10, 7, 4, 0, 0, DateTimeKind.Utc));
        }

        public Task<SessionAttendancePageDto> Get() =>
            new GetSessionAttendanceQueryHandler(_context.Object, _actor.Object, Clock.Object).Handle(new(1), CancellationToken.None);
    }
}
