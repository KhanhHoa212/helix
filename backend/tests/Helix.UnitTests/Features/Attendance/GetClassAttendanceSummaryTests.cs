using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.DTOs;
using Helix.Application.Features.Attendance.Queries.GetClassAttendanceSummary;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Attendance;

public class GetClassAttendanceSummaryTests
{
    [Fact]
    public async Task Get_PresentAbsentUnrecordedAndLegacy_AreSeparateCounts()
    {
        var fixture = new Fixture();
        fixture.Records.AddRange([
            new() { SessionId = 1, StudentId = 3, ConfirmationState = AttendanceConfirmationState.Confirmed, RecordedBy = 7, RecordedAt = DateTimeOffset.UnixEpoch, Status = AttendanceStatus.Present },
            new() { SessionId = 2, StudentId = 3, ConfirmationState = AttendanceConfirmationState.Confirmed, RecordedBy = 7, RecordedAt = DateTimeOffset.UnixEpoch, Status = AttendanceStatus.Absent },
            new() { SessionId = 3, StudentId = 3, ConfirmationState = AttendanceConfirmationState.Confirmed, RecordedBy = 7, RecordedAt = DateTimeOffset.UnixEpoch, Status = AttendanceStatus.Late }]);
        var row = Assert.Single((await fixture.Get()).Students.Items);
        Assert.Equal(1, row.PresentCount);
        Assert.Equal(1, row.AbsentCount);
        Assert.Equal(1, row.LegacyCount);
        Assert.Equal(1, row.UnrecordedCount);
        Assert.Equal(4, row.EligibleCount);
    }

    [Fact]
    public async Task Get_FutureCancelledAndOtherClasses_DoNotCountAsAbsences()
    {
        var fixture = new Fixture();
        fixture.Sessions[0].SessionDate = new(2026, 10, 14);
        fixture.Sessions[1].Status = SessionStatus.Cancelled;
        fixture.Sessions[2].ClassId = 20;
        fixture.Records.AddRange([new() { SessionId = 1, StudentId = 3, ConfirmationState = AttendanceConfirmationState.Confirmed, RecordedBy = 7, RecordedAt = DateTimeOffset.UnixEpoch, Status = AttendanceStatus.Absent },
            new() { SessionId = 2, StudentId = 3, ConfirmationState = AttendanceConfirmationState.Confirmed, RecordedBy = 7, RecordedAt = DateTimeOffset.UnixEpoch, Status = AttendanceStatus.Absent },
            new() { SessionId = 3, StudentId = 3, ConfirmationState = AttendanceConfirmationState.Confirmed, RecordedBy = 7, RecordedAt = DateTimeOffset.UnixEpoch, Status = AttendanceStatus.Absent }]);
        var row = Assert.Single((await fixture.Get()).Students.Items);
        Assert.Equal(0, row.AbsentCount);
        Assert.Equal(1, row.EligibleCount);
        Assert.Equal(1, row.UnrecordedCount);
    }

    [Fact]
    public async Task Get_NotYetStartedToday_IsExcludedUsingVietnamTime()
    {
        var fixture = new Fixture();
        fixture.Sessions.ForEach(session => { session.SessionDate = new(2026, 10, 13); session.StartTime = new(18, 0); session.EndTime = new(19,0); });
        var row = Assert.Single((await fixture.Get()).Students.Items);
        Assert.Equal(0, row.EligibleCount); // Clock is 10:00 UTC = 17:00 Vietnam.
        Assert.Equal("NoConfirmedData", row.Warning);
    }

    [Fact]
    public async Task Get_SessionEndBoundary_IsIncluded()
    {
        var fixture = new Fixture();
        fixture.Sessions.ForEach(session => { session.SessionDate = new(2026, 10, 13); session.StartTime = new(16, 0); session.EndTime = new(17,0); });
        Assert.Equal(4, Assert.Single((await fixture.Get()).Students.Items).EligibleCount);
    }

    [Fact]
    public async Task Get_RepeatedEnrollments_DoNotDuplicateStudentsOrSessions()
    {
        var fixture = new Fixture();
        fixture.Enrollments.Add(new() { StudentId = 3, ClassId = 10, EnrolledAt = DateTimeOffset.UnixEpoch });
        var result = await fixture.Get();
        Assert.Equal(1, result.Students.TotalCount);
        Assert.Equal(4, Assert.Single(result.Students.Items).EligibleCount);
    }

    [Fact]
    public async Task Get_LateEnrollment_DoesNotInventEarlierAbsences()
    {
        var fixture = new Fixture();
        fixture.Enrollments[0].EnrolledAt = new(2026, 10, 13, 0, 0, 0, TimeSpan.Zero);
        Assert.Equal(0, Assert.Single((await fixture.Get()).Students.Items).EligibleCount);
    }

    [Fact]
    public async Task Get_TransferredBeforeSession_ExcludesNewSlotsButKeepsRecordedHistory()
    {
        var fixture = new Fixture();
        fixture.Enrollments[0].Status = EnrollmentStatus.Transferred;
        fixture.Enrollments[0].UnenrolledAt = DateTimeOffset.UnixEpoch;
        fixture.Records.Add(new() { SessionId = 1, StudentId = 3, ConfirmationState = AttendanceConfirmationState.Confirmed, RecordedBy = 7, RecordedAt = DateTimeOffset.UnixEpoch, Status = AttendanceStatus.Present });
        var row = Assert.Single((await fixture.Get()).Students.Items);
        Assert.Equal(1, row.EligibleCount);
        Assert.Equal(1, row.PresentCount);
        Assert.Equal(0, row.UnrecordedCount);
    }

    [Fact]
    public async Task Get_DroppedStudent_StillHasAttendanceObligation()
    {
        var fixture = new Fixture();
        fixture.Enrollments[0].Status = EnrollmentStatus.Dropped;
        fixture.Enrollments[0].UnenrolledAt = DateTimeOffset.UnixEpoch;
        Assert.Equal(4, Assert.Single((await fixture.Get()).Students.Items).EligibleCount);
    }

    [Theory]
    [InlineData(null, 1, "NotConfigured")]
    [InlineData(0, 0, "NoConfirmedData")]
    [InlineData(0, 1, "Exceeded")]
    [InlineData(2, 1, "WithinLimit")]
    [InlineData(2, 2, "AtLimit")]
    [InlineData(2, 3, "Exceeded")]
    public async Task Get_Warning_UsesAllowedAbsenceCount(int? limit, int absences, string warning)
    {
        var fixture = new Fixture();
        fixture.Policies.Add(new() { CourseId = 1, MaxAbsences = limit });
        for (var index = 1; index <= absences; index++)
            fixture.Records.Add(new() { SessionId = index, StudentId = 3, ConfirmationState = AttendanceConfirmationState.Confirmed, RecordedBy = 7, RecordedAt = DateTimeOffset.UnixEpoch, Status = AttendanceStatus.Absent });
        Assert.Equal(warning, Assert.Single((await fixture.Get()).Students.Items).Warning);
    }

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.HopeSchoolRepresentative)]
    public async Task Get_UnauthorizedRole_CannotReadClassSummary(UserRole role)
    {
        var fixture = new Fixture();
        fixture.Actor.Role = role;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => fixture.Get());
    }

    [Fact]
    public async Task Get_UnassignedMentor_CannotReadAnotherClass()
    {
        var fixture = new Fixture();
        fixture.Classes[0].MentorId = 88;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => fixture.Get());
    }

    [Fact]
    public async Task Get_PagedRoster_IsDeterministicAndBounded()
    {
        var fixture = new Fixture();
        fixture.Users.Add(new() { Id = 4, FullName = "A", Role = UserRole.Student });
        fixture.Enrollments.Add(new() { ClassId = 10, StudentId = 4, EnrolledAt = DateTimeOffset.UnixEpoch });
        var result = await fixture.Get(page: 2, size: 1);
        Assert.Equal(2, result.Students.TotalCount);
        Assert.Equal(3, Assert.Single(result.Students.Items).StudentId);
    }

    [Theory]
    [InlineData(0, 20)]
    [InlineData(1, 0)]
    [InlineData(1, 101)]
    public async Task Validate_InvalidPagination_IsRejected(int page, int size) =>
        Assert.False((await new GetClassAttendanceSummaryQueryValidator().ValidateAsync(new GetClassAttendanceSummaryQuery(10, page, size))).IsValid);

    [Fact]
    public async Task Get_UnverifiedAbsence_NeverTriggersCourseLimitWarning()
    {
        var f=new Fixture();
        f.Policies.Add(new(){CourseId=1,MaxAbsences=0});
        f.Records.Add(new(){SessionId=1,StudentId=3,Status=AttendanceStatus.Absent,
            ConfirmationState=AttendanceConfirmationState.NeedsReview,RecordedAt=DateTimeOffset.UtcNow});
        var row=Assert.Single((await f.Get()).Students.Items);
        Assert.Equal(0,row.AbsentCount); Assert.Equal(4,row.UnrecordedCount); Assert.Equal(1,row.NeedsReviewCount);
        Assert.Equal("NoConfirmedData",row.Warning);
    }

    private sealed class Fixture
    {
        public User Actor { get; } = new() { Id = 7, Role = UserRole.Mentor };
        public List<User> Users { get; }
        public List<Class> Classes { get; } = [new() { Id = 10, CourseId = 1, MentorId = 7, Name = "Class A" }];
        public List<Enrollment> Enrollments { get; } = [new() { ClassId = 10, StudentId = 3, EnrolledAt = DateTimeOffset.UnixEpoch }];
        public List<Session> Sessions { get; } = Enumerable.Range(1, 4).Select(id => new Session
        { Id = id, ClassId = 10, SessionDate = new(2026, 10, 7), StartTime = new(9, 0) }).ToList();
        public List<AttendanceRecord> Records { get; } = [];
        public List<CourseAttendancePolicy> Policies { get; } = [];
        private readonly Mock<IApplicationDbContext> _context = new();
        private readonly Mock<ICurrentUserService> _user = new();
        private readonly Mock<IDateTimeService> _clock = new();

        public Fixture()
        {
            Users = [Actor, new() { Id = 3, FullName = "B", Role = UserRole.Student }];
            _context.SetupGet(context => context.Users).Returns(MockDbSetFactory.Create(Users).Object);
            _context.SetupGet(context => context.Classes).Returns(MockDbSetFactory.Create(Classes).Object);
            _context.SetupGet(context => context.Courses).Returns(MockDbSetFactory.Create<Course>([new() { Id = 1, Name = "English" }]).Object);
            _context.SetupGet(context => context.CourseAttendancePolicies).Returns(MockDbSetFactory.Create(Policies).Object);
            _context.SetupGet(context => context.Enrollments).Returns(MockDbSetFactory.Create(Enrollments).Object);
            _context.SetupGet(context => context.Sessions).Returns(MockDbSetFactory.Create(Sessions).Object);
            _context.SetupGet(context => context.AttendanceRecords).Returns(MockDbSetFactory.Create(Records).Object);
            _user.SetupGet(user => user.IsAuthenticated).Returns(true);
            _user.SetupGet(user => user.UserId).Returns("7");
            _clock.SetupGet(clock => clock.UtcNow).Returns(new DateTime(2026, 10, 13, 10, 0, 0, DateTimeKind.Utc));
        }

        public Task<ClassAttendanceSummaryDto> Get(int page = 1, int size = 20) =>
            new GetClassAttendanceSummaryQueryHandler(_context.Object, _user.Object, _clock.Object)
                .Handle(new(10, page, size), CancellationToken.None);
    }
}
