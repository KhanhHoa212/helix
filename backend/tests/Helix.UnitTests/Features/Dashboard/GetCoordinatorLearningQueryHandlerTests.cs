using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorLearning;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorStudentEvidence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Common;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Dashboard;

public class GetCoordinatorLearningQueryHandlerTests
{
    [Fact]
    public async Task Handle_WithLateJoinAndDraftAssignment_ExcludesBothFromMissingDenominator()
    {
        var f = new Fixture();
        f.Enroll(11, new(2026, 9, 1, 0, 0, 0, TimeSpan.Zero));
        f.Enroll(12, new(2026, 9, 16, 10, 0, 1, TimeSpan.Zero));
        f.Enroll(13, new(2026, 9, 16, 10, 0, 0, TimeSpan.Zero)); // exactly deadline: eligible
        f.Assign(1);
        f.Assign(2, AssignmentStatus.Draft);
        var result = await f.Learning();
        Assert.Equal(2, result.Assignments.Missing);
        Assert.Equal(0, result.Assignments.AwaitingGrade);
        Assert.Equal(2, result.Trend.Sum(w => w.Assignments.Missing));
        Assert.Single(result.Classes.Items);
        var students = await f.Students();
        Assert.DoesNotContain(students.Students.Items, s => s.StudentId == 12);
        Assert.Equal(2, students.Students.TotalCount);
    }

    [Fact]
    public async Task Handle_WithRepeatedEnrollmentAndLatestAttempts_CountsOnceAndUsesOnlyCurrentGrade()
    {
        var f = new Fixture();
        f.Enroll(11); f.Enroll(11); f.Enroll(12); f.Enroll(13);
        var assignment = f.Assign(1);
        f.Submit(1, assignment, 11, 1, SubmissionStatus.Returned, currentGrade: true);
        f.Submit(2, assignment, 11, 2, SubmissionStatus.Submitted);
        f.Submit(3, assignment, 12, 1, SubmissionStatus.Graded, currentGrade: false);
        f.Submit(4, assignment, 13, 1, SubmissionStatus.Graded, currentGrade: true);
        var result = await f.Learning();
        Assert.Equal(0, result.Assignments.Missing);
        Assert.Equal(2, result.Assignments.AwaitingGrade);
        Assert.Equal(1, result.Assignments.Unreleased);
        Assert.Equal(0, result.Assignments.Returned);
        Assert.Equal(2, result.AwaitingGrade);
        Assert.Equal(1, result.Unreleased);
    }

    [Fact]
    public async Task Handle_WithWithdrawnAttempt_DoesNotTreatDraftAsSubmitted()
    {
        var f = new Fixture(); f.Enroll(11);
        var a = f.Assign(1);
        f.Submit(1, a, 11, 1, SubmissionStatus.NotSubmitted);
        var result = await f.Learning();
        Assert.Equal(1, result.Assignments.Missing);
        Assert.Equal(0, result.AwaitingGrade);
    }

    [Fact]
    public async Task Handle_WithOldGradingBacklog_IncludesQueueOutsideSelectedPeriodButNotSupersededAttempts()
    {
        var f = new Fixture(); f.Enroll(11); f.Enroll(12);
        var a = f.Assign(1); a.Deadline = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);
        f.Submit(1, a, 11, 1, SubmissionStatus.Submitted);
        f.Submit(2, a, 12, 1, SubmissionStatus.Submitted);
        f.Submit(3, a, 12, 2, SubmissionStatus.NotSubmitted);
        var result = await f.Learning();
        Assert.Equal(0, result.Assignments.Missing);
        Assert.Empty(result.Classes.Items);
        Assert.Equal(1, result.AwaitingGrade);
    }

    [Fact]
    public async Task Handle_WithRecordedAbsentAndUnrecordedPlaceholder_SeparatesUnknownAndExcludesCancelledFutureSessions()
    {
        var f = new Fixture(); f.Enroll(11); f.Enroll(12);
        var session = f.Session(1);
        f.Record(session, 11, AttendanceStatus.Absent, true);
        f.Record(session, 12, AttendanceStatus.Absent, false);
        var cancelled = f.Session(2, SessionStatus.Cancelled);
        f.Record(cancelled, 11, AttendanceStatus.Absent, true);
        f.Session(3).SessionDate = new(2026, 9, 18);
        var result = await f.Learning();
        Assert.Equal(1, result.Attendance.Absent);
        Assert.Equal(1, result.Attendance.Unrecorded);
        Assert.Equal(2, (await f.Students()).Students.TotalCount);
    }

    [Fact]
    public async Task Handle_WithMissingAttendanceRowsAndAfterStartEnrollment_CountsEligibleUnknownOnly()
    {
        var f = new Fixture();
        f.Enroll(11, new(2026, 9, 16, 11, 59, 0, TimeSpan.Zero)); // 18:59 Vietnam
        f.Enroll(12, new(2026, 9, 16, 12, 0, 1, TimeSpan.Zero)); // after 19:00 start
        f.Session(1);
        var result = await f.Learning();
        Assert.Equal(1, result.Attendance.Unrecorded);
        Assert.Equal(0, result.Attendance.Absent);
    }

    [Fact]
    public async Task Handle_WithCompletedClassAndExitedStudent_PreservesInPeriodHistoricalEvidence()
    {
        var f = new Fixture(); f.Class.Status = ClassStatus.Completed;
        var e = f.Enroll(11); e.Status = EnrollmentStatus.Dropped; e.UnenrolledAt = new(2026, 9, 17, 0, 0, 0, TimeSpan.Zero);
        f.Record(f.Session(1), 11, AttendanceStatus.Present, true);
        var result = await f.Learning();
        Assert.Equal(1, result.Attendance.Present);
        Assert.Single(result.Classes.Items);
        var filtered = await f.Learning(new() { ProgramId = 999 });
        Assert.Equal(0, filtered.Attendance.Present);
    }

    [Fact]
    public async Task Handle_WithStudentEvidencePages_UsesDeterministicServerPagingAndNoRiskLabel()
    {
        var f = new Fixture(); f.Enroll(11); f.Enroll(12); f.Assign(1);
        f.Record(f.Session(1), 12, AttendanceStatus.Absent, true);
        var result = await f.Students(new() { PageNumber = 1, PageSize = 1 });
        Assert.Equal(2, result.Students.TotalCount);
        Assert.Equal(12, Assert.Single(result.Students.Items).StudentId);
        f.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WithMentorOfTheClass_ReadsTheClassEvidence()
    {
        var f = new Fixture(UserRole.Mentor); f.Class.MentorId = 7;
        f.Enroll(11); f.Enroll(12); f.Assign(1);
        f.Record(f.Session(1), 12, AttendanceStatus.Absent, true);
        var learning = await f.Learning();
        Assert.Equal(2, learning.Assignments.Missing);
        Assert.Single(learning.Classes.Items);
        var students = await f.Students();
        Assert.Equal(2, students.Students.TotalCount);
        f.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WithMentorOfAnotherClass_SeesNoEvidence()
    {
        var f = new Fixture(UserRole.Mentor); f.Class.MentorId = 99;
        f.Enroll(11); f.Enroll(12); f.Assign(1);
        f.Record(f.Session(1), 12, AttendanceStatus.Absent, true);
        var learning = await f.Learning();
        Assert.Equal(0, learning.Assignments.Missing);
        Assert.Equal(0, learning.Attendance.Absent);
        Assert.Empty(learning.Classes.Items);
        Assert.Equal(0, learning.AwaitingGrade);
        var students = await f.Students();
        Assert.Equal(0, students.Students.TotalCount);
    }

    [Fact]
    public async Task Handle_WithHopeSchoolRepresentative_ReadsOnlyHopeStudentsAndNoStaffQueue()
    {
        var f = new Fixture(UserRole.HopeSchoolRepresentative);
        f.Enroll(11); f.Enroll(12).Student!.Status = UserStatus.Pending;
        var a = f.Assign(1);
        f.Submit(1, a, 11, 1, SubmissionStatus.Submitted);
        f.Submit(2, a, 12, 1, SubmissionStatus.Submitted);
        f.Record(f.Session(1), 12, AttendanceStatus.Absent, true);
        var learning = await f.Learning();
        Assert.Equal(0, learning.Attendance.Absent);
        Assert.Equal(1, learning.Assignments.AwaitingGrade);
        Assert.Equal(1, learning.AwaitingGrade);
        Assert.Empty(learning.MentorQueue);
        Assert.Single(learning.Classes.Items);
        var students = await f.Students();
        Assert.Equal(11, Assert.Single(students.Students.Items).StudentId);
        f.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WithHopeSchoolRepresentativeAndArchivedClass_SeesNoEvidence()
    {
        var f = new Fixture(UserRole.HopeSchoolRepresentative); f.Class.Status = ClassStatus.Archived;
        f.Enroll(11); f.Assign(1);
        f.Record(f.Session(1), 11, AttendanceStatus.Absent, true);
        var learning = await f.Learning();
        Assert.Equal(0, learning.Attendance.Absent);
        Assert.Equal(0, learning.Assignments.Missing);
        Assert.Empty(learning.Classes.Items);
        Assert.Equal(0, (await f.Students()).Students.TotalCount);
    }

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Admin)]
    public async Task Handle_WithOtherRole_RejectsCoordinatorEvidence(UserRole role)
    {
        var f = new Fixture(role);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Learning());
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Students());
    }

    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Db { get; } = new();
        private readonly Mock<ICurrentUserService> _actor = new();
        public Class Class { get; } = new() { Id = 1, Name = "Class", CourseId = 1, Course = new() { Id = 1, Name = "Course", ProgramId = 1, Program = new() { Id = 1, Name = "Program", Status = ProgramStatus.Active } } };
        private readonly List<User> _users;
        private readonly List<Enrollment> _enrollments = [];
        private readonly List<Session> _sessions = [];
        private readonly List<AttendanceRecord> _attendance = [];
        private readonly List<Assignment> _assignments = [];
        private readonly List<Submission> _submissions = [];
        private readonly List<Grade> _grades = [];
        public Fixture(UserRole role = UserRole.Coordinator)
        {
            _users = [new() { Id = 7, Role = role, Status = UserStatus.Active }];
            _actor.SetupGet(c => c.IsAuthenticated).Returns(true); _actor.SetupGet(c => c.UserId).Returns("7");
        }
        public Enrollment Enroll(long id, DateTimeOffset? at = null)
        {
            if (!_users.Any(u => u.Id == id)) _users.Add(new() { Id = id, FullName = $"Student {id}", Role = UserRole.Student });
            var e = new Enrollment { Id = _enrollments.Count + 1, ClassId = 1, Class = Class, StudentId = id, Student = _users.First(u => u.Id == id), EnrolledAt = at ?? new(2026, 8, 1, 0, 0, 0, TimeSpan.Zero) };
            _enrollments.Add(e); Class.Enrollments.Add(e); return e;
        }
        public Assignment Assign(long id, AssignmentStatus status = AssignmentStatus.Published)
        {
            var a = new Assignment { Id = id, ClassId = 1, Class = Class, Status = status, Deadline = new(2026, 9, 16, 10, 0, 0, TimeSpan.Zero) };
            _assignments.Add(a); return a;
        }
        public void Submit(long id, Assignment a, long student, short attempt, SubmissionStatus status, bool? currentGrade = null)
        {
            var s = new Submission { Id = id, AssignmentId = a.Id, Assignment = a, StudentId = student, AttemptNumber = attempt, Status = status, SubmittedAt = new(2026, 9, 16, 9, 0, 0, TimeSpan.Zero) };
            _submissions.Add(s);
            if (currentGrade.HasValue) { var g = new Grade { Id = id, SubmissionId = id, IsCurrent = currentGrade.Value }; _grades.Add(g); s.Grades.Add(g); }
        }
        public Session Session(long id, SessionStatus status = SessionStatus.Done)
        {
            var s = new Session { Id = id, ClassId = 1, Class = Class, SessionDate = new(2026, 9, 16), StartTime = new(19, 0), EndTime = new(20, 0), Status = status };
            _sessions.Add(s); return s;
        }
        public void Record(Session s, long student, AttendanceStatus status, bool recorded) => _attendance.Add(new() { Id = _attendance.Count + 1, SessionId = s.Id, Session = s, StudentId = student, Status = status, RecordedAt = recorded ? new(2026, 9, 16, 12, 0, 0, TimeSpan.Zero) : null, RecordedBy = recorded ? 8 : null });
        private void Bind()
        {
            Db.SetupGet(c => c.Users).Returns(_users.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Classes).Returns(new List<Class> { Class }.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Enrollments).Returns(_enrollments.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Sessions).Returns(_sessions.BuildMockDbSet().Object);
            Db.SetupGet(c => c.AttendanceRecords).Returns(_attendance.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Assignments).Returns(_assignments.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Submissions).Returns(_submissions.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Grades).Returns(_grades.BuildMockDbSet().Object);
        }
        public Task<Helix.Application.Features.Dashboard.DTOs.CoordinatorLearningDto> Learning(GetCoordinatorLearningQuery? query = null)
        { Bind(); return new GetCoordinatorLearningQueryHandler(Db.Object, _actor.Object, new FrozenClock()).Handle(query ?? new(), default); }
        public Task<Helix.Application.Features.Dashboard.DTOs.CoordinatorStudentEvidenceDto> Students(GetCoordinatorStudentEvidenceQuery? query = null)
        { Bind(); return new GetCoordinatorStudentEvidenceQueryHandler(Db.Object, _actor.Object, new FrozenClock()).Handle(query ?? new(), default); }
    }
}
