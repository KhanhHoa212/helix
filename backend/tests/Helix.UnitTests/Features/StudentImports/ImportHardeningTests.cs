using System.IO.Compression;
using System.Reflection;
using System.Security.Claims;
using ClosedXML.Excel;
using Helix.API.Controllers;
using Helix.API.Extensions;
using Helix.Application.Features.Users.Queries.ValidateBulkImport;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Xunit;

namespace Helix.UnitTests.Features.StudentImports;

public class StudentImportPackageGuardTests
{
    private static MemoryStream ValidWorkbook(int rows = 3)
    {
        using var workbook = new XLWorkbook();
        var sheet = workbook.AddWorksheet("Students");
        sheet.Cell(1, 1).Value = "Full Name *";
        sheet.Cell(1, 2).Value = "Email *";
        sheet.Cell(1, 3).Value = "Phone";
        for (var i = 0; i < rows; i++)
        {
            sheet.Cell(i + 2, 1).Value = $"Student {i}";
            sheet.Cell(i + 2, 2).Value = $"student{i}@example.com";
        }

        var stream = new MemoryStream();
        workbook.SaveAs(stream);
        stream.Position = 0;
        return stream;
    }

    // A few hundred KB on disk that expands far beyond the ceiling: the shape of a zip bomb.
    private static MemoryStream Bomb(long decompressedBytes)
    {
        var stream = new MemoryStream();
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            var entry = zip.CreateEntry("xl/worksheets/sheet1.xml", CompressionLevel.SmallestSize);
            using var content = entry.Open();
            var zeros = new byte[1024 * 1024];
            for (long written = 0; written < decompressedBytes; written += zeros.Length)
            {
                content.Write(zeros, 0, zeros.Length);
            }
        }

        stream.Position = 0;
        return stream;
    }

    [Fact]
    public void Parse_TemplateWorkbook_PassesTheGuardAndParses()
    {
        using var stream = ValidWorkbook(rows: 500);

        var (rows, error) = StudentImportXlsxParser.Parse(stream, out var code);

        Assert.Null(error);
        Assert.Null(code);
        Assert.Equal(500, rows!.Count);
    }

    [Fact]
    public void Parse_ZipBomb_IsRejectedBeforeTheWorkbookIsLoaded()
    {
        using var stream = Bomb(StudentImportXlsxParser.MaxDecompressedBytes + 10L * 1024 * 1024);
        Assert.True(stream.Length < 5 * 1024 * 1024, "The bomb must fit under the upload limit to be a meaningful test.");

        var (rows, error) = StudentImportXlsxParser.Parse(stream, out var code);

        Assert.Null(rows);
        Assert.NotNull(error);
        Assert.Equal("IMPORT_FILE_INVALID", code);
    }

    [Fact]
    public void Guard_TooManyEntries_IsRejected()
    {
        using var stream = new MemoryStream();
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            for (var i = 0; i <= StudentImportXlsxParser.MaxPackageEntries; i++)
            {
                zip.CreateEntry($"part{i}.xml");
            }
        }
        stream.Position = 0;

        Assert.False(StudentImportXlsxParser.IsWithinPackageLimits(stream));
    }

    [Fact]
    public void Guard_RestoresStreamPosition_ForTheRealParse()
    {
        using var stream = ValidWorkbook();

        Assert.True(StudentImportXlsxParser.IsWithinPackageLimits(stream));
        Assert.Equal(0, stream.Position);
    }

    [Fact]
    public void Guard_NotAZip_DefersToTheWorkbookParser()
    {
        using var stream = new MemoryStream("not an excel file"u8.ToArray());

        Assert.True(StudentImportXlsxParser.IsWithinPackageLimits(stream));
        var (_, _) = StudentImportXlsxParser.Parse(stream, out var code);
        Assert.Equal("IMPORT_FILE_INVALID", code);
    }
}

public class ImportRateLimitTests
{
    private static string? PolicyOf(Type controller, string action) =>
        controller.GetMethod(action, BindingFlags.Instance | BindingFlags.Public)!
            .GetCustomAttribute<EnableRateLimitingAttribute>()?.PolicyName;

    [Theory]
    [InlineData(typeof(StudentImportsController), nameof(StudentImportsController.DownloadTemplate), RateLimitingPolicies.ImportFile)]
    [InlineData(typeof(StudentImportsController), nameof(StudentImportsController.ValidateFile), RateLimitingPolicies.ImportFile)]
    [InlineData(typeof(StudentImportsController), nameof(StudentImportsController.DownloadRejectedRows), RateLimitingPolicies.ImportFile)]
    [InlineData(typeof(StudentImportsController), nameof(StudentImportsController.Submit), RateLimitingPolicies.ImportWrite)]
    [InlineData(typeof(StudentImportsController), nameof(StudentImportsController.Review), RateLimitingPolicies.ImportWrite)]
    [InlineData(typeof(StudentImportsController), nameof(StudentImportsController.Cancel), RateLimitingPolicies.ImportWrite)]
    [InlineData(typeof(UsersController), nameof(UsersController.DownloadImportTemplate), RateLimitingPolicies.ImportFile)]
    [InlineData(typeof(UsersController), nameof(UsersController.ValidateImportFile), RateLimitingPolicies.ImportFile)]
    [InlineData(typeof(UsersController), nameof(UsersController.ConfirmImport), RateLimitingPolicies.ImportWrite)]
    public void ImportEndpoints_AreRateLimited(Type controller, string action, string expectedPolicy) =>
        Assert.Equal(expectedPolicy, PolicyOf(controller, action));

    [Fact]
    public void ReadOnlyBatchQueries_StayUnlimited() =>
        Assert.Null(PolicyOf(typeof(StudentImportsController), nameof(StudentImportsController.GetBatches)));

    private static HttpContext As(string? userId)
    {
        var context = new DefaultHttpContext();
        if (userId is not null)
        {
            context.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, userId)], "test"));
        }
        context.Connection.RemoteIpAddress = System.Net.IPAddress.Parse("10.0.0.5");
        return context;
    }

    [Fact]
    public void UserPartition_IsPerUser_SoOneSchoolNatDoesNotShareABudget()
    {
        var first = RateLimitingExtensions.CreateUserPartition(As("11"), "import_write", 10, 60, 3);
        var second = RateLimitingExtensions.CreateUserPartition(As("12"), "import_write", 10, 60, 3);
        var anonymous = RateLimitingExtensions.CreateUserPartition(As(null), "import_write", 10, 60, 3);

        Assert.Equal("import_write_user:11", first.PartitionKey);
        Assert.Equal("import_write_user:12", second.PartitionKey);
        Assert.Equal("import_write_ip:10.0.0.5", anonymous.PartitionKey);
    }
}
