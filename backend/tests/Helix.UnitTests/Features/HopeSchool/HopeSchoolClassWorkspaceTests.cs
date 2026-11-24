using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.Classes;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentDetail;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentsTracking;
using Helix.Application.Features.HopeSchool.Overview;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.HopeSchool;

using Program = Helix.Domain.Entities.Program;

/// <summary>The read-only class workspace: which classes Hope School may open and what it shows.</summary>
public class HopeSchoolClassWorkspaceTests
{
    // "Now" is 2026-11-10 10:00 Vietnam time.
    private static readonly DateTime UtcNow = new(2026, 11, 10, 3, 0, 0, DateTimeKind.Utc);
    private static readonly DateTimeOffset Joined = new(2026, 10, 1, 0, 0, 0, TimeSpan.Zero);

    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<ICurrentUserService> _currentUser = new();
    private readonly Mock<IDateTimeService> _clock = new();
    private readonly Mock<IFileStorageService> _storage = new();
    private Assignment _graded = null!;

    private void Arrange(UserRole actorRole = UserRole.HopeSchoolRepresentative)
    {
        _clock.SetupGet(c => c.UtcNow).Returns(UtcNow);
        _currentUser.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(c => c.UserId).Returns("10");
        var mentor = new User { Id = 50, FullName = "Mentor Lan", Role = UserRole.Mentor, Status = UserStatus.Active };
        _context.Setup(c => c.Users).Returns(new List<User>
        {
            new() { Id = 10, FullName = "Actor", Role = actorRole, Status = UserStatus.Active },
            new() { Id = 101, FullName = "Hope Student", Email = "hope@example.com", Role = UserRole.Student, Status = UserStatus.Active },
            new() { Id = 200, FullName = "Other Student", Email = "other@example.com", Role = UserRole.Student, Status = UserStatus.Pending },
            mentor,
        }.BuildMockDbSet().Object);

        var batch = new ImportBatch { Id = 1, Status = ImportBatchStatus.Approved, CreatedAt = Joined };
        _context.Setup(c => c.ImportBatchRows).Returns(new List<ImportBatchRow>
        {
            new() { Id = 1, ImportBatchId = 1, ImportBatch = batch, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted },
        }.BuildMockDbSet().Object);

        var active = new Program { Id = 5, Name = "English 2026", Status = ProgramStatus.Active };
        var draft = new Program { Id = 6, Name = "Draft program", Status = ProgramStatus.Draft };
        var course = new Course { Id = 15, Name = "Basic", ProgramId = 5, Program = active };
        var draftCourse = new Course { Id = 16, Name = "Hidden", ProgramId = 6, Program = draft };

        var hopeClass = new Class { Id = 25, Name = "ENG-A", CourseId = 15, Course = course, Status = ClassStatus.InProgress, Capacity = 20, Mentor = mentor, MentorId = 50 };
        var otherClass = new Class { Id = 26, Name = "ENG-NO-HOPE", CourseId = 15, Course = course, Status = ClassStatus.InProgress };
        var archivedClass = new Class { Id = 27, Name = "ENG-ARCHIVED", CourseId = 15, Course = course, Status = ClassStatus.Archived };
        var draftClass = new Class { Id = 28, Name = "ENG-DRAFT", CourseId = 16, Course = draftCourse, Status = ClassStatus.Upcoming };

        var enrollments = new List<Enrollment>
        {
            new() { Id = 1, StudentId = 101, ClassId = 25, Class = hopeClass, Status = EnrollmentStatus.Active, EnrolledAt = Joined },
            new() { Id = 2, StudentId = 200, ClassId = 25, Class = hopeClass, Status = EnrollmentStatus.Active, EnrolledAt = Joined },
            new() { Id = 3, StudentId = 200, ClassId = 26, Class = otherClass, Status = EnrollmentStatus.Active, EnrolledAt = Joined },
            new() { Id = 4, StudentId = 101, ClassId = 27, Class = archivedClass, Status = EnrollmentStatus.Active, EnrolledAt = Joined },
            new() { Id = 5, StudentId = 101, ClassId = 28, Class = draftClass, Status = EnrollmentStatus.Active, EnrolledAt = Joined },
        };
        // EF fills navigations both ways; mocks need them set explicitly.
        foreach (var cls in new[] { hopeClass, otherClass, archivedClass, draftClass })
            cls.Enrollments = enrollments.Where(e => e.ClassId == cls.Id).ToList();

        var sessions = new List<Session>
        {
            new() { Id = 1, ClassId = 25, Class = hopeClass, MentorId = 50, Mentor = mentor, SessionDate = new DateOnly(2026, 11, 3), StartTime = new TimeOnly(8, 0), EndTime = new TimeOnly(10, 0), Status = SessionStatus.Done, Title = "Greetings", MeetingLink = "https://meet.example/a" },
            new() { Id = 2, ClassId = 25, Class = hopeClass, MentorId = 50, Mentor = mentor, SessionDate = new DateOnly(2026, 11, 10), StartTime = new TimeOnly(10, 10), EndTime = new TimeOnly(11, 30), Status = SessionStatus.Upcoming, MeetingLink = "https://meet.example/b" },
            new() { Id = 3, ClassId = 25, Class = hopeClass, MentorId = 50, Mentor = mentor, SessionDate = new DateOnly(2026, 11, 12), StartTime = new TimeOnly(8, 0), EndTime = new TimeOnly(10, 0), Status = SessionStatus.Upcoming, MeetingLink = "https://meet.example/c" },
            new() { Id = 9, ClassId = 26, Class = otherClass, MentorId = 50, Mentor = mentor, SessionDate = new DateOnly(2026, 11, 3), StartTime = new TimeOnly(8, 0), EndTime = new TimeOnly(10, 0), Status = SessionStatus.Done },
        };
        hopeClass.Sessions = sessions.Where(s => s.ClassId == 25).ToList();
        otherClass.Sessions = sessions.Where(s => s.ClassId == 26).ToList();

        _context.Setup(c => c.Programs).Returns(new List<Program> { active, draft }.BuildMockDbSet().Object);
        _context.Setup(c => c.Classes).Returns(new List<Class> { hopeClass, otherClass, archivedClass, draftClass }.BuildMockDbSet().Object);
        _context.Setup(c => c.Enrollments).Returns(enrollments.BuildMockDbSet().Object);
        _context.Setup(c => c.Sessions).Returns(sessions.BuildMockDbSet().Object);
        _context.Setup(c => c.AttendanceRecords).Returns(new List<AttendanceRecord>
        {
            new() { Id = 1, SessionId = 1, StudentId = 101, Status = AttendanceStatus.Absent, Note = "Sick" },
            new() { Id = 2, SessionId = 1, StudentId = 200, Status = AttendanceStatus.Present },
        }.BuildMockDbSet().Object);

        _graded = new Assignment { Id = 1, ClassId = 25, SessionId = 1, Title = "Essay", Status = AssignmentStatus.Closed, Deadline = new DateTimeOffset(2026, 11, 5, 0, 0, 0, TimeSpan.Zero), MaxScore = 10, ShowScoreImmediately = true, ShowFeedbackImmediately = true };
        _context.Setup(c => c.Assignments).Returns(new List<Assignment>
        {
            _graded,
            new() { Id = 2, ClassId = 25, SessionId = 1, Title = "Draft", Status = AssignmentStatus.Draft, Deadline = new DateTimeOffset(2026, 11, 5, 0, 0, 0, TimeSpan.Zero) },
        }.BuildMockDbSet().Object);
        var submission = new Submission { Id = 1, AssignmentId = 1, StudentId = 101, Status = SubmissionStatus.Graded, SubmittedAt = new DateTimeOffset(2026, 11, 4, 0, 0, 0, TimeSpan.Zero) };
        submission.Grades = new List<Grade> { new() { Id = 1, SubmissionId = 1, Score = 7, Feedback = "Good", IsCurrent = true } };
        _context.Setup(c => c.Submissions).Returns(new List<Submission> { submission }.BuildMockDbSet().Object);

        var sessionFile = new Material { Id = 70, Title = "Slides", FileType = FileType.Pdf, FileUrl = "materials/slides.pdf", ClassId = null };
        var classFile = new Material { Id = 71, Title = "Workbook", FileType = FileType.Pdf, FileUrl = "materials/workbook.pdf", ClassId = 25 };
        var foreignFile = new Material { Id = 72, Title = "Elsewhere", FileType = FileType.Pdf, FileUrl = "materials/other.pdf", ClassId = 26 };
        var link = new SessionMaterial { SessionId = 1, Session = sessions[0], MaterialId = 70, Material = sessionFile };
        sessionFile.SessionMaterials = new List<SessionMaterial> { link };
        _context.Setup(c => c.SessionMaterials).Returns(new List<SessionMaterial> { link }.BuildMockDbSet().Object);
        _context.Setup(c => c.Materials).Returns(new List<Material> { sessionFile, classFile, foreignFile }.BuildMockDbSet().Object);
        _storage.Setup(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((string key, TimeSpan? _, CancellationToken _) => $"https://r2.example/{key}");

        var placementTest = new Assessment { Id = 3, Title = "Placement test", Purpose = AssessmentPurpose.Placement };
        _context.Setup(c => c.AssessmentResults).Returns(new List<AssessmentResult>
        {
            new()
            {
                Id = 1, AttemptId = 9, AssessmentId = 3, Assessment = placementTest, StudentId = 101,
                Attempt = new AssessmentAttempt { Id = 9, Status = AttemptStatus.Graded },
                TotalScore = 30, MaxScore = 40, Percent = 75, UsedForMatching = true,
                SuggestedLevel = CourseLevel.Intermediate, CefrLevel = CefrLevel.B1,
            },
        }.BuildMockDbSet().Object);
    }

    private void SetNow(DateTime utcNow) => _clock.SetupGet(c => c.UtcNow).Returns(utcNow);

    [Fact]
    public async Task Classes_ListsOnlyClassesWithHopeStudentsInPublishedPrograms()
    {
        Arrange();

        var page = await new GetHopeClassesQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
            .Handle(new GetHopeClassesQuery(null, null, null, null), CancellationToken.None);

        var card = Assert.Single(page.Items); // no Hope student, archived and draft classes are hidden
        Assert.Equal(25, card.ClassId);
        Assert.Equal("Mentor Lan", card.MentorName);
        Assert.Equal(1, card.HopeStudents);
        Assert.Equal(2, card.ActiveEnrollments);
        Assert.Equal(3, card.TotalSessions);
        Assert.Equal(1, card.HeldSessions);
        Assert.Equal(2, card.NextSession?.SessionId);
    }

    [Theory]
    [InlineData(26)] // no Hope student
    [InlineData(27)] // archived
    [InlineData(28)] // draft program
    [InlineData(99)] // missing
    public async Task Class_NotVisible_IsNotFound(long classId)
    {
        Arrange();

        await Assert.ThrowsAsync<NotFoundException>(() =>
            new GetHopeClassQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
                .Handle(new GetHopeClassQuery(classId), CancellationToken.None));
    }

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Admin)]
    public async Task Classes_OtherRoles_AreForbidden(UserRole role)
    {
        Arrange(role);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            new GetHopeClassesQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
                .Handle(new GetHopeClassesQuery(null, null, null, null), CancellationToken.None));
    }

    [Fact]
    public async Task Class_Detail_ShowsEveryEnrolledStudent()
    {
        Arrange();

        var detail = await new GetHopeClassQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
            .Handle(new GetHopeClassQuery(25), CancellationToken.None);

        Assert.Equal(new[] { "Hope Student", "Other Student" }, detail.Report.Students.Select(s => s.FullName));
        Assert.Equal(2, detail.Report.HopeStudents);
        Assert.Equal(new[] { 1, 2, 3 }, detail.Sessions.Select(s => s.Number));
        Assert.Equal(new[] { "Completed", "Scheduled", "Scheduled" }, detail.Sessions.Select(s => s.Status));
    }

    [Fact]
    public async Task Session_ShowsAttendanceNotesAndVisibleScores()
    {
        Arrange();

        var session = await new GetHopeClassSessionQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
            .Handle(new GetHopeClassSessionQuery(25, 1), CancellationToken.None);

        Assert.Equal("Mentor Lan", session.MentorName);
        var hope = session.Attendance.Single(a => a.StudentId == 101);
        Assert.Equal("Absent", hope.Attendance);
        Assert.Equal("Sick", hope.Note);
        Assert.Equal("Present", session.Attendance.Single(a => a.StudentId == 200).Attendance);

        var assignment = Assert.Single(session.Assignments); // the draft is hidden
        Assert.Equal("Submission", assignment.Kind);
        Assert.Equal(1, assignment.SubmittedCount);
        var graded = assignment.Results.Single(r => r.StudentId == 101);
        Assert.Equal(7, graded.Score);
        Assert.Equal("Good", graded.Feedback);
        Assert.Equal("Missing", assignment.Results.Single(r => r.StudentId == 200).Status);

        Assert.Equal(new[] { "Slides", "Workbook" }, session.Materials.Select(m => m.Title));
        Assert.Equal(new[] { "Session", "Class" }, session.Materials.Select(m => m.Scope));
    }

    [Fact]
    public async Task Session_HidesScoreTheStudentCannotSeeYet()
    {
        Arrange();
        _graded.ShowScoreImmediately = false;
        _graded.ShowFeedbackImmediately = false;

        var session = await new GetHopeClassSessionQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
            .Handle(new GetHopeClassSessionQuery(25, 1), CancellationToken.None);

        var graded = Assert.Single(session.Assignments).Results.Single(r => r.StudentId == 101);
        Assert.Equal("Graded", graded.Status);
        Assert.Null(graded.Score);
        Assert.Null(graded.Feedback);
    }

    [Fact]
    public async Task Session_RoomLink_OpensFifteenMinutesBeforeStart()
    {
        Arrange();
        var handler = new GetHopeClassSessionQueryHandler(_context.Object, _currentUser.Object, _clock.Object);

        // 10:00 for a 10:10 lesson: inside the 15-minute window.
        var soon = await handler.Handle(new GetHopeClassSessionQuery(25, 2), CancellationToken.None);
        Assert.Equal("https://meet.example/b", soon.MeetingLink);

        // Two days ahead: the link exists but is not shown yet.
        var later = await handler.Handle(new GetHopeClassSessionQuery(25, 3), CancellationToken.None);
        Assert.Null(later.MeetingLink);
        Assert.True(later.HasMeetingLink);
        Assert.Equal("Upcoming", Assert.Single(later.Attendance, a => a.StudentId == 101).Attendance);

        // A finished lesson does not offer its room any more.
        SetNow(new DateTime(2026, 11, 3, 4, 0, 0, DateTimeKind.Utc)); // 11:00 on 3 Nov, lesson ended 10:00
        var ended = await handler.Handle(new GetHopeClassSessionQuery(25, 1), CancellationToken.None);
        Assert.Null(ended.MeetingLink);
    }

    [Fact]
    public async Task Session_OfAnotherClass_IsNotFound()
    {
        Arrange();

        await Assert.ThrowsAsync<NotFoundException>(() =>
            new GetHopeClassSessionQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
                .Handle(new GetHopeClassSessionQuery(25, 9), CancellationToken.None));
    }

    [Theory]
    [InlineData(70, "https://r2.example/materials/slides.pdf")]   // attached to a lesson of the class
    [InlineData(71, "https://r2.example/materials/workbook.pdf")] // class material
    public async Task Material_OfTheClass_ReturnsPreviewUrl(long materialId, string expected)
    {
        Arrange();

        var url = await new GetHopeClassMaterialUrlQueryHandler(_context.Object, _currentUser.Object, _storage.Object)
            .Handle(new GetHopeClassMaterialUrlQuery(25, materialId, false), CancellationToken.None);

        Assert.Equal(expected, url);
    }

    [Fact]
    public async Task Today_ListsTodaysLessonsWithOpenRoomLink()
    {
        Arrange();

        var today = await new GetHopeTodayQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
            .Handle(new GetHopeTodayQuery(), CancellationToken.None);

        Assert.True(today.IsToday);
        var lesson = Assert.Single(today.Sessions); // the class without Hope students is not listed
        Assert.Equal(2, lesson.SessionId);
        Assert.Equal("https://meet.example/b", lesson.MeetingLink);
        Assert.Equal(1, lesson.HopeStudents);
    }

    [Fact]
    public async Task Today_NothingToday_ShowsNextLessons()
    {
        Arrange();
        SetNow(new DateTime(2026, 11, 11, 3, 0, 0, DateTimeKind.Utc));

        var today = await new GetHopeTodayQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
            .Handle(new GetHopeTodayQuery(), CancellationToken.None);

        Assert.False(today.IsToday);
        var lesson = Assert.Single(today.Sessions);
        Assert.Equal(3, lesson.SessionId);
        Assert.Null(lesson.MeetingLink); // two days ahead: room not open yet
        Assert.True(lesson.HasMeetingLink);
    }

    [Fact]
    public async Task Attention_ListsHopeStudentsOverTheAbsenceAllowance()
    {
        Arrange();

        var attention = await new GetHopeAttentionQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
            .Handle(new GetHopeAttentionQuery(), CancellationToken.None);

        // Student 101: 1 absence, 3 scheduled sessions → 0 allowed. Student 200 is not a Hope student.
        var item = Assert.Single(attention.Items);
        Assert.Equal(1, attention.Total);
        Assert.Equal(101, item.StudentId);
        Assert.True(item.Absence.ExceedsLimit);
        Assert.Equal(0, item.Absence.AllowedAbsences);
    }

    [Fact]
    public async Task StudentAttendance_IsGroupedByClassWithItsOwnRateAndAbsenceRule()
    {
        Arrange();

        var log = await new GetHopeStudentAttendanceQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
            .Handle(new GetHopeStudentAttendanceQuery(101), CancellationToken.None);

        // Archived and draft-program classes are not visible, so only ENG-A is listed.
        var cls = Assert.Single(log.Classes);
        Assert.Equal("ENG-A", cls.ClassName);
        Assert.True(cls.IsCurrent);
        var row = Assert.Single(cls.Rows); // lessons 2 and 3 have not started yet
        Assert.Equal("Absent", row.Attendance);
        Assert.Equal("Sick", row.Note);
        Assert.Equal(1, cls.Summary.Absent);
        Assert.Equal(0m, cls.Summary.Rate);
        // 1 held + 2 scheduled lessons → no whole absence allowed; 1 absence is over the limit.
        Assert.Equal(3, cls.Absence!.ExpectedSessions);
        Assert.True(cls.Absence.ExceedsLimit);
    }

    [Fact]
    public async Task StudentGradebook_ShowsVisibleScoresAndPlacementResults()
    {
        Arrange();

        var book = await new GetHopeStudentGradebookQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
            .Handle(new GetHopeStudentGradebookQuery(101), CancellationToken.None);

        var cls = Assert.Single(book.Classes);
        Assert.Equal("ENG-A", cls.ClassName);
        var row = Assert.Single(cls.Assignments); // the draft is hidden
        Assert.Equal("Graded", row.Status);
        Assert.Equal(7, row.Score);
        Assert.Equal(1, cls.Totals.Due);
        Assert.Equal(1, cls.Totals.Submitted);
        var placement = Assert.Single(book.Placements);
        Assert.Equal("B1", placement.CefrLevel);
        Assert.Equal(75, placement.Percent);
    }

    [Fact]
    public async Task StudentGradebook_TransferredOutClass_IgnoresAssignmentsDueAfterTransfer()
    {
        Arrange();
        var transferredAt = new DateTimeOffset(2026, 11, 6, 0, 0, 0, TimeSpan.Zero);
        var enrollment = _context.Object.Enrollments.First(e => e.Id == 1);
        enrollment.Status = EnrollmentStatus.Transferred;
        enrollment.UnenrolledAt = transferredAt;
        var assignments = _context.Object.Assignments.ToList();
        assignments.Add(new Assignment { Id = 3, ClassId = 25, SessionId = 1, Title = "Before transfer", Status = AssignmentStatus.Closed, Deadline = transferredAt.AddDays(-1), MaxScore = 10 });
        assignments.Add(new Assignment { Id = 4, ClassId = 25, SessionId = 1, Title = "After transfer", Status = AssignmentStatus.Closed, Deadline = transferredAt.AddDays(2), MaxScore = 10 });
        _context.Setup(c => c.Assignments).Returns(assignments.BuildMockDbSet().Object);

        var book = await new GetHopeStudentGradebookQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
            .Handle(new GetHopeStudentGradebookQuery(101), CancellationToken.None);

        var cls = Assert.Single(book.Classes);
        Assert.Equal(2, cls.Totals.Due); // the graded essay and the unsubmitted one before the transfer
        Assert.Equal(1, cls.Totals.Submitted);
        Assert.Equal("Missing", Assert.Single(cls.Assignments, r => r.AssignmentId == 3).Status);
        Assert.DoesNotContain(cls.Assignments, r => r.AssignmentId == 4);
    }

    [Fact]
    public async Task StudentHistory_NotAHopeStudent_IsNotFound()
    {
        Arrange();

        await Assert.ThrowsAsync<NotFoundException>(() =>
            new GetHopeStudentAttendanceQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
                .Handle(new GetHopeStudentAttendanceQuery(200), CancellationToken.None));
        await Assert.ThrowsAsync<NotFoundException>(() =>
            new GetHopeStudentGradebookQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
                .Handle(new GetHopeStudentGradebookQuery(200), CancellationToken.None));
    }

    [Fact]
    public async Task StudentDetail_ListsOnlyClassesHopeSchoolMayOpen()
    {
        Arrange();
        _context.Setup(c => c.ImportBatches).Returns(new List<ImportBatch>().BuildMockDbSet().Object);

        var detail = await new GetHopeSchoolStudentDetailQueryHandler(_context.Object, _currentUser.Object)
            .Handle(new GetHopeSchoolStudentDetailQuery(101), CancellationToken.None);

        // Student 101 is also in an archived class (27) and a draft-program class (28).
        var placement = Assert.Single(detail.Placements);
        Assert.Equal(25, placement.ClassId);
    }

    [Fact]
    public async Task StudentTracking_PlacementsAndPlacedFilterIgnoreHiddenClasses()
    {
        Arrange();
        var handler = new GetHopeSchoolStudentsTrackingQueryHandler(_context.Object, _currentUser.Object);

        var all = await handler.Handle(new GetHopeSchoolStudentsTrackingQuery(null, null, null, null, 1, 10), CancellationToken.None);
        var row = Assert.Single(all.Items);
        Assert.Equal(new long[] { 25 }, row.Placements.Select(p => p.ClassId));

        // A Hope student whose only active class is hidden counts as "no current class".
        _context.Setup(c => c.Enrollments).Returns(new List<Enrollment>
        {
            new() { Id = 9, StudentId = 101, ClassId = 28, Status = EnrollmentStatus.Active, EnrolledAt = Joined },
        }.BuildMockDbSet().Object);
        var placed = await handler.Handle(new GetHopeSchoolStudentsTrackingQuery(null, "Placed", null, null, 1, 10), CancellationToken.None);
        var unassigned = await handler.Handle(new GetHopeSchoolStudentsTrackingQuery(null, "Unassigned", null, null, 1, 10), CancellationToken.None);
        Assert.Empty(placed.Items);
        Assert.Single(unassigned.Items);
    }

    [Fact]
    public async Task ClassMaterials_ListsLessonAndClassMaterialsWithSessionRefs()
    {
        Arrange();
        // A second material attached to lesson 3 (later lesson, listed after lesson 1's).
        var sessions = _context.Object.Sessions.ToList();
        var late = new Material { Id = 73, Title = "Late handout", FileType = FileType.Pdf, FileUrl = "materials/late.pdf" };
        var lateLink = new SessionMaterial { SessionId = 3, Session = sessions.Single(s => s.Id == 3), MaterialId = 73, Material = late };
        late.SessionMaterials = new List<SessionMaterial> { lateLink };
        var links = _context.Object.SessionMaterials.ToList();
        links.Add(lateLink);
        _context.Setup(c => c.SessionMaterials).Returns(links.BuildMockDbSet().Object);

        var materials = await new GetHopeClassMaterialsQueryHandler(_context.Object, _currentUser.Object)
            .Handle(new GetHopeClassMaterialsQuery(25), CancellationToken.None);

        Assert.Equal(new long[] { 70, 73, 71 }, materials.Select(m => m.MaterialId)); // class-wide last
        var first = materials[0];
        Assert.Equal("Session", first.Scope);
        Assert.Equal(1, first.SessionId);
        Assert.Equal(1, first.SessionNumber);
        Assert.Equal(new DateOnly(2026, 11, 3), first.SessionDate);
        Assert.Equal(3, materials[1].SessionNumber);
        var shared = materials[2];
        Assert.Equal("Class", shared.Scope);
        Assert.Null(shared.SessionId);
        Assert.Null(shared.SessionNumber);
        Assert.DoesNotContain(materials, m => m.MaterialId == 72); // belongs to another class
    }

    [Fact]
    public async Task ClassAssignments_ListsPublishedAssignmentsWithResults()
    {
        Arrange();

        var assignments = await new GetHopeClassAssignmentsQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
            .Handle(new GetHopeClassAssignmentsQuery(25), CancellationToken.None);

        var assignment = Assert.Single(assignments); // the draft is hidden
        Assert.Equal("Submission", assignment.Kind);
        Assert.Equal(1, assignment.SessionId);
        Assert.Equal(1, assignment.SessionNumber);
        Assert.Equal(1, assignment.SubmittedCount);
        Assert.Equal(2, assignment.StudentCount);
        var graded = assignment.Results.Single(r => r.StudentId == 101);
        Assert.Equal(7, graded.Score);
        Assert.Equal("Good", graded.Feedback);
        Assert.Equal("Missing", assignment.Results.Single(r => r.StudentId == 200).Status);
    }

    [Fact]
    public async Task ClassAssignments_HidesScoreTheStudentCannotSeeYet()
    {
        Arrange();
        _graded.ShowScoreImmediately = false;
        _graded.ShowFeedbackImmediately = false;

        var assignments = await new GetHopeClassAssignmentsQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
            .Handle(new GetHopeClassAssignmentsQuery(25), CancellationToken.None);

        var graded = Assert.Single(assignments).Results.Single(r => r.StudentId == 101);
        Assert.Equal("Graded", graded.Status);
        Assert.Null(graded.Score);
        Assert.Null(graded.Feedback);
    }

    [Theory]
    [InlineData(26)] // no Hope student
    [InlineData(27)] // archived
    [InlineData(99)] // missing
    public async Task ClassLists_NotVisibleClass_IsNotFound(long classId)
    {
        Arrange();

        await Assert.ThrowsAsync<NotFoundException>(() =>
            new GetHopeClassMaterialsQueryHandler(_context.Object, _currentUser.Object)
                .Handle(new GetHopeClassMaterialsQuery(classId), CancellationToken.None));
        await Assert.ThrowsAsync<NotFoundException>(() =>
            new GetHopeClassAssignmentsQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
                .Handle(new GetHopeClassAssignmentsQuery(classId), CancellationToken.None));
    }

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Mentor)]
    public async Task ClassLists_OtherRoles_AreForbidden(UserRole role)
    {
        Arrange(role);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            new GetHopeClassMaterialsQueryHandler(_context.Object, _currentUser.Object)
                .Handle(new GetHopeClassMaterialsQuery(25), CancellationToken.None));
        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            new GetHopeClassAssignmentsQueryHandler(_context.Object, _currentUser.Object, _clock.Object)
                .Handle(new GetHopeClassAssignmentsQuery(25), CancellationToken.None));
    }

    [Fact]
    public async Task Material_OfAnotherClass_IsNotFound()
    {
        Arrange();

        await Assert.ThrowsAsync<NotFoundException>(() =>
            new GetHopeClassMaterialUrlQueryHandler(_context.Object, _currentUser.Object, _storage.Object)
                .Handle(new GetHopeClassMaterialUrlQuery(25, 72, false), CancellationToken.None));
        _storage.VerifyNoOtherCalls();
    }
}
