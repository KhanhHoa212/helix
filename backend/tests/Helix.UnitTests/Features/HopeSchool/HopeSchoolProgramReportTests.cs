using ClosedXML.Excel;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.Reports;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.HopeSchool;

using Program = Helix.Domain.Entities.Program;

/// <summary>The shared Hope School report: who may see it and what numbers it shows.</summary>
public class HopeSchoolProgramReportTests
{
    // "Now" is 2026-11-10 10:00 Vietnam time.
    private static readonly DateTime UtcNow = new(2026, 11, 10, 3, 0, 0, DateTimeKind.Utc);
    private static readonly DateTimeOffset Joined = new(2026, 10, 1, 0, 0, 0, TimeSpan.Zero);

    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<ICurrentUserService> _currentUser = new();
    private readonly Mock<IDateTimeService> _clock = new();
    private Program _program = null!;

    private void Arrange(UserRole actorRole = UserRole.HopeSchoolRepresentative, bool shared = true, ProgramStatus status = ProgramStatus.Active)
    {
        _clock.SetupGet(c => c.UtcNow).Returns(UtcNow);
        _currentUser.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(c => c.UserId).Returns("10");
        _context.Setup(c => c.Users).Returns(new List<User>
        {
            new() { Id = 10, FullName = "Actor", Role = actorRole, Status = UserStatus.Active },
            new() { Id = 101, FullName = "Hope Student", Role = UserRole.Student, Status = UserStatus.Active },
            new() { Id = 200, FullName = "Other Student", Role = UserRole.Student, Status = UserStatus.Active },
        }.BuildMockDbSet().Object);

        var batch = new ImportBatch { Id = 1, Status = ImportBatchStatus.Approved, CreatedAt = Joined };
        _context.Setup(c => c.ImportBatchRows).Returns(new List<ImportBatchRow>
        {
            new() { Id = 1, ImportBatchId = 1, ImportBatch = batch, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted },
        }.BuildMockDbSet().Object);

        _program = new Program
        {
            Id = 5, Name = "English 2026", Status = status, ShareReportWithHopeSchool = shared,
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

    private GetProgramReportQueryHandler ReportHandler() => new(_context.Object, _currentUser.Object, _clock.Object);

    [Fact]
    public async Task Report_SharedProgram_ShowsOnlyHopeStudentsWithAttendanceAndCompletion()
    {
        Arrange();

        var report = await ReportHandler().Handle(new GetProgramReportQuery(5), CancellationToken.None);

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
    public async Task Report_NothingRecordedYet_HasNoRateInsteadOfZero()
    {
        Arrange();
        _context.Setup(c => c.AttendanceRecords).Returns(new List<AttendanceRecord>().BuildMockDbSet().Object);

        var report = await ReportHandler().Handle(new GetProgramReportQuery(5), CancellationToken.None);

        var attendance = Assert.Single(Assert.Single(report.Classes).Students).Attendance;
        Assert.Equal(2, attendance.NotRecorded);
        Assert.Null(attendance.Rate);
    }

    [Theory]
    [InlineData(false, ProgramStatus.Active)]   // not shared
    [InlineData(true, ProgramStatus.Draft)]     // shared but still a draft
    [InlineData(true, ProgramStatus.Archived)]  // shared but archived
    public async Task Report_Representative_CannotOpenHiddenProgram(bool shared, ProgramStatus status)
    {
        Arrange(shared: shared, status: status);

        await Assert.ThrowsAsync<NotFoundException>(() =>
            ReportHandler().Handle(new GetProgramReportQuery(5), CancellationToken.None));
    }

    [Fact]
    public async Task Report_Coordinator_CanPreviewBeforeSharing()
    {
        Arrange(UserRole.Coordinator, shared: false);

        var report = await ReportHandler().Handle(new GetProgramReportQuery(5), CancellationToken.None);

        Assert.False(report.Shared);
        Assert.Single(report.Classes);
    }

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Mentor)]
    public async Task Report_OtherRoles_AreForbidden(UserRole role)
    {
        Arrange(role);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            ReportHandler().Handle(new GetProgramReportQuery(5), CancellationToken.None));
    }

    [Fact]
    public async Task SharedList_ListsOnlySharedPrograms_WithHopeCounts()
    {
        Arrange();

        var list = await new GetSharedProgramReportsQueryHandler(_context.Object, _currentUser.Object)
            .Handle(new GetSharedProgramReportsQuery(), CancellationToken.None);

        var item = Assert.Single(list);
        Assert.Equal(5, item.ProgramId);
        Assert.Equal(1, item.ClassesWithHopeStudents);
        Assert.Equal(1, item.HopeStudents);
    }

    [Fact]
    public async Task SharingSwitch_Coordinator_TurnsSharingOnWithoutTouchingUpdatedAt()
    {
        Arrange(UserRole.Coordinator, shared: false);

        var result = await new SetProgramReportSharingCommandHandler(_context.Object, _currentUser.Object)
            .Handle(new SetProgramReportSharingCommand(5, true), CancellationToken.None);

        Assert.True(result.Shared);
        Assert.True(_program.ShareReportWithHopeSchool);
        Assert.Equal(Joined, _program.UpdatedAt); // program editor concurrency is not disturbed
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task SharingSwitch_Representative_IsForbidden()
    {
        Arrange(UserRole.HopeSchoolRepresentative, shared: false);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            new SetProgramReportSharingCommandHandler(_context.Object, _currentUser.Object)
                .Handle(new SetProgramReportSharingCommand(5, true), CancellationToken.None));
        Assert.False(_program.ShareReportWithHopeSchool);
    }

    [Fact]
    public async Task Export_WritesClassTotalThenStudentRows()
    {
        Arrange();

        var file = await new ExportProgramReportQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
            .Handle(new ExportProgramReportQuery(5, "vi"), CancellationToken.None);

        using var workbook = new XLWorkbook(new MemoryStream(file.FileBytes));
        var sheet = workbook.Worksheets.First();
        Assert.Equal("English 2026", sheet.Cell(1, 1).GetString());
        Assert.Equal("Lớp", sheet.Cell(4, 1).GetString());
        Assert.StartsWith("Tổng lớp", sheet.Cell(5, 3).GetString());
        Assert.Equal("Hope Student", sheet.Cell(6, 3).GetString());
        Assert.Equal(0.5, sheet.Cell(6, 9).GetDouble());   // attendance rate
        Assert.Equal(0.5, sheet.Cell(6, 12).GetDouble());  // completion rate
        Assert.Equal(6, sheet.LastRowUsed()!.RowNumber());
    }
}
