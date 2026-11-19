using ClosedXML.Excel;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.StudentImports.Queries.GenerateStudentImportTemplate;
using Helix.Application.Features.StudentImports.Queries.ValidateStudentImport;
using Helix.Application.Features.Users.DTOs;
using Helix.Application.Features.Users.Queries.GenerateImportTemplate;
using Helix.Application.Features.Users.Queries.ValidateBulkImport;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Moq;

namespace Helix.UnitTests.Features.StudentImports;

public class ValidateStudentImportTests
{
    [Fact]
    public async Task Preview_ValidWorkbook_PreservesVietnameseNameLeadingZeroPhoneAndSourceRow()
    {
        var fixture = new StudentImportTestFixture();
        using var workbook = Workbook(("  Nguyễn Văn An  ", " AN@EXAMPLE.COM ", "0901234567"));

        var result = await Handler(fixture).Handle(new(workbook), CancellationToken.None);

        var row = Assert.Single(result.Rows);
        Assert.True(row.IsValid);
        Assert.Equal("Nguyễn Văn An", row.FullName);
        Assert.Equal("an@example.com", row.Email);
        Assert.Equal("0901234567", row.Phone);
        Assert.Equal(2, row.RowNumber);
        Assert.Equal(1, result.ValidCount);
        Assert.Equal(0, result.ErrorCount);
        Assert.Empty(fixture.Batches);
        Assert.Single(fixture.Users);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Preview_EmailReservedInOtherPendingBatch_MarksRowInvalidWithoutLeakingOwner()
    {
        var fixture = new StudentImportTestFixture();
        var batch = fixture.AddBatch(ownerId: 42);
        using var workbook = Workbook(("Student", batch.Rows.Single().Email.ToUpperInvariant(), ""));

        var result = await Handler(fixture).Handle(new(workbook), CancellationToken.None);

        var row = Assert.Single(result.Rows);
        Assert.False(row.IsValid);
        Assert.Contains(row.Errors, error => error.Field == "email" && error.Code == "IMPORT_EMAIL_PENDING");
        Assert.DoesNotContain(row.Errors, error => error.Message.Contains("Other Representative"));
        Assert.Equal(0, result.ValidCount);
        Assert.Equal(1, result.ErrorCount);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Preview_EmailFromRejectedBatch_IsAvailableAgain()
    {
        var fixture = new StudentImportTestFixture();
        var batch = fixture.AddBatch(status: ImportBatchStatus.Rejected);
        using var workbook = Workbook(("Student", batch.Rows.Single().Email, ""));

        var result = await Handler(fixture).Handle(new(workbook), CancellationToken.None);

        Assert.True(Assert.Single(result.Rows).IsValid);
    }

    [Fact]
    public async Task Preview_ExistingAccountAndDuplicateWithinWorkbook_ReportsErrorsWithOriginalRowNumbers()
    {
        var fixture = new StudentImportTestFixture();
        fixture.Users.Add(new User { Id = 90, Email = "registered@example.com", Status = UserStatus.Inactive, Role = UserRole.Student });
        using var workbook = Workbook(
            ("Registered", "registered@example.com", ""),
            ("First", "new@example.com", ""),
            ("Duplicate", " NEW@EXAMPLE.COM ", ""));

        var result = await Handler(fixture).Handle(new(workbook), CancellationToken.None);

        // Inactive user in row 2 is valid to submit (marked Skipped at submit time);
        // only duplicate email in row 4 is a validation error.
        Assert.Equal(2, result.ValidCount);
        Assert.Equal(1, result.ErrorCount);
        Assert.True(result.Rows[0].IsValid);
        Assert.True(result.Rows[1].IsValid);
        Assert.False(result.Rows[2].IsValid);
        Assert.Equal([4], result.Rows.Where(row => !row.IsValid).Select(row => row.RowNumber));
        var duplicate = Assert.Single(result.Rows[2].Errors, error => error.Code == "IMPORT_EMAIL_DUPLICATE");
        Assert.Equal(3, duplicate.Parameters!["row"]);
        Assert.Contains("3", duplicate.Message);
        Assert.Equal("email", duplicate.Field);
    }

    [Fact]
    public async Task Preview_WithClass_ReportsWhatSubmitWillDoForEachAccount()
    {
        var fixture = new StudentImportTestFixture();
        fixture.Users.Add(new User { Id = 90, Email = "inactive@example.com", Status = UserStatus.Inactive, Role = UserRole.Student });
        fixture.Users.Add(new User { Id = 91, Email = "existing@example.com", Status = UserStatus.Active, Role = UserRole.Student });
        fixture.Users.Add(new User { Id = 92, Email = "member@example.com", Status = UserStatus.Active, Role = UserRole.Student });
        fixture.Enrollments.Add(new Enrollment { Id = 1, StudentId = 92, ClassId = 1, Status = EnrollmentStatus.Active });
        // A dropped enrollment does not count as "already in this class".
        fixture.Enrollments.Add(new Enrollment { Id = 2, StudentId = 91, ClassId = 1, Status = EnrollmentStatus.Dropped });
        using var workbook = Workbook(
            ("New Student", "new@example.com", ""),
            ("Existing", "existing@example.com", ""),
            ("Member", "member@example.com", ""),
            ("Inactive", "inactive@example.com", ""));

        var result = await Handler(fixture).Handle(new(workbook, 1), CancellationToken.None);

        Assert.All(result.Rows, row => Assert.True(row.IsValid));
        Assert.Equal(
            [ImportAccountStatus.New, ImportAccountStatus.Existing, ImportAccountStatus.AlreadyInClass, ImportAccountStatus.Inactive],
            result.Rows.Select(row => row.AccountStatus));
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Preview_WithoutClass_DoesNotClaimClassMembership()
    {
        var fixture = new StudentImportTestFixture();
        fixture.Users.Add(new User { Id = 92, Email = "member@example.com", Status = UserStatus.Active, Role = UserRole.Student });
        fixture.Enrollments.Add(new Enrollment { Id = 1, StudentId = 92, ClassId = 1, Status = EnrollmentStatus.Active });
        using var workbook = Workbook(("Member", "member@example.com", ""));

        var result = await Handler(fixture).Handle(new(workbook), CancellationToken.None);

        Assert.Equal(ImportAccountStatus.Existing, Assert.Single(result.Rows).AccountStatus);
    }

    [Theory]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.HopeSchoolRepresentative)]
    public async Task Preview_EmailOfNonStudentAccount_IsInvalid(UserRole role)
    {
        var fixture = new StudentImportTestFixture();
        fixture.Users.Add(new User { Id = 93, Email = "staff@example.com", Status = UserStatus.Active, Role = role });
        using var workbook = Workbook(("Staff", "staff@example.com", ""));

        var result = await Handler(fixture).Handle(new(workbook, 1), CancellationToken.None);

        var row = Assert.Single(result.Rows);
        Assert.False(row.IsValid);
        Assert.Contains(row.Errors, error => error.Code == "IMPORT_EMAIL_NOT_STUDENT");
        Assert.Null(row.AccountStatus);
    }

    [Fact]
    public async Task Preview_OneInvalidRow_ReportsCountsWithoutPersistingAnyStudents()
    {
        var fixture = new StudentImportTestFixture();
        using var workbook = Workbook(("Valid", "valid@example.com", ""), ("", "invalid-email", "wrong"));

        var result = await Handler(fixture).Handle(new(workbook), CancellationToken.None);

        Assert.Equal(2, result.TotalRows);
        Assert.Equal(1, result.ValidCount);
        Assert.Equal(1, result.ErrorCount);
        Assert.Equal(3, result.Rows[1].Errors.Count);
        Assert.Empty(fixture.Batches);
        Assert.Single(fixture.Users);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Preview_CorruptWorkbook_ReturnsFileValidationError()
    {
        var fixture = new StudentImportTestFixture();
        using var workbook = new MemoryStream("not an xlsx file"u8.ToArray());

        var error = await Assert.ThrowsAsync<ValidationException>(() => Handler(fixture).Handle(new(workbook), CancellationToken.None));
        Assert.Equal("IMPORT_FILE_INVALID", Assert.Single(error.Issues).Code);

        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Preview_NoDataRows_ReturnsFileValidationError()
    {
        var fixture = new StudentImportTestFixture();
        using var workbook = Workbook();

        var error = await Assert.ThrowsAsync<ValidationException>(() => Handler(fixture).Handle(new(workbook), CancellationToken.None));
        Assert.Equal("IMPORT_FILE_EMPTY", Assert.Single(error.Issues).Code);
    }

    [Theory]
    [InlineData(UserRole.Admin)]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    public async Task UploadAndTemplate_NonRepresentative_IsDeniedBeforeReadingFile(UserRole role)
    {
        var fixture = new StudentImportTestFixture(role);
        var sender = new Mock<ISender>(MockBehavior.Strict);
        using var stream = new MemoryStream();

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            new ValidateStudentImportQueryHandler(fixture.Context.Object, fixture.CurrentUser.Object, sender.Object)
                .Handle(new(stream), CancellationToken.None));
        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            new GenerateStudentImportTemplateQueryHandler(fixture.Context.Object, fixture.CurrentUser.Object, sender.Object)
                .Handle(new(), CancellationToken.None));

        sender.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task Preview_IncorrectHeader_ReportsOnlySafeColumnMetadataAlongsideLegacyMessage()
    {
        var fixture = new StudentImportTestFixture();
        using var stream = Workbook(("Original Name", "original@example.com", "0901234567"));
        using var workbook = new XLWorkbook(stream);
        workbook.Worksheet("Students").Cell(1, 2).Value = "Original wrong header";
        using var invalid = new MemoryStream();
        workbook.SaveAs(invalid);
        invalid.Position = 0;
        var error = await Assert.ThrowsAsync<ValidationException>(() => Handler(fixture).Handle(new(invalid), CancellationToken.None));
        var issue = Assert.Single(error.Issues);
        Assert.Equal("IMPORT_FILE_HEADERS", issue.Code);
        Assert.Equal(2, issue.Parameters["Column"]);
        Assert.Single(issue.Parameters);
        Assert.Contains("Original wrong header", issue.Message);
        fixture.VerifyNoSave();
    }

    private static ValidateStudentImportQueryHandler Handler(StudentImportTestFixture fixture)
    {
        var sender = new Mock<ISender>();
        var existingValidator = new ValidateBulkImportQueryHandler(fixture.Context.Object);
        sender.Setup(service => service.Send(It.IsAny<ValidateBulkImportQuery>(), It.IsAny<CancellationToken>()))
            .Returns<ValidateBulkImportQuery, CancellationToken>(existingValidator.Handle);
        return new ValidateStudentImportQueryHandler(fixture.Context.Object, fixture.CurrentUser.Object, sender.Object);
    }

    private static MemoryStream Workbook(params (string Name, string Email, string Phone)[] rows)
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
            sheet.Cell(index + 2, 3).Value = rows[index].Phone;
        }
        var stream = new MemoryStream();
        workbook.SaveAs(stream);
        stream.Position = 0;
        return stream;
    }
}
