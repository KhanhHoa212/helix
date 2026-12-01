using ClosedXML.Excel;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.Classes;
using Helix.Application.Features.HopeSchool.Reports;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.HopeSchool;

using Program = Helix.Domain.Entities.Program;

/// <summary>Hope School class figures (20% rule, completion), the per-student class detail and the Excel export.</summary>
public class HopeSchoolProgramReportTests
{
    // "Now" is 2026-11-10 10:00 Vietnam time.
    private static readonly DateTime UtcNow = new(2026, 11, 10, 3, 0, 0, DateTimeKind.Utc);
    private static readonly DateTimeOffset Joined = new(2026, 10, 1, 0, 0, 0, TimeSpan.Zero);

    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<ICurrentUserService> _currentUser = new();
    private readonly Mock<IDateTimeService> _clock = new();
    private Program _program = null!;

    private void Arrange(UserRole actorRole = UserRole.HopeSchoolRepresentative, ProgramStatus status = ProgramStatus.Active)
    {
        _clock.SetupGet(c => c.UtcNow).Returns(UtcNow);
        _currentUser.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(c => c.UserId).Returns("10");
        _context.Setup(c => c.Users).Returns(new List<User>
        {
            new() { Id = 10, FullName = "Actor", Role = actorRole, Status = UserStatus.Active },
            new() { Id = 101, FullName = "Hope Student", Role = UserRole.Student, Status = UserStatus.Active },
            new() { Id = 200, FullName = "Other Student", Role = UserRole.Student, Status = UserStatus.Pending },
        }.BuildMockDbSet().Object);

        var batch = new ImportBatch { Id = 1, Status = ImportBatchStatus.Approved, CreatedAt = Joined };
        _context.Setup(c => c.ImportBatchRows).Returns(new List<ImportBatchRow>
        {
            new() { Id = 1, ImportBatchId = 1, ImportBatch = batch, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted },
        }.BuildMockDbSet().Object);

        _program = new Program
        {
            Id = 5, Name = "English 2026", Status = status,
            HopeSchoolLink = "https://example.com/hope", UpdatedAt = Joined
        };
        var course = new Course { Id = 15, Name = "Basic", ProgramId = 5, Program = _program };
        var cls = new Class { Id = 25, Name = "ENG-A", CourseId = 15, Course = course, Status = ClassStatus.InProgress };
        var otherClass = new Class { Id = 26, Name = "ENG-EMPTY", CourseId = 15, Course = course, Status = ClassStatus.Upcoming };
        var enrollments = new List<Enrollment>
        {
            new() { Id = 1, StudentId = 101, ClassId = 25, Status = EnrollmentStatus.Active, EnrolledAt = Joined },
            new() { Id = 2, StudentId = 200, ClassId = 25, Status = EnrollmentStatus.Active, EnrolledAt = Joined },
        };
        // EF fills navigations both ways; mocks need them set explicitly.
        cls.Enrollments = enrollments;
        course.Classes = new List<Class> { cls, otherClass };
        _program.Courses = new List<Course> { course };
        _context.Setup(c => c.Programs).Returns(new List<Program> { _program }.BuildMockDbSet().Object);
        _context.Setup(c => c.Classes).Returns(new List<Class> { cls, otherClass }.BuildMockDbSet().Object);
        _context.Setup(c => c.Enrollments).Returns(enrollments.BuildMockDbSet().Object);

        _context.Setup(c => c.Sessions).Returns(new List<Session>
        {
            new() { Id = 1, ClassId = 25, SessionDate = new DateOnly(2026, 11, 3), StartTime = new TimeOnly(8, 0), Status = SessionStatus.Done },
            new() { Id = 2, ClassId = 25, SessionDate = new DateOnly(2026, 11, 5), StartTime = new TimeOnly(8, 0), Status = SessionStatus.Done },
            new() { Id = 3, ClassId = 25, SessionDate = new DateOnly(2026, 11, 7), StartTime = new TimeOnly(8, 0), Status = SessionStatus.Cancelled },
            new() { Id = 4, ClassId = 25, SessionDate = new DateOnly(2026, 11, 12), StartTime = new TimeOnly(8, 0), Status = SessionStatus.Upcoming },
        }.BuildMockDbSet().Object);
        _context.Setup(c => c.AttendanceRecords).Returns(new List<AttendanceRecord>
        {
            new() { Id = 1, SessionId = 1, StudentId = 101, Status = AttendanceStatus.Present },
            new() { Id = 2, SessionId = 2, StudentId = 101, Status = AttendanceStatus.Absent },
            new() { Id = 3, SessionId = 1, StudentId = 200, Status = AttendanceStatus.Absent },
        }.BuildMockDbSet().Object);

        _context.Setup(c => c.Assignments).Returns(new List<Assignment>
        {
            new() { Id = 1, ClassId = 25, Title = "Due, submitted", Status = AssignmentStatus.PastDue, Deadline = new DateTimeOffset(2026, 11, 4, 0, 0, 0, TimeSpan.Zero) },
            new() { Id = 2, ClassId = 25, Title = "Due, missed", Status = AssignmentStatus.Closed, Deadline = new DateTimeOffset(2026, 11, 6, 0, 0, 0, TimeSpan.Zero) },
            new() { Id = 3, ClassId = 25, Title = "Draft", Status = AssignmentStatus.Draft, Deadline = new DateTimeOffset(2026, 11, 6, 0, 0, 0, TimeSpan.Zero) },
            new() { Id = 4, ClassId = 25, Title = "Not yet due", Status = AssignmentStatus.Published, Deadline = new DateTimeOffset(2026, 11, 20, 0, 0, 0, TimeSpan.Zero) },
        }.BuildMockDbSet().Object);
        _context.Setup(c => c.Submissions).Returns(new List<Submission>
        {
            new() { Id = 1, AssignmentId = 1, StudentId = 101, Status = SubmissionStatus.Graded },
            new() { Id = 2, AssignmentId = 2, StudentId = 101, Status = SubmissionStatus.NotSubmitted },
        }.BuildMockDbSet().Object);
    }

    /// <summary>Program figures for Hope students (the dashboard alert view of the builder).</summary>
    private Task<ProgramReportDto> Build() =>
        HopeSchoolProgramReportBuilder.BuildAsync(_context.Object, _program, UtcNow, CancellationToken.None);

    [Fact]
    public async Task Report_HopeOnly_ShowsHopeStudentsWithAttendanceAndCompletion()
    {
        Arrange();

        var report = await Build();

        Assert.Equal("https://example.com/hope", report.HopeSchoolLink);
        var cls = Assert.Single(report.Classes); // ENG-EMPTY has no Hope students
        Assert.Equal("ENG-A", cls.ClassName);
        var student = Assert.Single(cls.Students); // student 200 is not a Hope student
        Assert.Equal("Hope Student", student.FullName);

        // Sessions 1 and 2 count; 3 is cancelled, 4 has not started.
        Assert.Equal(1, student.Attendance.Present);
        Assert.Equal(1, student.Attendance.Absent);
        Assert.Equal(0, student.Attendance.NotRecorded);
        Assert.Equal(0.5m, student.Attendance.Rate);

        // Assignments 1 and 2 are due; the draft and the future one are not.
        Assert.Equal(2, student.Assignments.Due);
        Assert.Equal(1, student.Assignments.Submitted);
        Assert.Equal(0.5m, student.Assignments.CompletionRate);

        Assert.Equal(student.Attendance, cls.Attendance); // one Hope student: totals equal the row
    }

    [Fact]
    public async Task Report_WithTwoHopeStudents_AggregatesTheirAttendanceAndExcludesOtherStudents()
    {
        Arrange();
        var classRow = _program.Courses.Single().Classes.Single(item => item.Id == 25);
        var learners = _context.Object.Users.AsEnumerable().Append(new User
        {
            Id = 102, FullName = "Second Hope Student", Role = UserRole.Student, Status = UserStatus.Active
        }).ToList();
        var firstImport = _context.Object.ImportBatchRows.Single();
        var imports = new List<ImportBatchRow>
        {
            firstImport,
            new() { Id = 2, ImportBatchId = firstImport.ImportBatchId, ImportBatch = firstImport.ImportBatch,
                CreatedUserId = 102, ReviewStatus = ImportRowReviewStatus.Accepted }
        };
        var attendance = _context.Object.AttendanceRecords.AsEnumerable().Concat(new AttendanceRecord[]
        {
            new() { Id = 4, SessionId = 1, StudentId = 102, Status = AttendanceStatus.Present },
            new() { Id = 5, SessionId = 2, StudentId = 102, Status = AttendanceStatus.Present }
        }).ToList();
        classRow.Enrollments.Add(new Enrollment { Id = 3, ClassId = 25, StudentId = 102, Status = EnrollmentStatus.Active, EnrolledAt = Joined });
        _context.Setup(c => c.Users).Returns(learners.BuildMockDbSet().Object);
        _context.Setup(c => c.ImportBatchRows).Returns(imports.BuildMockDbSet().Object);
        _context.Setup(c => c.AttendanceRecords).Returns(attendance.BuildMockDbSet().Object);

        var result = Assert.Single((await Build()).Classes);

        Assert.Equal(new long[] { 101, 102 }, result.Students.Select(student => student.StudentId).OrderBy(id => id));
        Assert.Equal(3, result.Attendance.Present);
        Assert.Equal(1, result.Attendance.Absent);
        Assert.Equal(0.75m, result.Attendance.Rate);
    }

    [Fact]
    public async Task Report_NothingRecordedYet_HasNoRateInsteadOfZero()
    {
        Arrange();
        _context.Setup(c => c.AttendanceRecords).Returns(new List<AttendanceRecord>().BuildMockDbSet().Object);

        var report = await Build();

        var attendance = Assert.Single(Assert.Single(report.Classes).Students).Attendance;
        Assert.Equal(2, attendance.NotRecorded);
        Assert.Null(attendance.Rate);
    }

    [Theory]
    [InlineData(10, 2, 2, false)] // 20% of 10 sessions: 2 absences allowed
    [InlineData(10, 3, 2, true)]  // the 3rd absence raises the warning
    [InlineData(12, 2, 2, false)] // 2.4 rounds down to 2 whole absences
    [InlineData(12, 3, 2, true)]
    [InlineData(4, 1, 0, true)]   // 0.8 allows no whole absence
    [InlineData(0, 0, 0, false)]
    public void AbsencePolicy_AllowsTwentyPercentOfSessions(int expected, int absences, int allowed, bool exceeds)
    {
        var figures = HopeSchoolAttendancePolicy.Evaluate(expected, absences);

        Assert.Equal(allowed, figures.AllowedAbsences);
        Assert.Equal(exceeds, figures.ExceedsLimit);
    }

    [Fact]
    public async Task Report_AbsenceLimit_CountsScheduledSessionsButOnlyAbsentRecords()
    {
        Arrange();

        var report = await Build();

        var cls = Assert.Single(report.Classes);
        // Sessions 1, 2 (held) and 4 (upcoming); the cancelled session 3 is not counted.
        Assert.Equal(3, cls.Info.TotalSessions);
        Assert.Equal(2, cls.Info.HeldSessions);
        var absence = Assert.Single(cls.Students).Absence;
        Assert.Equal(3, absence.ExpectedSessions);
        Assert.Equal(1, absence.Absences);
        Assert.Equal(0, absence.AllowedAbsences);
        Assert.True(absence.ExceedsLimit);
        Assert.Equal(1, cls.StudentsOverAbsenceLimit);
    }

    [Fact]
    public async Task Report_ExcusedAndLate_DoNotCountAsAbsences()
    {
        Arrange();
        _context.Setup(c => c.AttendanceRecords).Returns(new List<AttendanceRecord>
        {
            new() { Id = 1, SessionId = 1, StudentId = 101, Status = AttendanceStatus.Late },
            new() { Id = 2, SessionId = 2, StudentId = 101, Status = AttendanceStatus.Excused },
        }.BuildMockDbSet().Object);

        var report = await Build();

        var absence = Assert.Single(Assert.Single(report.Classes).Students).Absence;
        Assert.Equal(0, absence.Absences);
        Assert.False(absence.ExceedsLimit);
    }

    private GetHopeClassStudentQueryHandler StudentHandler() => new(_context.Object, _currentUser.Object, _clock.Object);

    private void ArrangeGrades(bool showScore)
    {
        var assignments = new List<Assignment>
        {
            new() { Id = 1, ClassId = 25, Title = "Due, submitted", Status = AssignmentStatus.PastDue, Deadline = new DateTimeOffset(2026, 11, 4, 0, 0, 0, TimeSpan.Zero), MaxScore = 10, ShowScoreImmediately = showScore, ShowFeedbackImmediately = showScore },
            new() { Id = 2, ClassId = 25, Title = "Due, missed", Status = AssignmentStatus.Closed, Deadline = new DateTimeOffset(2026, 11, 6, 0, 0, 0, TimeSpan.Zero) },
            new() { Id = 3, ClassId = 25, Title = "Draft", Status = AssignmentStatus.Draft, Deadline = new DateTimeOffset(2026, 11, 6, 0, 0, 0, TimeSpan.Zero) },
            new() { Id = 4, ClassId = 25, Title = "Not yet due", Status = AssignmentStatus.Published, Deadline = new DateTimeOffset(2026, 11, 20, 0, 0, 0, TimeSpan.Zero) },
        };
        _context.Setup(c => c.Assignments).Returns(assignments.BuildMockDbSet().Object);
        var graded = new Submission
        {
            Id = 1, AssignmentId = 1, StudentId = 101, Status = SubmissionStatus.Graded,
            SubmittedAt = new DateTimeOffset(2026, 11, 3, 12, 0, 0, TimeSpan.Zero),
        };
        graded.Grades = new List<Grade> { new() { Id = 1, SubmissionId = 1, Score = 8, Feedback = "Good work", IsCurrent = true } };
        _context.Setup(c => c.Submissions).Returns(new List<Submission>
        {
            graded,
            new() { Id = 2, AssignmentId = 2, StudentId = 101, Status = SubmissionStatus.NotSubmitted },
        }.BuildMockDbSet().Object);
    }

    [Fact]
    public async Task StudentDetail_ListsSessionsAndAssignmentsOfThatClassOnly()
    {
        Arrange();
        ArrangeGrades(showScore: true);

        var detail = await StudentHandler().Handle(new GetHopeClassStudentQuery(25, 101), CancellationToken.None);

        Assert.Equal("ENG-A", detail.ClassName);
        Assert.Equal(new[] { "Present", "Absent", "Upcoming" }, detail.Sessions.Select(s => s.Attendance));
        Assert.True(detail.Absence.ExceedsLimit); // same figures as the report row

        Assert.Equal(new[] { "Graded", "Missing", "Open" }, detail.Assignments.Select(a => a.Status)); // draft hidden
        var graded = detail.Assignments[0];
        Assert.Equal(8, graded.Score);
        Assert.Equal("Good work", graded.Feedback);
    }

    [Fact]
    public async Task StudentDetail_HidesScoreTheStudentCannotSeeYet()
    {
        Arrange();
        ArrangeGrades(showScore: false);

        var detail = await StudentHandler().Handle(new GetHopeClassStudentQuery(25, 101), CancellationToken.None);

        var graded = detail.Assignments[0];
        Assert.Equal("Graded", graded.Status);
        Assert.Null(graded.Score);
        Assert.Null(graded.Feedback);
    }

    [Fact]
    public async Task StudentDetail_WholeClass_IncludesStudentsFromOutsideHopeSchool()
    {
        Arrange();

        var detail = await StudentHandler().Handle(new GetHopeClassStudentQuery(25, 200), CancellationToken.None);

        Assert.Equal("Other Student", detail.FullName);
        Assert.Equal(new[] { "Absent", "NotRecorded", "Upcoming" }, detail.Sessions.Select(s => s.Attendance));
    }

    [Theory]
    [InlineData(26, 101)] // class without Hope students is not visible
    [InlineData(99, 101)] // missing class
    [InlineData(25, 300)] // not a student of that class
    public async Task StudentDetail_OutsideAVisibleClass_IsNotFound(long classId, long studentId)
    {
        Arrange();

        await Assert.ThrowsAsync<NotFoundException>(() =>
            StudentHandler().Handle(new GetHopeClassStudentQuery(classId, studentId), CancellationToken.None));
    }

    [Theory]
    [InlineData(ProgramStatus.Draft)]
    [InlineData(ProgramStatus.Archived)]
    public async Task StudentDetail_UnpublishedProgram_IsNotFound(ProgramStatus status)
    {
        Arrange(status: status);

        await Assert.ThrowsAsync<NotFoundException>(() =>
            StudentHandler().Handle(new GetHopeClassStudentQuery(25, 101), CancellationToken.None));
    }

    [Fact]
    public async Task Export_WritesClassTotalThenEveryStudentOfTheClass()
    {
        Arrange();

        var file = await new ExportHopeClassQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
            .Handle(new ExportHopeClassQuery(25, "vi"), CancellationToken.None);

        using var workbook = new XLWorkbook(new MemoryStream(file.FileBytes));
        var sheet = workbook.Worksheets.First();
        Assert.Equal("English 2026", sheet.Cell(1, 1).GetString());
        Assert.Equal("Lớp", sheet.Cell(4, 1).GetString());
        Assert.StartsWith("Tổng lớp", sheet.Cell(5, 3).GetString());
        Assert.Equal("Hope Student", sheet.Cell(6, 3).GetString());
        Assert.Equal(0.5, sheet.Cell(6, 9).GetDouble());   // attendance rate
        Assert.Equal(0.5, sheet.Cell(6, 12).GetDouble());  // completion rate
        // The whole class is exported, with no per-student origin column.
        Assert.Equal("Other Student", sheet.Cell(7, 3).GetString());
        Assert.True(sheet.Cell(4, 15).IsEmpty());
        Assert.Equal(7, sheet.LastRowUsed()!.RowNumber());
    }
}
