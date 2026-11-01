using System.IO.Compression;
using System.Text;
using ClosedXML.Excel;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Dashboard.DTOs;
using Helix.Application.Features.Dashboard.Reports;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Common;
using MockQueryable.Moq;
using Moq;
namespace Helix.UnitTests.Features.Dashboard;

public class MonitoringReportTests
{
    static MonitoringReportData Dataset() => new(Guid.NewGuid(), new("ReportSnapshot", new(2026, 10, 28, 10, 0, 0, DateTimeKind.Utc), new(2026, 10, 1), new(2026, 10, 28), null, null, null, "Asia/Ho_Chi_Minh", "monitoring-v2", true), "students", "en", DateTimeOffset.UtcNow.AddHours(1),
        [new("rows", "Evidence", "Evidence", [new("name", "Name", "Name"), new("count", "Count", "Count", "number"), new("date", "Date", "Date", "datetime")], [["=SUM(1,2)", 4, "2026-10-28T00:30:00Z"]])]);
    [Theory]
    [InlineData("learning", "name")]
    [InlineData("students", "absence")]
    [InlineData("operations", "priority")]
    public void Scope_NormalizationUsesTheActualViewDefault(string view, string expected)
    {
        var value = MonitoringReportCapture.NormalizeScope(new() { PageNumber = 9 }, view);
        Assert.Equal(expected, value.Sort); Assert.Equal(1, value.PageNumber);
        var filtered = MonitoringReportCapture.NormalizeScope(new() { Search = "Foundation", Sort = "name" }, view);
        Assert.Equal("Foundation", filtered.Search); Assert.Equal("name", filtered.Sort);
    }

    [Theory]
    [InlineData("=cmd()")]

    [InlineData(" +1")]
    [InlineData("@SUM(1)")]
    [InlineData("-1+2")]
    [InlineData("\t=1")]
    public void Csv_FormulaLikeUserText_IsEscaped(string value) => Assert.StartsWith("\"'", MonitoringReportFiles.CsvCell(value));
    [Fact]
    public void Localization_TranslatesNewMetricsAndFlags_WithoutChangingAuthoredText()
    {
        var data = Dataset() with { Language = "vi", Tables = [new("rows", "Rows", "Dòng", [new("metric", "Metric", "Chỉ số", "system"), new("flag", "Flag", "Cờ", "system"), new("name", "Name", "Tên")], [["Teaching setup complete", "Yes", "Yes"], ["Upcoming seats", "No", "No"]])] };
        MonitoringReportLocalization.Apply(data);
        Assert.Equal("Lớp đủ cấu hình giảng dạy", data.Tables[0].Rows[0][0]);
        Assert.Equal("Có", data.Tables[0].Rows[0][1]); Assert.Equal("Không", data.Tables[0].Rows[1][1]);
        Assert.Equal("Yes", data.Tables[0].Rows[0][2]); Assert.Equal("No", data.Tables[0].Rows[1][2]);
    }
    [Theory]
    [InlineData("en", "Setup needs review")]
    [InlineData("vi", "Cần rà soát thiết lập")]
    public void Localization_ReportContextTranslatesFiltersButPreservesAuthoredNamesAndSearch(string language, string expected)
    {
        var data = Dataset() with { Language = language, Tables = [new("context", "Scope", "Phạm vi",
            [new("key", "Setting", "Thiết lập"), new("value", "Value", "Giá trị")],
            [["Scope", "Absent"], ["Search", "Absent"], ["Result filter", "MissingSetup"]])] };
        MonitoringReportLocalization.Apply(data);
        Assert.Equal("Absent", data.Tables[0].Rows[0][1]);
        Assert.Equal("Absent", data.Tables[0].Rows[1][1]);
        Assert.Equal(expected, data.Tables[0].Rows[2][1]);
    }

    [Fact]
    public void Files_ShareCapturedCountsAndVietnamTimes_WithoutExecutableFormulas()
    {
        var data = Dataset();
        using var book = new XLWorkbook(new MemoryStream(MonitoringReportFiles.Workbook(data)));
        Assert.False(book.Worksheet(1).Cell(2, 1).HasFormula); Assert.Equal("=SUM(1,2)", book.Worksheet(1).Cell(2, 1).GetString());
        Assert.Equal(4, book.Worksheet(1).Cell(2, 2).GetDouble()); Assert.Equal(7, book.Worksheet(1).Cell(2, 3).GetDateTime().Hour);
        using var zip = new ZipArchive(new MemoryStream(MonitoringReportFiles.CsvArchive(data)));
        using var reader = new StreamReader(zip.GetEntry("rows.csv")!.Open(), Encoding.UTF8);
        var csv = reader.ReadToEnd(); Assert.Contains("'=SUM(1,2)", csv); Assert.Contains("07:30:00 +07:00", csv); Assert.Contains("\"4\"", csv);
    }
    [Fact]
    public async Task Read_RejectsDifferentOwner_AndExpiredCaptureBeforeReadingStorage()
    {
        var db = new Mock<IApplicationDbContext>(); var user = new Mock<ICurrentUserService>(); var storage = new Mock<IFileStorageService>();
        user.SetupGet(x => x.IsAuthenticated).Returns(true); user.SetupGet(x => x.UserId).Returns("1");
        db.SetupGet(x => x.Users).Returns(new List<User> { new() { Id = 1, Role = UserRole.Coordinator, Status = UserStatus.Active } }.BuildMockDbSet().Object);
        var id = Guid.NewGuid(); var row = new MonitoringReport { Id = id, ActorId = 2, Status = "Ready", ExpiresAt = DateTimeOffset.MaxValue };
        db.SetupGet(x => x.MonitoringReports).Returns(new List<MonitoringReport> { row }.BuildMockDbSet().Object);
        var service = new MonitoringReportService(db.Object, user.Object, new FrozenClock(), storage.Object);
        await Assert.ThrowsAsync<NotFoundException>(() => service.Get(id, false, null, 1, 20, default));
        row.ActorId = 1; row.ExpiresAt = DateTimeOffset.MinValue;
        await Assert.ThrowsAsync<ConflictException>(() => service.Download(id, false, "xlsx", default));
        storage.VerifyNoOtherCalls();
    }
}
