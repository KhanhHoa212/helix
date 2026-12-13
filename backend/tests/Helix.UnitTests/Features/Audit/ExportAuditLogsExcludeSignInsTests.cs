using System.Text;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Audit.Queries.ExportAuditLogs;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Audit;

public class ExportAuditLogsExcludeSignInsTests
{
    [Theory]
    [InlineData(true, 1)]
    [InlineData(false, 3)]
    public async Task Export_ExcludeSignIns_OmitsLoginRows(bool exclude, int expectedRows)
    {
        var baseDate = new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero);
        var context = new Mock<IApplicationDbContext>();
        var logs = new List<AuditLog>
        {
            new() { Id = 1, Action = "Auth.LoginSucceeded", EntityType = "User", EntityId = "1", CreatedAt = baseDate.AddHours(-3) },
            new() { Id = 2, Action = "Auth.LoginFailed", EntityType = "User", EntityId = "1", CreatedAt = baseDate.AddHours(-2) },
            new() { Id = 3, Action = "User.Updated", EntityType = "User", EntityId = "1", CreatedAt = baseDate.AddHours(-1) },
        };
        var added = new List<AuditLog>();
        var set = logs.BuildMockDbSet();
        set.Setup(d => d.Add(It.IsAny<AuditLog>())).Callback<AuditLog>(added.Add);
        context.Setup(c => c.AuditLogs).Returns(set.Object);
        context.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var handler = new ExportAuditLogsQueryHandler(context.Object,
            Mock.Of<ICurrentUserService>(s => s.UserId == "1"));

        var result = await handler.Handle(new ExportAuditLogsQuery(ExcludeSignIns: exclude), CancellationToken.None);

        Assert.Contains($"# Tổng số bản ghi khớp: {expectedRows}", Encoding.UTF8.GetString(result.Content));
        var exported = Assert.Single(added, l => l.Action == "Audit.Exported");
        Assert.Equal(exclude, exported.Details!.Contains("Ẩn đăng nhập"));
    }
}
