using System.Text;
using ClosedXML.Excel;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Audit.DTOs;
using Helix.Application.Features.Audit.Queries.ExportAuditLogs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Audit;

public class ExportAuditLogsQueryHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    private static List<User> Users() =>
    [
        new() { Id = 1, FullName = "Admin One", Email = "a1@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
        new() { Id = 2, FullName = "Mentor Two", Email = "m2@helix.com", Role = UserRole.Mentor, Status = UserStatus.Active },
    ];

    private static List<AuditLog> Logs(DateTimeOffset baseDate) =>
    [
        new() { Id = 1, ActorUserId = 1, Action = "User.Created", EntityType = "User", EntityId = "10", Details = "Email: t@helix.com", CreatedAt = baseDate.AddHours(-5) },
        new() { Id = 2, ActorUserId = 2, Action = "User.StatusChanged", EntityType = "User", EntityId = "10", Details = "Status: Active -> Inactive", CreatedAt = baseDate.AddHours(-3) },
        new() { Id = 3, ActorUserId = 999, Action = "User.Created", EntityType = "User", EntityId = "11", Details = "Note: 'a\"b,c'", CreatedAt = baseDate.AddHours(-1) },
    ];

    private static ICurrentUserService CurrentUser() =>
        Mock.Of<ICurrentUserService>(s =>
            s.UserId == "1" && s.IpAddress == "127.0.0.1" && s.UserAgent == "unit-tests");

    private ExportAuditLogsQueryHandler Arrange(DateTimeOffset baseDate)
    {
        _contextMock.Setup(c => c.AuditLogs).Returns(Logs(baseDate).BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Users).Returns(Users().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        return new ExportAuditLogsQueryHandler(_contextMock.Object, CurrentUser());
    }

    private static string Decode(ExportAuditLogsResult result) =>
        Encoding.UTF8.GetString(result.Content);

    [Fact]
    public async Task Handle_WithActionFilter_ExportsOnlyMatchingRowsWithMetadata()
    {
        // Arrange
        var handler = Arrange(new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero));

        // Act
        var result = await handler.Handle(
            new ExportAuditLogsQuery(Action: "User.StatusChanged"),
            CancellationToken.None);

        // Assert
        Assert.Equal("text/csv; charset=utf-8", result.ContentType);
        Assert.StartsWith("helix_audit_report_", result.FileName);
        Assert.EndsWith(".csv", result.FileName);
        var csv = Decode(result);
        Assert.StartsWith("\uFEFF# BÁO CÁO NHẬT KÝ KIỂM TOÁN HỆ THỐNG HELIX", csv);
        Assert.Contains("# Tổng số bản ghi khớp: 1", csv);
        Assert.Contains("Đổi trạng thái tài khoản", csv);
        Assert.DoesNotContain("Tạo tài khoản", csv);
    }

    [Fact]
    public async Task Handle_Csv_IsAlwaysVietnamese()
    {
        // Arrange
        var handler = Arrange(new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero));

        // Act
        var result = await handler.Handle(new ExportAuditLogsQuery(), CancellationToken.None);

        // Assert: Vietnamese meta lines, column headers and action label; no English left.
        var csv = Decode(result);
        Assert.Contains("# Thời điểm xuất (UTC):", csv);
        Assert.Contains("# Bộ lọc áp dụng: Tất cả thao tác, Tất cả thực thể, Tất cả thời gian", csv);
        Assert.Contains("Mã sự kiện,Thời gian (UTC),Thao tác,Người thực hiện,Đối tượng,Nội dung thay đổi,IP nguồn", csv);
        Assert.Contains("Tạo tài khoản", csv);
        Assert.DoesNotContain("Create account", csv);
        Assert.DoesNotContain("Exported At", csv);
    }

    [Fact]
    public async Task Handle_WithSpecialCharacters_EscapesCsvCorrectly()
    {
        // Arrange
        var handler = Arrange(new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero));

        // Act
        var result = await handler.Handle(new ExportAuditLogsQuery(), CancellationToken.None);

        // Assert: embedded quote is doubled, commas/newlines stay inside quoted fields.
        Assert.Contains("Note: 'a\"\"b,c'", Decode(result));
    }

    [Fact]
    public async Task Handle_WithSearchTermMatchingNothing_ReturnsHeadersOnlyFile()
    {
        // Arrange
        var handler = Arrange(new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero));

        // Act
        var result = await handler.Handle(
            new ExportAuditLogsQuery(SearchTerm: "zzz-no-such-person"),
            CancellationToken.None);

        // Assert
        var csv = Decode(result);
        Assert.Contains("# Tổng số bản ghi khớp: 0", csv);
        Assert.Contains("Mã sự kiện", csv);
        Assert.DoesNotContain("Đổi trạng thái tài khoản", csv);
    }

    [Fact]
    public async Task Handle_WithXlsxFormat_ReturnsFormattedSpreadsheet()
    {
        // Arrange
        var handler = Arrange(new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero));

        // Act
        var result = await handler.Handle(
            new ExportAuditLogsQuery(Format: ExportFormat.Xlsx),
            CancellationToken.None);

        // Assert: real workbook, styled header, preset widths, newest first.
        Assert.Equal(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            result.ContentType);
        Assert.StartsWith("helix_audit_report_", result.FileName);
        Assert.EndsWith(".xlsx", result.FileName);
        using var stream = new MemoryStream(result.Content);
        using var workbook = new XLWorkbook(stream);
        var sheet = workbook.Worksheet("Nhật ký kiểm toán");
        Assert.Equal("Mã sự kiện", sheet.Cell(6, 1).GetString());
        Assert.Equal("IP nguồn", sheet.Cell(6, 7).GetString());
        Assert.True(sheet.Cell(6, 1).Style.Font.Bold);
        Assert.Equal(80, sheet.Column(6).Width);
        Assert.True(sheet.Cell(7, 6).Style.Alignment.WrapText);
        Assert.Equal("Đổi trạng thái tài khoản", sheet.Cell(8, 3).GetString());
        Assert.Equal("#2", sheet.Cell(8, 1).GetString());
    }

    [Fact]
    public async Task Handle_WithValidRequest_PersistsExportTelemetryRow()
    {
        // Arrange
        var baseDate = new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero);
        var logsMock = Logs(baseDate).BuildMockDbSet();
        _contextMock.Setup(c => c.AuditLogs).Returns(logsMock.Object);
        _contextMock.Setup(c => c.Users).Returns(Users().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var handler = new ExportAuditLogsQueryHandler(_contextMock.Object, CurrentUser());

        // Act
        await handler.Handle(new ExportAuditLogsQuery(Action: "User.Created"), CancellationToken.None);

        // Assert: one trail row captures who exported what and how long it took.
        logsMock.Verify(m => m.Add(It.Is<AuditLog>(a =>
            a.Action == "Audit.Exported" &&
            a.EntityType == "AuditExport" &&
            a.ActorUserId == 1 &&
            a.EntityId != null &&
            a.EntityId.StartsWith("helix_audit_report_") &&
            a.IpAddress == "127.0.0.1" &&
            a.Details != null &&
            a.Details.Contains("Exported: 2 audit records") &&
            a.Details.Contains("Format: Csv"))), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WithVietnameseContent_PreservesDiacriticsAsUtf8WithBom()
    {
        // Arrange: multi-byte diacritics + arrow must survive byte encoding.
        var baseDate = new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero);
        var logs = Logs(baseDate);
        logs[0].Details = "FullName: 'Nguyễn Hữu Sơn' → 'Nguyễn Hữu Sơn1234'";
        _contextMock.Setup(c => c.AuditLogs).Returns(logs.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Users).Returns(Users().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var handler = new ExportAuditLogsQueryHandler(_contextMock.Object, CurrentUser());

        // Act
        var result = await handler.Handle(new ExportAuditLogsQuery(), CancellationToken.None);

        // Assert: EF BB BF preamble, then intact Vietnamese text.
        Assert.Equal(new byte[] { 0xEF, 0xBB, 0xBF }, result.Content[..3]);
        Assert.Contains("Nguyễn Hữu Sơn1234", Decode(result));
    }

    [Fact]
    public async Task Handle_WithFormulaLikeNames_NeutralizesCsvInjection()
    {
        // Arrange: attacker-controlled display name starting with a formula trigger.
        var baseDate = new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero);
        var users = Users();
        users[1].FullName = "=HYPERLINK(http://evil)";
        _contextMock.Setup(c => c.AuditLogs).Returns(Logs(baseDate).BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var handler = new ExportAuditLogsQueryHandler(_contextMock.Object, CurrentUser());

        // Act
        var result = await handler.Handle(new ExportAuditLogsQuery(), CancellationToken.None);

        // Assert: trigger is neutralized with a leading quote, normal names untouched.
        var csv = Decode(result);
        Assert.Contains("\"'=HYPERLINK(http://evil) (m2@helix.com)\"", csv);
        Assert.Contains("Admin One (a1@helix.com)", csv);
    }

    [Fact]
    public async Task Handle_WithFormulaLikeNames_StokesXlsxCellsAsPlainText()
    {
        // Arrange: ClosedXML stores strings as text, never evaluates them.
        var baseDate = new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero);
        var users = Users();
        users[1].FullName = "=1+1";
        _contextMock.Setup(c => c.AuditLogs).Returns(Logs(baseDate).BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var handler = new ExportAuditLogsQueryHandler(_contextMock.Object, CurrentUser());

        // Act
        var result = await handler.Handle(
            new ExportAuditLogsQuery(Format: ExportFormat.Xlsx),
            CancellationToken.None);

        // Assert: newest-first puts Id=2 (actor "=1+1") on row 8, read back literally.
        using var stream = new MemoryStream(result.Content);
        using var workbook = new XLWorkbook(stream);
        Assert.Equal("=1+1 (m2@helix.com)", workbook.Worksheet("Nhật ký kiểm toán").Cell(8, 4).GetString());
    }

    [Fact]
    public async Task Handle_WithOverlyBroadSearchTerm_ThrowsValidationException()
    {
        // Arrange: 501 accounts match — over the IN-clause safety bound.
        var baseDate = new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero);
        var users = new List<User>(501);
        for (var i = 0; i < 501; i++)
        {
            users.Add(new User
            {
                Id = 1000 + i,
                FullName = $"Test User {i}",
                Email = $"test.user.{i}@helix.com",
                Role = UserRole.Student,
                Status = UserStatus.Active,
            });
        }
        _contextMock.Setup(c => c.AuditLogs).Returns(Logs(baseDate).BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var handler = new ExportAuditLogsQueryHandler(_contextMock.Object, CurrentUser());

        // Act
        var act = () => handler.Handle(
            new ExportAuditLogsQuery(SearchTerm: "test user"),
            CancellationToken.None);

        // Assert: fail fast instead of silently truncating the match.
        var exception = await Assert.ThrowsAsync<Helix.Application.Common.Exceptions.ValidationException>(act);
        Assert.True(exception.Errors.ContainsKey("SearchTerm"));
    }

    [Fact]
    public async Task Handle_WhenXlsxRowsExceedLowerCap_ThrowsValidationException()
    {
        // Arrange: over the 10k XLSX cap but under the 20k CSV cap.
        var baseDate = new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero);
        var logs = new List<AuditLog>(10001);
        for (var i = 1; i <= 10001; i++)
        {
            logs.Add(new AuditLog
            {
                Id = i,
                ActorUserId = 1,
                Action = "User.Created",
                EntityType = "User",
                EntityId = "10",
                CreatedAt = baseDate,
            });
        }
        _contextMock.Setup(c => c.AuditLogs).Returns(logs.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Users).Returns(Users().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var handler = new ExportAuditLogsQueryHandler(_contextMock.Object, CurrentUser());

        // Act
        var act = () => handler.Handle(
            new ExportAuditLogsQuery(Format: ExportFormat.Xlsx),
            CancellationToken.None);

        // Assert
        var exception = await Assert.ThrowsAsync<Helix.Application.Common.Exceptions.ValidationException>(act);
        Assert.True(exception.Errors.ContainsKey("Export"));
    }

    [Fact]
    public async Task Handle_TwoSequentialExports_BothSucceedAndReleaseGate()
    {
        // Arrange
        var handler = Arrange(new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero));

        // Act
        var first = await handler.Handle(new ExportAuditLogsQuery(), CancellationToken.None);
        var second = await handler.Handle(
            new ExportAuditLogsQuery(Format: ExportFormat.Xlsx),
            CancellationToken.None);

        // Assert: the concurrency gate is always released, never wedged.
        Assert.Contains("# Tổng số bản ghi khớp: 3", Decode(first));
        Assert.EndsWith(".xlsx", second.FileName);
    }

    [Fact]
    public async Task Handle_WhenRowsExceedCap_ThrowsValidationException()
    {
        // Arrange: one row over the export cap.
        var baseDate = new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero);
        var logs = new List<AuditLog>(20001);
        for (var i = 1; i <= 20001; i++)
        {
            logs.Add(new AuditLog
            {
                Id = i,
                ActorUserId = 1,
                Action = "User.Created",
                EntityType = "User",
                EntityId = "10",
                CreatedAt = baseDate,
            });
        }
        _contextMock.Setup(c => c.AuditLogs).Returns(logs.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Users).Returns(Users().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var handler = new ExportAuditLogsQueryHandler(_contextMock.Object, CurrentUser());

        // Act
        var act = () => handler.Handle(new ExportAuditLogsQuery(), CancellationToken.None);

        // Assert
        var exception = await Assert.ThrowsAsync<Helix.Application.Common.Exceptions.ValidationException>(act);
        Assert.True(exception.Errors.ContainsKey("Export"));
    }
}
