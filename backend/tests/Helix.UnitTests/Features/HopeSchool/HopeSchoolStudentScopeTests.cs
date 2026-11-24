using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.HopeSchool.Queries.ExportHopeSchoolStudents;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentDetail;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentsTracking;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolSummary;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.HopeSchool;

using Program = Helix.Domain.Entities.Program;

/// <summary>
/// Who counts as a Hope School student: every non-pending student account (with or without
/// import rows), one entry per student even when imported into several classes.
/// </summary>
public class HopeSchoolStudentScopeTests
{
    private const long RepId = 10;
    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<ICurrentUserService> _currentUser = new();

    private static readonly DateTimeOffset T0 = new(2026, 10, 1, 0, 0, 0, TimeSpan.Zero);

    // 101: new account, accepted. 102: new account, rejected in the same approved batch.
    // 103: existing account matched and accepted, imported again later into a second class.
    // 104: still waiting for review in a pending batch.
    private void Arrange()
    {
        _currentUser.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(c => c.UserId).Returns(RepId.ToString());

        var users = new List<User>
        {
            new() { Id = RepId, FullName = "Rep", Email = "rep@test.com", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active },
            new() { Id = 101, FullName = "Accepted New", Email = "a@test.com", Role = UserRole.Student, Status = UserStatus.Active },
            new() { Id = 102, FullName = "Rejected New", Email = "r@test.com", Role = UserRole.Student, Status = UserStatus.Pending },
            new() { Id = 103, FullName = "Matched Existing", Email = "m@test.com", Role = UserRole.Student, Status = UserStatus.Active },
            new() { Id = 104, FullName = "Awaiting Review", Email = "w@test.com", Role = UserRole.Student, Status = UserStatus.Pending },
        };
        _context.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);

        var first = new ImportBatch { Id = 1, SubmittedById = RepId, Status = ImportBatchStatus.Approved, CreatedAt = T0 };
        var second = new ImportBatch { Id = 2, SubmittedById = 99, Status = ImportBatchStatus.Approved, CreatedAt = T0.AddDays(5) };
        var pending = new ImportBatch { Id = 3, SubmittedById = RepId, Status = ImportBatchStatus.Pending, CreatedAt = T0.AddDays(6) };
        _context.Setup(c => c.ImportBatches).Returns(new List<ImportBatch> { first, second, pending }.BuildMockDbSet().Object);

        var rows = new List<ImportBatchRow>
        {
            new() { Id = 1, ImportBatchId = 1, ImportBatch = first, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted },
            new() { Id = 2, ImportBatchId = 1, ImportBatch = first, CreatedUserId = 102, ReviewStatus = ImportRowReviewStatus.Rejected },
            new() { Id = 3, ImportBatchId = 1, ImportBatch = first, MatchedUserId = 103, ReviewStatus = ImportRowReviewStatus.Accepted },
            new() { Id = 4, ImportBatchId = 2, ImportBatch = second, MatchedUserId = 103, ReviewStatus = ImportRowReviewStatus.Accepted },
            new() { Id = 5, ImportBatchId = 3, ImportBatch = pending, CreatedUserId = 104, ReviewStatus = ImportRowReviewStatus.Pending },
        };
        _context.Setup(c => c.ImportBatchRows).Returns(rows.BuildMockDbSet().Object);

        var program = new Program { Id = 5, Name = "English", Status = ProgramStatus.Active };
        var course = new Course { Id = 15, Name = "Basic", ProgramId = 5, Program = program };
        var classA = new Class { Id = 25, Name = "ENG-A", CourseId = 15, Course = course };
        var classB = new Class { Id = 26, Name = "ENG-B", CourseId = 15, Course = course };
        var enrollments = new List<Enrollment>
        {
            new() { Id = 1, StudentId = 101, ClassId = 25, Class = classA, Status = EnrollmentStatus.Active, EnrolledAt = T0 },
            new() { Id = 2, StudentId = 103, ClassId = 25, Class = classA, Status = EnrollmentStatus.Active, EnrolledAt = T0 },
            new() { Id = 3, StudentId = 103, ClassId = 26, Class = classB, Status = EnrollmentStatus.Active, EnrolledAt = T0.AddDays(5) },
        };
        classA.Enrollments = enrollments.Where(e => e.ClassId == 25).ToList();
        classB.Enrollments = enrollments.Where(e => e.ClassId == 26).ToList();
        course.Classes = new List<Class> { classA, classB };
        program.Courses = new List<Course> { course };
        _context.Setup(c => c.Enrollments).Returns(enrollments.BuildMockDbSet().Object);
        _context.Setup(c => c.Classes).Returns(new List<Class> { classA, classB }.BuildMockDbSet().Object);
        _context.Setup(c => c.Programs).Returns(new List<Program> { program }.BuildMockDbSet().Object);
    }

    [Fact]
    public async Task Tracking_RejectedAndPendingRows_AreExcluded_MatchedAccountsListedOnce()
    {
        Arrange();
        var handler = new GetHopeSchoolStudentsTrackingQueryHandler(_context.Object, _currentUser.Object);

        var result = await handler.Handle(new GetHopeSchoolStudentsTrackingQuery(PageNumber: 1, PageSize: 20), CancellationToken.None);

        Assert.Equal(2, result.TotalCount);
        Assert.Equal(new long[] { 101, 103 }, result.Items.Select(s => s.StudentId).ToArray());

        var matched = result.Items.Single(s => s.StudentId == 103);
        Assert.Equal(2, matched.ImportBatchId); // most recent accepted import
        Assert.Equal(T0.AddDays(5), matched.ImportedAt);
        Assert.Equal(2, matched.Placements.Count); // both classes, one student entry
    }

    // 105: Active student with NO import rows (admin-created or bulk-imported), enrolled in ENG-C.
    // 106: Pending student without rows (invited, not activated). 107: Inactive student, no rows.
    // 108: Active mentor with an accepted row. 109: Active admin, enrolled in ENG-C.
    private void AddStudentsWithoutImportRows()
    {
        var users = _context.Object.Users.ToList();
        users.AddRange(
        [
            new User { Id = 105, FullName = "Admin Created", Email = "ac@test.com", Role = UserRole.Student, Status = UserStatus.Active },
            new User { Id = 106, FullName = "Invited Pending", Email = "ip@test.com", Role = UserRole.Student, Status = UserStatus.Pending },
            new User { Id = 107, FullName = "Inactive Student", Email = "in@test.com", Role = UserRole.Student, Status = UserStatus.Inactive },
            new User { Id = 108, FullName = "Mentor With Row", Email = "mr@test.com", Role = UserRole.Mentor, Status = UserStatus.Active },
            new User { Id = 109, FullName = "Admin Enrolled", Email = "ad@test.com", Role = UserRole.Admin, Status = UserStatus.Active },
        ]);
        _context.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);

        var batch = _context.Object.ImportBatches.First(b => b.Id == 1);
        var rows = _context.Object.ImportBatchRows.ToList();
        rows.Add(new ImportBatchRow { Id = 6, ImportBatchId = 1, ImportBatch = batch, CreatedUserId = 108, ReviewStatus = ImportRowReviewStatus.Accepted });
        _context.Setup(c => c.ImportBatchRows).Returns(rows.BuildMockDbSet().Object);

        var classes = _context.Object.Classes.ToList();
        var course = classes[0].Course;
        var classC = new Class { Id = 27, Name = "ENG-C", CourseId = 15, Course = course };
        var enrollments = _context.Object.Enrollments.ToList();
        enrollments.Add(new Enrollment { Id = 20, StudentId = 105, ClassId = 27, Class = classC, Status = EnrollmentStatus.Active, EnrolledAt = T0 });
        enrollments.Add(new Enrollment { Id = 21, StudentId = 109, ClassId = 27, Class = classC, Status = EnrollmentStatus.Active, EnrolledAt = T0 });
        classC.Enrollments = enrollments.Where(e => e.ClassId == 27).ToList();
        classes.Add(classC);
        course.Classes = classes;
        _context.Setup(c => c.Classes).Returns(classes.BuildMockDbSet().Object);
        _context.Setup(c => c.Enrollments).Returns(enrollments.BuildMockDbSet().Object);
    }

    [Fact]
    public async Task Tracking_ActiveStudentWithNoImportRows_IsListedWithNullLatestList()
    {
        Arrange();
        AddStudentsWithoutImportRows();
        var handler = new GetHopeSchoolStudentsTrackingQueryHandler(_context.Object, _currentUser.Object);

        var result = await handler.Handle(new GetHopeSchoolStudentsTrackingQuery(PageNumber: 1, PageSize: 20), CancellationToken.None);

        // 101, 103 (accepted rows), 105 (no rows) and 107 (inactive, no rows).
        // Not 102/104/106 (pending) and not 108/109 (not students).
        Assert.Equal(4, result.TotalCount);
        Assert.Equal(4, result.Items.Count);
        var adminCreated = result.Items.Single(s => s.StudentId == 105);
        Assert.Null(adminCreated.ImportBatchId);
        Assert.Null(adminCreated.ImportedAt);
        Assert.Equal(27, Assert.Single(adminCreated.Placements).ClassId);
        Assert.NotNull(result.Items.Single(s => s.StudentId == 101).ImportBatchId);
        Assert.Contains(result.Items, s => s.StudentId == 107); // inactive stays included
    }

    [Fact]
    public async Task Summary_ActiveStudentWithNoImportRows_IsCounted_PendingAndNonStudentsAreNot()
    {
        Arrange();
        AddStudentsWithoutImportRows();
        var handler = new GetHopeSchoolSummaryQueryHandler(_context.Object, _currentUser.Object);

        var result = await handler.Handle(new GetHopeSchoolSummaryQuery(), CancellationToken.None);

        Assert.Equal(4, result.TotalStudentsImported); // 101, 103, 105, 107
        Assert.Equal(3, result.ActiveStudentsCount);   // 107 is inactive
        Assert.Equal(3, result.AssignedStudentsCount); // 101, 103, 105
        Assert.Equal(1, result.UnassignedStudentsCount); // 107
        Assert.Equal(1, result.AwaitingReviewStudentsCount); // 104 only
    }

    [Fact]
    public void VisibleClasses_IncludeClassHoldingAStudentWithNoImportRows()
    {
        Arrange();
        AddStudentsWithoutImportRows();

        var visible = Helix.Application.Features.HopeSchool.HopeSchoolClassAccess.VisibleClasses(_context.Object)
            .Select(c => c.Id).ToList();

        Assert.Contains(27L, visible); // 105 is enrolled
    }

    [Fact]
    public void VisibleClasses_ClassHoldingOnlyANonStudent_IsNotVisible()
    {
        Arrange();
        AddStudentsWithoutImportRows();
        // Drop 105 so ENG-C holds only the admin account.
        var enrollments = _context.Object.Enrollments.Where(e => e.StudentId != 105).ToList();
        _context.Setup(c => c.Enrollments).Returns(enrollments.BuildMockDbSet().Object);
        var classes = _context.Object.Classes.ToList();
        classes.Single(c => c.Id == 27).Enrollments = enrollments.Where(e => e.ClassId == 27).ToList();
        _context.Setup(c => c.Classes).Returns(classes.BuildMockDbSet().Object);

        var visible = Helix.Application.Features.HopeSchool.HopeSchoolClassAccess.VisibleClasses(_context.Object)
            .Select(c => c.Id).ToList();

        Assert.DoesNotContain(27L, visible);
    }

    [Theory]
    [InlineData(106)] // pending, no rows
    [InlineData(108)] // mentor with an accepted row
    [InlineData(109)] // admin
    public async Task StudentDetail_PendingOrNonStudent_IsNotFound(long id)
    {
        Arrange();
        AddStudentsWithoutImportRows();
        var handler = new GetHopeSchoolStudentDetailQueryHandler(_context.Object, _currentUser.Object);

        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(new GetHopeSchoolStudentDetailQuery(id), CancellationToken.None));
    }

    [Fact]
    public async Task StudentDetail_StudentWithNoImportRows_ReturnsEmptyImportHistory()
    {
        Arrange();
        AddStudentsWithoutImportRows();
        var handler = new GetHopeSchoolStudentDetailQueryHandler(_context.Object, _currentUser.Object);

        var detail = await handler.Handle(new GetHopeSchoolStudentDetailQuery(105), CancellationToken.None);

        Assert.Equal("Admin Created", detail.FullName);
        Assert.Empty(detail.Imports);
        Assert.Equal(27, Assert.Single(detail.Placements).ClassId);
    }

    [Fact]
    public async Task Export_StudentWithNoImportRows_WritesDashesForLatestListAndSubmittedOn()
    {
        Arrange();
        AddStudentsWithoutImportRows();
        var handler = new ExportHopeSchoolStudentsQueryHandler(_context.Object, _currentUser.Object, Mock.Of<IDateTimeService>());

        var file = await handler.Handle(new ExportHopeSchoolStudentsQuery(SearchTerm: "Admin Created"), CancellationToken.None);

        using var workbook = new ClosedXML.Excel.XLWorkbook(new MemoryStream(file.FileBytes));
        var sheet = workbook.Worksheets.First();
        Assert.Equal(2, sheet.LastRowUsed()!.RowNumber());
        Assert.Equal("Admin Created", sheet.Cell(2, 1).GetString());
        Assert.Equal("—", sheet.Cell(2, 6).GetString());
        Assert.Equal("—", sheet.Cell(2, 7).GetString());
    }

    [Fact]
    public async Task Tracking_UnassignedFilter_DoesNotReturnRejectedStudents()
    {
        Arrange();
        var handler = new GetHopeSchoolStudentsTrackingQueryHandler(_context.Object, _currentUser.Object);

        var result = await handler.Handle(
            new GetHopeSchoolStudentsTrackingQuery(PlacementStatus: "Unassigned", PageNumber: 1, PageSize: 20),
            CancellationToken.None);

        Assert.Equal(0, result.TotalCount);
        Assert.Empty(result.Items);
    }

    [Fact]
    public async Task Summary_CountsAcceptedStudentsOnce_AndReportsAwaitingReview()
    {
        Arrange();
        var handler = new GetHopeSchoolSummaryQueryHandler(_context.Object, _currentUser.Object);

        var result = await handler.Handle(new GetHopeSchoolSummaryQuery(), CancellationToken.None);

        Assert.Equal(2, result.TotalStudentsImported); // 101 and 103; 102 rejected, 104 pending
        Assert.Equal(2, result.ActiveStudentsCount);
        Assert.Equal(2, result.AssignedStudentsCount);
        Assert.Equal(0, result.UnassignedStudentsCount);
        Assert.Equal(1, result.AwaitingReviewStudentsCount); // 104
    }

    [Fact]
    public async Task Summary_ReportsCancelledBatches_SoBatchTotalsAddUp()
    {
        Arrange();
        var batches = new List<ImportBatch>
        {
            new() { Id = 1, Status = ImportBatchStatus.Approved },
            new() { Id = 2, Status = ImportBatchStatus.Pending },
            new() { Id = 3, Status = ImportBatchStatus.Rejected },
            new() { Id = 4, Status = ImportBatchStatus.Cancelled },
            new() { Id = 5, Status = ImportBatchStatus.Cancelled },
        };
        _context.Setup(c => c.ImportBatches).Returns(batches.BuildMockDbSet().Object);
        var handler = new GetHopeSchoolSummaryQueryHandler(_context.Object, _currentUser.Object);

        var result = await handler.Handle(new GetHopeSchoolSummaryQuery(), CancellationToken.None);

        Assert.Equal(5, result.TotalBatchesSubmitted);
        Assert.Equal(2, result.CancelledBatchesCount);
        Assert.Equal(result.TotalBatchesSubmitted,
            result.PendingBatchesCount + result.ApprovedBatchesCount + result.RejectedBatchesCount + result.CancelledBatchesCount);
    }

    [Fact]
    public async Task Tracking_DefaultPageSize_IsTen()
    {
        Arrange();
        var handler = new GetHopeSchoolStudentsTrackingQueryHandler(_context.Object, _currentUser.Object);

        var result = await handler.Handle(new GetHopeSchoolStudentsTrackingQuery(), CancellationToken.None);

        Assert.Equal(10, result.PageSize);
    }

    [Fact]
    public async Task StudentDetail_HopeStudent_ReturnsClassesAndEveryImportNewestFirst()
    {
        Arrange();
        var handler = new GetHopeSchoolStudentDetailQueryHandler(_context.Object, _currentUser.Object);

        var detail = await handler.Handle(new GetHopeSchoolStudentDetailQuery(103), CancellationToken.None);

        Assert.Equal("Matched Existing", detail.FullName);
        Assert.Equal([26L, 25L], detail.Placements.Select(p => p.ClassId)); // newest enrolment first
        Assert.Equal([2L, 1L], detail.Imports.Select(i => i.BatchId));
        Assert.All(detail.Imports, i => Assert.Equal("Accepted", i.ReviewStatus));
    }

    [Theory]
    [InlineData(102)] // rejected row only
    [InlineData(104)] // still pending review
    [InlineData(10)]  // the representative's own account
    public async Task StudentDetail_NotAnAcceptedHopeStudent_IsNotFound(long studentId)
    {
        Arrange();
        var handler = new GetHopeSchoolStudentDetailQueryHandler(_context.Object, _currentUser.Object);

        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(new GetHopeSchoolStudentDetailQuery(studentId), CancellationToken.None));
    }

    [Fact]
    public async Task Export_WritesSameStudentsAsTheList_WithClassesAndTextPhones()
    {
        Arrange();
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 16, 0, 0, 0, DateTimeKind.Utc));
        var handler = new ExportHopeSchoolStudentsQueryHandler(_context.Object, _currentUser.Object, clock.Object);

        var file = await handler.Handle(new ExportHopeSchoolStudentsQuery(Language: "vi"), CancellationToken.None);

        Assert.Equal("hope_school_students_20261116.xlsx", file.FileName);
        using var workbook = new ClosedXML.Excel.XLWorkbook(new MemoryStream(file.FileBytes));
        var sheet = workbook.Worksheets.First();
        Assert.Equal("Họ và tên", sheet.Cell(1, 1).GetString());
        Assert.Equal(3, sheet.LastRowUsed()!.RowNumber()); // header + 101 + 103; rejected/pending excluded
        Assert.Equal("Accepted New", sheet.Cell(2, 1).GetString());
        Assert.Equal("Matched Existing", sheet.Cell(3, 1).GetString());
        Assert.Contains("ENG-A", sheet.Cell(3, 5).GetString());
        Assert.Contains("ENG-B", sheet.Cell(3, 5).GetString());
        Assert.Equal("#2", sheet.Cell(3, 6).GetString()); // latest accepted list
    }

    [Fact]
    public async Task Export_SubmittedOn_IsTheVietnamLocalDate()
    {
        Arrange();
        // 23:30 UTC on 22 Nov is 06:30 on 23 Nov in Vietnam, the date the screen shows.
        _context.Object.ImportBatches.First(b => b.Id == 2).CreatedAt =
            new DateTimeOffset(2026, 11, 22, 23, 30, 0, TimeSpan.Zero);
        var handler = new ExportHopeSchoolStudentsQueryHandler(_context.Object, _currentUser.Object, Mock.Of<IDateTimeService>());

        var file = await handler.Handle(new ExportHopeSchoolStudentsQuery(), CancellationToken.None);

        using var workbook = new ClosedXML.Excel.XLWorkbook(new MemoryStream(file.FileBytes));
        var sheet = workbook.Worksheets.First();
        Assert.Equal("Submitted on", sheet.Cell(1, 7).GetString());
        Assert.Equal("Matched Existing", sheet.Cell(3, 1).GetString());
        Assert.Equal(new DateTime(2026, 11, 23), sheet.Cell(3, 7).GetDateTime());
    }

    [Fact]
    public async Task Export_UnassignedFilter_MatchesTheScreenFilter()
    {
        Arrange();
        var handler = new ExportHopeSchoolStudentsQueryHandler(_context.Object, _currentUser.Object, Mock.Of<IDateTimeService>());

        var file = await handler.Handle(new ExportHopeSchoolStudentsQuery(PlacementStatus: "Unassigned"), CancellationToken.None);

        using var workbook = new ClosedXML.Excel.XLWorkbook(new MemoryStream(file.FileBytes));
        Assert.Equal(1, workbook.Worksheets.First().LastRowUsed()!.RowNumber()); // header only
    }

    [Fact]
    public async Task Export_MoreStudentsThanTheLimit_IsRefusedInsteadOfTruncated()
    {
        Arrange();
        var batch = new ImportBatch { Id = 9, SubmittedById = RepId, Status = ImportBatchStatus.Approved, CreatedAt = T0 };
        var users = _context.Object.Users.ToList();
        var rows = _context.Object.ImportBatchRows.ToList();
        // 101 and 103 are already accepted; add enough to pass the limit by one.
        for (var i = 0; i < ExportHopeSchoolStudentsQueryHandler.MaxRows - 1; i++)
        {
            var id = 10_000 + i;
            users.Add(new User { Id = id, FullName = $"Bulk {i:D5}", Email = $"b{i}@test.com", Role = UserRole.Student, Status = UserStatus.Active });
            rows.Add(new ImportBatchRow { Id = id, ImportBatchId = 9, ImportBatch = batch, CreatedUserId = id, ReviewStatus = ImportRowReviewStatus.Accepted });
        }
        _context.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        _context.Setup(c => c.ImportBatchRows).Returns(rows.BuildMockDbSet().Object);
        var handler = new ExportHopeSchoolStudentsQueryHandler(_context.Object, _currentUser.Object, Mock.Of<IDateTimeService>());

        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new ExportHopeSchoolStudentsQuery(), CancellationToken.None));

        Assert.Equal("HOPE_EXPORT_TOO_LARGE", ex.Code);
    }

    // Student 101 started in ENG-B and was transferred to ENG-A.
    private void AddTransferHistoryFor101()
    {
        var classes = _context.Object.Classes.ToList();
        var classA = classes.Single(c => c.Id == 25);
        var classB = classes.Single(c => c.Id == 26);
        var enrollments = _context.Object.Enrollments.ToList();
        enrollments.Add(new Enrollment
        {
            Id = 9, StudentId = 101, ClassId = 26, Class = classB, Status = EnrollmentStatus.Transferred,
            EnrolledAt = T0.AddDays(-10), UnenrolledAt = T0, TransferredToClassId = 25, TransferredToClass = classA
        });
        _context.Setup(c => c.Enrollments).Returns(enrollments.BuildMockDbSet().Object);
    }

    [Fact]
    public async Task StudentDetail_TransferredStudent_ShowsPastClassAndNewClass()
    {
        Arrange();
        AddTransferHistoryFor101();
        var handler = new GetHopeSchoolStudentDetailQueryHandler(_context.Object, _currentUser.Object);

        var detail = await handler.Handle(new GetHopeSchoolStudentDetailQuery(101), CancellationToken.None);

        var past = Assert.Single(detail.PastPlacements);
        Assert.Equal("ENG-B", past.ClassName);
        Assert.Equal("Transferred", past.Status);
        Assert.Equal("ENG-A", past.TransferredToClassName);
        Assert.Equal(T0, past.EndedAt);
        Assert.Equal(25, Assert.Single(detail.Placements).ClassId); // still shows the current class
    }

    [Fact]
    public async Task Tracking_MovedFilter_ReturnsOnlyStudentsWithTransferOrDrop()
    {
        Arrange();
        AddTransferHistoryFor101();
        var handler = new GetHopeSchoolStudentsTrackingQueryHandler(_context.Object, _currentUser.Object);

        var result = await handler.Handle(
            new GetHopeSchoolStudentsTrackingQuery(PlacementStatus: "Moved", PageNumber: 1, PageSize: 20),
            CancellationToken.None);

        Assert.Equal(101, Assert.Single(result.Items).StudentId);
    }
}
