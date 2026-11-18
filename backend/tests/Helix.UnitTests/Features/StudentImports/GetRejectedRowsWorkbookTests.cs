using Helix.Application.Common.Exceptions;
using Helix.Application.Features.StudentImports.Queries.GetRejectedRowsWorkbook;
using Helix.Application.Features.Users.Queries.ValidateBulkImport;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.StudentImports;

public class GetRejectedRowsWorkbookTests
{
    private static GetRejectedRowsWorkbookQueryHandler Handler(StudentImportTestFixture fixture)
        => new(fixture.Context.Object, fixture.CurrentUser.Object);

    private static void AddRow(StudentImportTestFixture fixture, ImportBatch batch, long id, int sourceRow, string name, string email, string? phone, ImportRowReviewStatus status)
    {
        var row = new ImportBatchRow
        {
            Id = id, ImportBatchId = batch.Id, ImportBatch = batch, SourceRowNumber = sourceRow,
            FullName = name, Email = email, Phone = phone, ReviewStatus = status
        };
        batch.Rows.Add(row);
        fixture.Rows.Add(row);
    }

    [Fact]
    public async Task Handle_BatchWithRejectedRows_ReturnsTemplateThatImportsExactlyThoseStudents()
    {
        var fixture = new StudentImportTestFixture();
        var batch = fixture.AddBatch(id: 50, status: ImportBatchStatus.Approved);
        batch.Rows.Single().ReviewStatus = ImportRowReviewStatus.Accepted;
        AddRow(fixture, batch, 501, 5, "Trần Thị Bình", "binh@example.com", "0901234567", ImportRowReviewStatus.Rejected);
        AddRow(fixture, batch, 502, 3, "Lê Văn Cường", "cuong@example.com", "+84912345678", ImportRowReviewStatus.Rejected);
        AddRow(fixture, batch, 503, 4, "Skipped Student", "skip@example.com", null, ImportRowReviewStatus.Skipped);

        var result = await Handler(fixture).Handle(new GetRejectedRowsWorkbookQuery(50), CancellationToken.None);

        Assert.Equal("student_list_50_rejected.xlsx", result.FileName);
        // The file must pass the real import parser unchanged: headers, sheet name and text phones.
        using var stream = new MemoryStream(result.FileBytes);
        var (rows, fileError) = StudentImportXlsxParser.Parse(stream, out _, out _);
        Assert.Null(fileError);
        Assert.NotNull(rows);
        Assert.Equal(["Lê Văn Cường", "Trần Thị Bình"], rows!.Select(r => r.FullName)); // source-row order
        Assert.Equal(["+84912345678", "0901234567"], rows.Select(r => r.Phone));
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_NoRejectedRows_ThrowsConflict()
    {
        var fixture = new StudentImportTestFixture();
        var batch = fixture.AddBatch(id: 51, status: ImportBatchStatus.Approved);
        batch.Rows.Single().ReviewStatus = ImportRowReviewStatus.Accepted;

        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            Handler(fixture).Handle(new GetRejectedRowsWorkbookQuery(51), CancellationToken.None));

        Assert.Equal("IMPORT_NO_REJECTED_ROWS", ex.Code);
    }

    [Fact]
    public async Task Handle_UnknownBatch_ThrowsNotFound()
    {
        var fixture = new StudentImportTestFixture();

        await Assert.ThrowsAsync<NotFoundException>(() =>
            Handler(fixture).Handle(new GetRejectedRowsWorkbookQuery(999), CancellationToken.None));
    }

    [Theory]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    public async Task Handle_RoleWithoutImportAccess_IsForbidden(UserRole role)
    {
        var fixture = new StudentImportTestFixture(role);
        fixture.AddBatch(id: 52, status: ImportBatchStatus.Rejected);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            Handler(fixture).Handle(new GetRejectedRowsWorkbookQuery(52), CancellationToken.None));
    }
}
