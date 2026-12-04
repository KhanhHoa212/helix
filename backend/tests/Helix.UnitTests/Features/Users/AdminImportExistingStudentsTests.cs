using ClosedXML.Excel;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Notifications;
using Helix.Application.Features.Users.Commands.BulkImportUsers;
using Helix.Application.Features.Users.DTOs;
using Helix.Application.Features.Users.Queries.ValidateBulkImport;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Features.StudentImports;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging;
using Moq;

namespace Helix.UnitTests.Features.Users;

/// <summary>
/// Admin student import into a class: existing student accounts are reused like the Hope School
/// import instead of being rejected as "email already exists".
/// </summary>
public class AdminImportExistingStudentsTests
{
    private const string EnrolledEmailSubjectPart = "đã được xếp vào lớp";

    // ── Validation ────────────────────────────────────────────────────────

    [Fact]
    public async Task Validate_WithClass_ClassifiesNewExistingAlreadyInClassInactiveAndPendingAccounts()
    {
        var fixture = NewFixture();
        fixture.Users.Add(new User { Id = 91, Email = "existing@example.com", Status = UserStatus.Active, Role = UserRole.Student });
        fixture.Users.Add(new User { Id = 92, Email = "member@example.com", Status = UserStatus.Active, Role = UserRole.Student });
        fixture.Users.Add(new User { Id = 93, Email = "inactive@example.com", Status = UserStatus.Inactive, Role = UserRole.Student });
        fixture.Users.Add(new User { Id = 94, Email = "pending@example.com", Status = UserStatus.Pending, Role = UserRole.Student });
        fixture.Enrollments.Add(new Enrollment { Id = 1, StudentId = 92, ClassId = 1, Status = EnrollmentStatus.Active });
        // A dropped enrollment does not count as "already in this class".
        fixture.Enrollments.Add(new Enrollment { Id = 2, StudentId = 91, ClassId = 1, Status = EnrollmentStatus.Dropped });
        using var workbook = Workbook(
            ("New", "new@example.com"),
            ("Existing", "existing@example.com"),
            ("Member", "member@example.com"),
            ("Inactive", "inactive@example.com"),
            ("Pending", "pending@example.com"));

        var result = await new ValidateBulkImportQueryHandler(fixture.Context.Object)
            .Handle(new ValidateBulkImportQuery(workbook, 1), CancellationToken.None);

        Assert.All(result.Rows, row => Assert.True(row.IsValid));
        Assert.Equal(
            [
                ImportAccountStatus.New, ImportAccountStatus.Existing, ImportAccountStatus.AlreadyInClass,
                ImportAccountStatus.Inactive, ImportAccountStatus.Existing
            ],
            result.Rows.Select(row => row.AccountStatus));
    }

    [Fact]
    public async Task Validate_WithClass_RejectsNonStudentAccountAndEmailReservedByPendingHopeImport()
    {
        var fixture = NewFixture();
        fixture.Users.Add(new User { Id = 95, Email = "staff@example.com", Status = UserStatus.Active, Role = UserRole.Coordinator });
        var batch = fixture.AddBatch(ownerId: 42);
        using var workbook = Workbook(
            ("Staff", "staff@example.com"),
            ("Reserved", batch.Rows.Single().Email));

        var result = await new ValidateBulkImportQueryHandler(fixture.Context.Object)
            .Handle(new ValidateBulkImportQuery(workbook, 1), CancellationToken.None);

        Assert.False(result.Rows[0].IsValid);
        Assert.Contains(result.Rows[0].Errors, error => error.Code == "IMPORT_EMAIL_NOT_STUDENT");
        Assert.False(result.Rows[1].IsValid);
        Assert.Contains(result.Rows[1].Errors, error => error.Code == "IMPORT_EMAIL_PENDING");
        Assert.All(result.Rows, row => Assert.Null(row.AccountStatus));
    }

    [Fact]
    public async Task Validate_WithoutClass_KeepsExistingEmailAsError()
    {
        var fixture = NewFixture();
        fixture.Users.Add(new User { Id = 91, Email = "existing@example.com", Status = UserStatus.Active, Role = UserRole.Student });
        using var workbook = Workbook(("Existing", "existing@example.com"), ("New", "new@example.com"));

        var result = await new ValidateBulkImportQueryHandler(fixture.Context.Object)
            .Handle(new ValidateBulkImportQuery(workbook), CancellationToken.None);

        Assert.False(result.Rows[0].IsValid);
        Assert.Contains(result.Rows[0].Errors, error => error.Code == "IMPORT_EMAIL_EXISTS");
        Assert.True(result.Rows[1].IsValid);
        Assert.All(result.Rows, row => Assert.Null(row.AccountStatus));
    }

    // ── Confirm ───────────────────────────────────────────────────────────

    [Fact]
    public async Task Handle_WithClassAndExistingActiveStudent_ReusesAccountEnrollsAndEmailsPlacement()
    {
        var fixture = NewFixture();
        var student = AddStudent(fixture, 91, "existing@example.com", UserStatus.Active, "Old Name", "0900000000");
        var command = Command(1, ("New Name", "existing@example.com", "0911111111"));

        var result = await Handler(fixture).Handle(command, CancellationToken.None);

        Assert.Equal(2, fixture.Users.Count); // actor + the reused account: no new user
        Assert.Equal("New Name", student.FullName);
        Assert.Equal("0900000000", student.Phone); // phone needs a separate approval, Admin import has none
        var enrollment = Assert.Single(fixture.Enrollments);
        Assert.Equal(91, enrollment.StudentId);
        Assert.Equal(1, enrollment.ClassId);
        Assert.Equal(EnrollmentStatus.Active, enrollment.Status);
        var email = Assert.Single(fixture.OutboxJobs);
        Assert.Equal("existing@example.com", email.ToEmail);
        Assert.Contains(EnrolledEmailSubjectPart, email.Subject);
        Assert.Equal(0, result.CreatedCount);
        Assert.Equal(1, result.EnrolledExistingCount);
        Assert.Equal(0, result.SkippedCount);
        Assert.Equal(1, result.EnrolledCount);
        fixture.Publisher.Verify(publisher => publisher.EnqueueMany(
            It.Is<IEnumerable<long>>(ids => ids.SequenceEqual(new long[] { 91 })),
            NotificationType.Enrollment,
            It.IsAny<string>(), It.IsAny<string?>(), "/student/courses"), Times.Once);
        fixture.Context.Verify(context => context.LockUsersAsync(
            It.Is<long[]>(ids => ids.SequenceEqual(new long[] { 91 })), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WithClassAndExistingPendingStudent_ActivatesAccountWithNewActivationEmail()
    {
        var fixture = NewFixture();
        var student = AddStudent(fixture, 91, "pending@example.com", UserStatus.Pending, "Pending Student");
        var command = Command(1, ("Pending Student", "pending@example.com", null));

        var result = await Handler(fixture).Handle(command, CancellationToken.None);

        Assert.Equal(UserStatus.Active, student.Status);
        Assert.NotNull(student.ActivationToken);
        Assert.Equal(StudentImportTestFixture.Now.AddHours(72), student.ActivationTokenExpiresAt);
        var email = Assert.Single(fixture.OutboxJobs);
        OneTimeTokenAssert.EmailCarriesRawTokenFor(student.ActivationToken, email.Body);
        Assert.DoesNotContain(EnrolledEmailSubjectPart, email.Subject);
        Assert.Single(fixture.Enrollments);
        Assert.Equal(1, result.EnrolledExistingCount);
    }

    [Fact]
    public async Task Handle_WithClassAndPreviouslyDroppedStudent_CreatesNewActiveEnrollment()
    {
        var fixture = NewFixture();
        AddStudent(fixture, 91, "dropped@example.com", UserStatus.Active, "Dropped Student");
        fixture.Enrollments.Add(new Enrollment { Id = 5, StudentId = 91, ClassId = 1, Status = EnrollmentStatus.Dropped });

        await Handler(fixture).Handle(Command(1, ("Dropped Student", "dropped@example.com", null)), CancellationToken.None);

        Assert.Equal(2, fixture.Enrollments.Count);
        Assert.Single(fixture.Enrollments, e => e.Status == EnrollmentStatus.Active && e.StudentId == 91);
    }

    [Fact]
    public async Task Handle_WithClassAndNewEmail_StillCreatesActiveAccountAndEnrollment()
    {
        var fixture = NewFixture();

        var result = await Handler(fixture).Handle(Command(1, ("Brand New", "brand.new@example.com", "0901234567")), CancellationToken.None);

        var user = Assert.Single(fixture.Users, u => u.Email == "brand.new@example.com");
        Assert.Equal(UserStatus.Active, user.Status);
        Assert.Equal("0901234567", user.Phone);
        Assert.Equal(user.Id, Assert.Single(fixture.Enrollments).StudentId);
        Assert.Equal(1, result.CreatedCount);
        Assert.Equal(0, result.EnrolledExistingCount);
        fixture.Publisher.Verify(publisher => publisher.EnqueueMany(
            It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationType>(),
            It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string?>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WithClassAndAlreadyInClassOrInactiveStudents_SkipsThemWithoutSeatOrEmail()
    {
        var fixture = NewFixture();
        AddStudent(fixture, 91, "member@example.com", UserStatus.Active, "Member");
        AddStudent(fixture, 92, "inactive@example.com", UserStatus.Inactive, "Inactive");
        fixture.Enrollments.Add(new Enrollment { Id = 1, StudentId = 91, ClassId = 1, Status = EnrollmentStatus.Active });
        var command = Command(
            1,
            ("Member Renamed", "member@example.com", null),
            ("Inactive Renamed", "inactive@example.com", null));

        var result = await Handler(fixture).Handle(command, CancellationToken.None);

        Assert.Single(fixture.Enrollments); // only the pre-existing one
        Assert.Empty(fixture.OutboxJobs);
        Assert.Equal(2, result.SkippedCount);
        Assert.Equal(0, result.CreatedCount);
        Assert.Equal(0, result.EnrolledExistingCount);
        Assert.Equal("Member", fixture.Users.Single(u => u.Id == 91).FullName);
        fixture.Publisher.Verify(publisher => publisher.EnqueueMany(
            It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationType>(),
            It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string?>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WithClass_CapacityCountsOnlyRowsThatGetANewEnrollment()
    {
        var fixture = NewFixture(capacity: 3);
        AddStudent(fixture, 90, "other@example.com", UserStatus.Active, "Other");
        AddStudent(fixture, 91, "member@example.com", UserStatus.Active, "Member");
        MakeActiveMembers(fixture, 90, 91); // 2 of 3 seats taken

        // The member row takes no seat, so one new account fits (2 + 1 = 3).
        var fits = await Handler(fixture).Handle(
            Command(1, ("Member", "member@example.com", null), ("Fresh", "fresh@example.com", null)),
            CancellationToken.None);
        Assert.Equal(1, fits.CreatedCount);
        Assert.Equal(1, fits.SkippedCount);

        // Two seats are needed now but only one is free (3 active, capacity 3 is full).
        var error = await Assert.ThrowsAsync<ValidationException>(() => Handler(fixture).Handle(
            Command(1, ("Fresh Two", "fresh2@example.com", null)), CancellationToken.None));
        Assert.Contains(error.Issues, issue => issue.Code == "CLASS_CAPACITY_EXCEEDED");
    }

    [Fact]
    public async Task Handle_WithClassAndNonStudentEmail_ThrowsConflictWithoutChanges()
    {
        var fixture = NewFixture();
        fixture.Users.Add(new User { Id = 95, Email = "staff@example.com", Status = UserStatus.Active, Role = UserRole.Coordinator });

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(
            Command(1, ("Staff", "staff@example.com", null)), CancellationToken.None));

        Assert.Equal("IMPORT_EMAIL_NOT_STUDENT", error.Code);
        Assert.Empty(fixture.Enrollments);
        Assert.Empty(fixture.OutboxJobs);
    }

    [Fact]
    public async Task Handle_WithoutClassAndExistingEmail_StillThrowsConflict()
    {
        var fixture = NewFixture();
        AddStudent(fixture, 91, "existing@example.com", UserStatus.Active, "Existing");

        await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(
            Command(null, ("Existing", "existing@example.com", null)), CancellationToken.None));

        Assert.Empty(fixture.OutboxJobs);
        Assert.Empty(fixture.Enrollments);
    }

    [Fact]
    public async Task Handle_WithClassAndMixedRows_AuditsCountsWithoutEmailsAndReplaysSameNumbers()
    {
        var fixture = NewFixture();
        AddStudent(fixture, 91, "existing@example.com", UserStatus.Active, "Existing");
        AddStudent(fixture, 92, "member@example.com", UserStatus.Active, "Member");
        fixture.Enrollments.Add(new Enrollment { Id = 1, StudentId = 92, ClassId = 1, Status = EnrollmentStatus.Active });
        var requestId = Guid.NewGuid();
        var rows = new[]
        {
            ("Existing", "existing@example.com", (string?)null),
            ("Member", "member@example.com", null),
            ("Fresh", "fresh@example.com", null)
        };

        var first = await Handler(fixture).Handle(Command(1, requestId, rows), CancellationToken.None);
        var replay = await Handler(fixture).Handle(Command(1, requestId, rows), CancellationToken.None);

        Assert.Equal((1, 1, 1), (first.CreatedCount, first.EnrolledExistingCount, first.SkippedCount));
        Assert.Equal(
            (first.CreatedCount, first.EnrolledExistingCount, first.SkippedCount, first.CreatedUsers.Count),
            (replay.CreatedCount, replay.EnrolledExistingCount, replay.SkippedCount, replay.CreatedUsers.Count));
        Assert.Equal(2, fixture.Enrollments.Count(e => e.Status == EnrollmentStatus.Active && e.StudentId != 92));
        var details = fixture.AuditScope.Current!.Details!;
        Assert.Contains("Accounts: 1 student accounts added", details);
        Assert.Contains("Enrollments: 2 students added", details);
        Assert.Contains("Existing accounts: 1 enrolled, 1 skipped", details);
        Assert.DoesNotContain("@example.com", details);
    }

    // ── Helpers ───────────────────────────────────────────────────────────

    private static StudentImportTestFixture NewFixture(short capacity = 30)
    {
        var fixture = new StudentImportTestFixture(UserRole.Admin);
        fixture.Classes.Single().Capacity = capacity;
        var requests = new List<BulkImportRequest>();
        var requestSet = MockDbSetFactory.Create(requests);
        fixture.Context.SetupGet(context => context.BulkImportRequests).Returns(requestSet.Object);
        fixture.EnrollmentSet.Setup(set => set.AddRange(It.IsAny<IEnumerable<Enrollment>>()))
            .Callback<IEnumerable<Enrollment>>(items =>
            {
                foreach (var enrollment in items.ToList())
                {
                    fixture.Enrollments.Add(enrollment);
                    fixture.Classes.Single().Enrollments.Add(enrollment);
                }
            });
        return fixture;
    }

    private static User AddStudent(
        StudentImportTestFixture fixture, long id, string email, UserStatus status, string name, string? phone = null)
    {
        var user = new User { Id = id, Email = email, FullName = name, Phone = phone, Role = UserRole.Student, Status = status };
        fixture.Users.Add(user);
        return user;
    }

    private static void MakeActiveMembers(StudentImportTestFixture fixture, params long[] studentIds)
    {
        foreach (var studentId in studentIds)
        {
            var enrollment = new Enrollment { StudentId = studentId, ClassId = 1, Status = EnrollmentStatus.Active };
            fixture.Enrollments.Add(enrollment);
            fixture.Classes.Single().Enrollments.Add(enrollment);
        }
    }

    private static BulkImportUsersCommand Command(long? classId, params (string Name, string Email, string? Phone)[] rows) =>
        Command(classId, Guid.NewGuid(), rows);

    private static BulkImportUsersCommand Command(long? classId, Guid requestId, params (string Name, string Email, string? Phone)[] rows) =>
        new(requestId, rows.Select(row => new BulkImportUserRow(row.Name, row.Email, row.Phone)).ToList(), "students.xlsx", classId);

    private static BulkImportUsersCommandHandler Handler(StudentImportTestFixture fixture) => new(
        fixture.Context.Object,
        fixture.CurrentUser.Object,
        fixture.OutboxProcessor.Object,
        fixture.AuditScope,
        fixture.UrlService.Object,
        fixture.Clock.Object,
        fixture.Publisher.Object,
        Mock.Of<ILogger<BulkImportUsersCommandHandler>>());

    private static MemoryStream Workbook(params (string Name, string Email)[] rows)
    {
        using var workbook = new XLWorkbook();
        var sheet = workbook.Worksheets.Add("Students");
        sheet.Cell(1, 1).Value = "Full Name *";
        sheet.Cell(1, 2).Value = "Email *";
        sheet.Cell(1, 3).Value = "Phone";
        for (var index = 0; index < rows.Length; index++)
        {
            sheet.Cell(index + 2, 1).Value = rows[index].Name;
            sheet.Cell(index + 2, 2).Value = rows[index].Email;
        }
        var stream = new MemoryStream();
        workbook.SaveAs(stream);
        stream.Position = 0;
        return stream;
    }
}
