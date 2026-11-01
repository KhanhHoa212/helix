using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Enrollments.Queries.GetClassEnrollments;
using Helix.Application.Features.Dashboard;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Enrollments;

public class GetClassEnrollmentsQueryHandlerTests
{
    private static readonly DateTimeOffset Now = new(2026, 9, 30, 9, 0, 0, TimeSpan.Zero);

    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<ICurrentUserService> _currentUser = new();
    private readonly Mock<IDateTimeService> _clock = new();

    private readonly List<User> _users = [];
    private readonly List<Class> _classes = [];
    private readonly List<Enrollment> _enrollments = [];
    private readonly List<Session> _sessions = [];
    private readonly List<Assignment> _assignments = [];
    private readonly List<Submission> _submissions = [];
    private readonly List<Grade> _grades = [];
    private readonly List<AttendanceRecord> _attendance = [];

    private readonly User _coordinator;
    private readonly Class _class;

    public GetClassEnrollmentsQueryHandlerTests()
    {
        _coordinator = new User
        {
            Id = 10,
            FullName = "Test Coordinator",
            Email = "coordinator@example.com",
            Role = UserRole.Coordinator,
            Status = UserStatus.Active
        };
        _users.Add(_coordinator);

        _class = new Class
        {
            Id = 100,
            Name = "Class 100",
            Capacity = 30,
            Status = ClassStatus.Upcoming,
            MentorId = 20
        };
        _classes.Add(_class);

        _currentUser.Setup(s => s.UserId).Returns(_coordinator.Id.ToString());
        _currentUser.Setup(s => s.Email).Returns(_coordinator.Email);
        _currentUser.Setup(s => s.IsAuthenticated).Returns(true);
        _clock.SetupGet(s => s.UtcNow).Returns(Now.UtcDateTime);

        var userSet = MockDbSetFactory.Create(_users);
        var classSet = MockDbSetFactory.Create(_classes);
        var enrollmentSet = MockDbSetFactory.Create(_enrollments);
        var attendanceSet = MockDbSetFactory.Create(new List<AttendanceRecord>());
        var assignmentSet = MockDbSetFactory.Create(new List<Assignment>());
        var submissionSet = MockDbSetFactory.Create(new List<Submission>());
        var gradeSet = MockDbSetFactory.Create(new List<Grade>());

        _context.Setup(c => c.Users).Returns(userSet.Object);
        _context.Setup(c => c.Classes).Returns(classSet.Object);
        _context.Setup(c => c.Enrollments).Returns(enrollmentSet.Object);
        _context.Setup(c => c.AttendanceRecords).Returns(attendanceSet.Object);
        _context.Setup(c => c.Assignments).Returns(assignmentSet.Object);
        _context.Setup(c => c.Submissions).Returns(submissionSet.Object);
        _context.Setup(c => c.Grades).Returns(gradeSet.Object);
        _context.Setup(c => c.Sessions).Returns(MockDbSetFactory.Create(_sessions).Object);
        _context.Setup(c => c.Assignments).Returns(MockDbSetFactory.Create(_assignments).Object);
        _context.Setup(c => c.Submissions).Returns(MockDbSetFactory.Create(_submissions).Object);
        _context.Setup(c => c.Grades).Returns(MockDbSetFactory.Create(_grades).Object);
        _context.Setup(c => c.AttendanceRecords).Returns(MockDbSetFactory.Create(_attendance).Object);
    }

    private GetClassEnrollmentsQueryHandler CreateHandler() =>
        new(_context.Object, _currentUser.Object, _clock.Object);

    [Fact]
    public async Task Handle_ValidClass_ReturnsPagedEnrollments()
    {
        var student = new User
        {
            Id = 201,
            FullName = "Alice Wonder",
            Email = "alice@example.com",
            Phone = "0901234567",
            Role = UserRole.Student,
            Status = UserStatus.Active
        };
        _users.Add(student);

        var enrollment = new Enrollment
        {
            Id = 1,
            ClassId = _class.Id,
            Class = _class,
            StudentId = student.Id,
            Student = student,
            Status = EnrollmentStatus.Active,
            EnrolledAt = Now.AddDays(-2)
        };
        _enrollments.Add(enrollment);

        var result = await CreateHandler().Handle(new GetClassEnrollmentsQuery(_class.Id), CancellationToken.None);

        Assert.Equal(1, result.TotalCount);
        var item = Assert.Single(result.Items);
        Assert.Equal(student.FullName, item.StudentName);
        Assert.Equal(student.Email, item.StudentEmail);
        Assert.Equal(EnrollmentStatus.Active, item.Status);
    }

    [Fact]
    public async Task Handle_ClassNotFound_ThrowsNotFoundException()
    {
        await Assert.ThrowsAsync<NotFoundException>(() =>
            CreateHandler().Handle(new GetClassEnrollmentsQuery(9999), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_MentorNotAssigned_ThrowsForbiddenAccessException()
    {
        var otherMentor = new User
        {
            Id = 55,
            Email = "othermentor@example.com",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };
        _users.Add(otherMentor);
        _currentUser.Setup(s => s.UserId).Returns(otherMentor.Id.ToString());
        _currentUser.Setup(s => s.Email).Returns(otherMentor.Email);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            CreateHandler().Handle(new GetClassEnrollmentsQuery(_class.Id), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WithStudentEvidence_PopulatesAttendanceAndAssignmentsAndGrades()
    {
        var student = new User
        {
            Id = 301,
            FullName = "Bob Scholar",
            Email = "bob@example.com",
            Role = UserRole.Student,
            Status = UserStatus.Active
        };
        _users.Add(student);

        var enrollment = new Enrollment
        {
            Id = 2,
            ClassId = _class.Id,
            Class = _class,
            StudentId = student.Id,
            Student = student,
            Status = EnrollmentStatus.Active,
            EnrolledAt = Now
        };
        _enrollments.Add(enrollment);

        var session = new Session
        {
            Id = 1,
            ClassId = _class.Id,
            Title = "Session 1",
            SessionDate = new DateOnly(2026, 9, 30),
            StartTime = new TimeOnly(8, 0),
            EndTime = new TimeOnly(9, 0)
        };
        _sessions.Add(session);
        var attendanceRecords = new List<AttendanceRecord>
        {
            new() { Id = 1, SessionId = session.Id, Session = session, StudentId = student.Id, ConfirmationState = AttendanceConfirmationState.Confirmed, Status = AttendanceStatus.Present,
                RecordedAt = Now, RecordedBy = 20 }
        };
        _context.Setup(c => c.AttendanceRecords).Returns(MockDbSetFactory.Create(attendanceRecords).Object);

        enrollment.EnrolledAt = Now.AddDays(-2);
        var assignment = new Assignment
        {
            Id = 10,
            ClassId = _class.Id,
            Title = "Homework 1",
            Status = AssignmentStatus.Published,
            Deadline = Now.AddHours(-1),
            MaxScore = 10
        };
        var assignments = new List<Assignment> { assignment };
        _context.Setup(c => c.Assignments).Returns(MockDbSetFactory.Create(assignments).Object);

        var submission = new Submission
        {
            Id = 100,
            AssignmentId = assignment.Id,
            Assignment = assignment,
            StudentId = student.Id,
            Status = SubmissionStatus.Returned,
            SubmittedAt = Now.AddHours(-2)
        };
        var submissions = new List<Submission> { submission };
        _context.Setup(c => c.Submissions).Returns(MockDbSetFactory.Create(submissions).Object);

        var grade = new Grade { Id = 1000, SubmissionId = submission.Id, Submission = submission, Score = 9.5m, IsCurrent = true };
        var grades = new List<Grade> { grade };
        _context.Setup(c => c.Grades).Returns(MockDbSetFactory.Create(grades).Object);

        var result = await CreateHandler().Handle(new GetClassEnrollmentsQuery(_class.Id), CancellationToken.None);

        var item = Assert.Single(result.Items);
        Assert.Equal(1, item.AttendedSessionsCount);
        Assert.Equal(1, item.TotalRecordedSessionsCount);
        Assert.Equal(1, item.SubmittedAssignmentsCount);
        Assert.Equal(1, item.TotalClassAssignmentsCount);
        Assert.Equal(95m, item.AverageScore);
        Assert.Equal(1, item.ReturnedAssignmentsCount);
    }

    [Fact]
    public async Task Handle_EnrollmentAtDeadline_UsesIndividualEligibilityAndSeparatesNotDueWork()
    {
        AddStudent(401, Now.AddHours(-2));
        AddStudent(402, Now.AddHours(-4));
        AddAssignment(1, Now.AddHours(-3));
        AddAssignment(2, Now.AddHours(-2)); // Inclusive join boundary.
        AddAssignment(3, Now.AddHours(1));
        AddAssignment(4, Now.AddHours(-1), AssignmentStatus.Draft);

        var result = await CreateHandler().Handle(new(_class.Id), default);

        var lateJoiner = result.Items.Single(x => x.StudentId == 401);
        Assert.Equal(2, lateJoiner.TotalClassAssignmentsCount);
        Assert.Equal(1, lateJoiner.MissingAssignmentsCount);
        Assert.Equal(1, lateJoiner.UpcomingAssignmentsCount);
        Assert.Equal(3, result.Items.Single(x => x.StudentId == 402).TotalClassAssignmentsCount);
    }

    [Fact]
    public async Task Handle_TransferredStudent_ExcludesDeadlinesAtOrAfterLeaving()
    {
        var enrollment = AddStudent(401, Now.AddDays(-1));
        enrollment.Status = EnrollmentStatus.Transferred;
        enrollment.UnenrolledAt = Now.AddHours(-2);
        AddAssignment(1, Now.AddHours(-3));
        AddAssignment(2, enrollment.UnenrolledAt.Value);
        AddAssignment(3, Now.AddHours(1));

        var row = Assert.Single((await CreateHandler().Handle(new(_class.Id), default)).Items);

        Assert.Equal(1, row.TotalClassAssignmentsCount);
        Assert.Equal(1, row.MissingAssignmentsCount);
        Assert.Equal(0, row.UpcomingAssignmentsCount);
    }

    [Fact]
    public async Task Handle_Grades_OnlyLatestValidReturnedResultsContributeOnACommonScale()
    {
        AddStudent(401, Now.AddDays(-1));
        var first = AddAssignment(1, Now.AddHours(-1)); first.MaxScore = 10;
        var second = AddAssignment(2, Now.AddHours(-1)); second.MaxScore = 100;
        var unreleased = AddAssignment(3, Now.AddHours(-1));
        AddResult(first, 401, 1, SubmissionStatus.Returned, 8m);
        AddResult(second, 401, 2, SubmissionStatus.Returned, 90m);
        AddResult(unreleased, 401, 3, SubmissionStatus.Graded, 0m);
        _grades.Add(new Grade { SubmissionId = 1, Score = 0m, IsCurrent = false });
        _submissions.Add(new Submission
        {
            Id = 4,
            AssignmentId = 1,
            StudentId = 401,
            AttemptNumber = 0,
            Status = SubmissionStatus.Submitted,
            SubmittedAt = Now.AddHours(-3)
        });
        _submissions.Add(new Submission
        {
            Id = 5,
            AssignmentId = 2,
            StudentId = 401,
            AttemptNumber = 2,
            Status = SubmissionStatus.NotSubmitted
        });

        var row = Assert.Single((await CreateHandler().Handle(new(_class.Id), default)).Items);

        Assert.Equal(3, row.SubmittedAssignmentsCount);
        Assert.Equal(2, row.ReturnedAssignmentsCount);
        Assert.Equal(85m, row.AverageScore);
    }

    [Fact]
    public async Task Handle_UnreleasedGradeOnly_DoesNotExposeAnAverage()
    {
        AddStudent(401, Now.AddDays(-1));
        AddResult(AddAssignment(1, Now.AddHours(-1)), 401, 1, SubmissionStatus.Graded, 99m);

        var row = Assert.Single((await CreateHandler().Handle(new(_class.Id), default)).Items);

        Assert.Null(row.AverageScore);
        Assert.Equal(0, row.ReturnedAssignmentsCount);
    }

    [Fact]
    public async Task Handle_Attendance_CountsSavedDecisionsAndKeepsMissingRowsSeparate()
    {
        AddStudent(401, Now.AddDays(-1));
        Session AddSession(long id, DateOnly date, SessionStatus status = SessionStatus.Upcoming)
        {
            var session = new Session
            {
                Id = id,
                ClassId = _class.Id,
                SessionDate = date,
                StartTime = new TimeOnly(8, 0),
                EndTime = new TimeOnly(9, 0),
                Status = status
            };
            _sessions.Add(session);
            return session;
        }
        var today = new DateOnly(2026, 9, 30);
        AddSession(1, today);
        AddSession(2, today);
        AddSession(3, today);
        AddSession(4, today.AddDays(1));
        AddSession(5, today, SessionStatus.Cancelled);
        AddSession(6, today.AddDays(-3));
        AddSession(7, today.AddDays(-3));
        foreach (var id in new long[] { 1, 4, 5, 7 })
            _attendance.Add(new AttendanceRecord
            {
                SessionId = id,
                StudentId = 401,
                ConfirmationState = AttendanceConfirmationState.Confirmed, Status = AttendanceStatus.Present,
                RecordedAt = Now,
                RecordedBy = 20
            });
        _attendance.Add(new AttendanceRecord { SessionId = 2, StudentId = 401, ConfirmationState = AttendanceConfirmationState.Confirmed, Status = AttendanceStatus.Absent });

        var row = Assert.Single((await CreateHandler().Handle(new(_class.Id), default)).Items);

        Assert.Equal(2, row.AttendedSessionsCount);
        Assert.Equal(3, row.TotalRecordedSessionsCount);
        Assert.Equal(1, row.UnrecordedSessionsCount);
        Assert.Equal(1, row.LegacyAttendanceRecordsCount);
    }

    [Fact]
    public void EvidenceAggregates_TranslateWithProductionProvider_WithoutOpeningAConnection()
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options);
        var ids = db.Classes.Where(c => c.Id == 100).Select(c => c.Id);
        var attendance = LearningMonitoringQueries.Attendance(db, ids, DateOnly.MinValue,
                new DateOnly(2026, 9, 30), new TimeOnly(16, 0))
            .Where(x => new long[] { 401, 402 }.Contains(x.StudentId)).GroupBy(x => x.StudentId)
            .Select(g => new { StudentId = g.Key, Count = g.Count(x => x.Status.HasValue), Legacy = g.Count(x => x.HasLegacyRecord) });
        var assignments = LearningMonitoringQueries.Assignments(db, ids, DateTimeOffset.MinValue, DateTimeOffset.MaxValue)
            .Where(x => new long[] { 401, 402 }.Contains(x.StudentId)).GroupBy(x => x.StudentId)
            .Select(g => new { StudentId = g.Key, Count = g.Count(x => x.Missing && x.Deadline <= Now), Average = g.Average(x => x.ReturnedScorePercent) });
        Assert.Contains("SELECT", attendance.ToQueryString());
        Assert.Contains("avg", assignments.ToQueryString(), StringComparison.OrdinalIgnoreCase);
    }

    private Enrollment AddStudent(long id, DateTimeOffset joined)
    {
        var student = new User
        {
            Id = id,
            Role = UserRole.Student,
            Status = UserStatus.Active,
            FullName = $"Student {id}",
            Email = $"student{id}@example.test"
        };
        _users.Add(student);
        var row = new Enrollment
        {
            Id = id,
            ClassId = _class.Id,
            Class = _class,
            StudentId = id,
            Student = student,
            Status = EnrollmentStatus.Active,
            EnrolledAt = joined
        };
        _enrollments.Add(row);
        return row;
    }

    private Assignment AddAssignment(long id, DateTimeOffset deadline, AssignmentStatus status = AssignmentStatus.Published)
    {
        var assignment = new Assignment { Id = id, ClassId = _class.Id, Deadline = deadline, Status = status, MaxScore = 100 };
        _assignments.Add(assignment);
        return assignment;
    }

    private void AddResult(Assignment assignment, long studentId, long id, SubmissionStatus status, decimal score)
    {
        var submission = new Submission
        {
            Id = id,
            AssignmentId = assignment.Id,
            StudentId = studentId,
            Status = status,
            SubmittedAt = Now.AddHours(-2),
            AttemptNumber = 1
        };
        _submissions.Add(submission);
        _grades.Add(new Grade { SubmissionId = id, Score = score, IsCurrent = true });
    }
}
