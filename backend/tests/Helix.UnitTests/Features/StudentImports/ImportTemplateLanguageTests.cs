using ClosedXML.Excel;
using Helix.Application.Features.StudentImports.Queries.GenerateStudentImportTemplate;
using Helix.Application.Features.Users.Queries.GenerateImportTemplate;
using Helix.Application.Features.Users.Queries.ValidateBulkImport;
using Helix.Domain.Enums;
using MediatR;
using Moq;

namespace Helix.UnitTests.Features.StudentImports;

public class ImportTemplateLanguageTests
{
    [Theory]
    [InlineData(null, false)]
    [InlineData("en", false)]
    [InlineData("vi", true)]
    [InlineData("VI", true)]
    [InlineData("unsupported", false)]
    public async Task Template_LanguageChangesGuideOnly_StillParsesOriginalDataContract(string? language, bool vietnamese)
    {
        var result = await new GenerateImportTemplateQueryHandler()
            .Handle(new(RequiresApproval: true, Language: language), CancellationToken.None);
        using var stream = new MemoryStream(result.FileBytes);
        using var workbook = new XLWorkbook(stream);
        // The guide is the first sheet (named in the template's language); data entry is second.
        Assert.Equal(vietnamese ? "Hướng dẫn" : "Instructions", workbook.Worksheet(1).Name);
        Assert.Equal("Students", workbook.Worksheet(2).Name);
        Assert.Equal("Full Name *", workbook.Worksheet(2).Cell(1, 1).GetString());
        Assert.Equal("Email *", workbook.Worksheet(2).Cell(1, 2).GetString());
        Assert.Equal("Phone", workbook.Worksheet(2).Cell(1, 3).GetString());
        var guide = string.Join("\n", workbook.Worksheet(1).CellsUsed().Select(cell => cell.GetString()));
        Assert.Contains(vietnamese ? "Hướng dẫn mẫu danh sách học viên" : "Student Import Template Instructions", guide);
        Assert.Contains(vietnamese ? "Điều phối viên hoặc Quản trị viên duyệt toàn bộ danh sách" : "Coordinator or Admin approves the entire list", guide);
        Assert.Contains(vietnamese ? "tối đa 20 ký tự" : "Max 20 chars", guide);
        stream.Position = 0;
        var (rows, fileError) = StudentImportXlsxParser.Parse(stream, out var code);
        Assert.Null(fileError);
        Assert.Null(code);
        Assert.Equal(2, rows!.Count);
        Assert.Equal("0901234567", rows[0].Phone);
        Assert.Equal(2, rows[0].RowNumber);
    }

    [Fact]
    public async Task RepresentativeTemplate_PassesLanguageAndApprovalMode_WithoutPersistingData()
    {
        var fixture = new StudentImportTestFixture(UserRole.HopeSchoolRepresentative);
        var sender = new Mock<ISender>();
        var expected = new GenerateImportTemplateResult([1], "application/test", "template.xlsx");
        sender.Setup(service => service.Send(It.Is<GenerateImportTemplateQuery>(query => query.RequiresApproval && query.Language == "vi"), It.IsAny<CancellationToken>()))
            .ReturnsAsync(expected);
        var result = await new GenerateStudentImportTemplateQueryHandler(fixture.Context.Object, fixture.CurrentUser.Object, sender.Object)
            .Handle(new("vi"), CancellationToken.None);
        Assert.Same(expected, result);
        fixture.VerifyNoSave();
    }
}
