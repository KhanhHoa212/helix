using ClosedXML.Excel;
using Helix.Application.Features.Users.Queries.GenerateImportTemplate;
using Helix.Application.Features.Users.Queries.ValidateBulkImport;
using Xunit;

namespace Helix.UnitTests.Features.Users;

public class GenerateImportTemplateQueryHandlerTests
{
    private readonly GenerateImportTemplateQueryHandler _handler = new();

    [Theory]
    [InlineData("vi", "Hướng dẫn")]
    [InlineData("en", "Instructions")]
    [InlineData(null, "Instructions")]
    public async Task Handle_PutsGuideSheetFirstAndOpensOnIt(string? language, string guideName)
    {
        var result = await _handler.Handle(new GenerateImportTemplateQuery(Language: language), CancellationToken.None);

        using var workbook = new XLWorkbook(new MemoryStream(result.FileBytes));
        Assert.Equal(new[] { guideName, "Students" }, workbook.Worksheets.Select(sheet => sheet.Name).ToArray());
        Assert.True(workbook.Worksheet(1).TabActive);
        Assert.False(workbook.Worksheet("Students").TabActive);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Handle_WithGuideFirst_TemplateStillParsesStudentsSheet(bool requiresApproval)
    {
        var result = await _handler.Handle(
            new GenerateImportTemplateQuery(requiresApproval, "vi"), CancellationToken.None);

        var (rows, fileError) = StudentImportXlsxParser.Parse(new MemoryStream(result.FileBytes));

        Assert.Null(fileError);
        Assert.NotNull(rows);
        Assert.Equal(2, rows!.Count);
        Assert.Equal("nguyenvana@example.com", rows[0].Email);
    }
}
