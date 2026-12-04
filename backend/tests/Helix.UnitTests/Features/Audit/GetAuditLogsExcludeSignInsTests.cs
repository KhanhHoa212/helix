using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Audit.Queries.GetAuditLogs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Audit;

/// <summary>The admin overview feed asks for changes only; the audit page itself keeps every row.</summary>
public class GetAuditLogsExcludeSignInsTests
{
    private static readonly DateTimeOffset BaseDate = new(2026, 9, 13, 12, 0, 0, TimeSpan.Zero);

    private static GetAuditLogsQueryHandler Arrange()
    {
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.AuditLogs).Returns(new List<AuditLog>
        {
            new() { Id = 1, ActorUserId = 1, Action = "User.Created", EntityType = "User", EntityId = "10", CreatedAt = BaseDate.AddHours(-4) },
            new() { Id = 2, Action = "Auth.LoginSucceeded", EntityType = "User", EntityId = "10", CreatedAt = BaseDate.AddHours(-3) },
            new() { Id = 3, Action = "Auth.LoginFailed", EntityType = "User", EntityId = "10", CreatedAt = BaseDate.AddHours(-2) },
            new() { Id = 4, Action = "Auth.RefreshTokenReuse", EntityType = "User", EntityId = "10", CreatedAt = BaseDate.AddHours(-1) },
        }.BuildMockDbSet().Object);
        context.Setup(c => c.Users).Returns(new List<User>
        {
            new() { Id = 1, FullName = "Admin One", Email = "a1@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
        }.BuildMockDbSet().Object);
        return new GetAuditLogsQueryHandler(context.Object);
    }

    [Fact]
    public async Task Handle_ExcludeSignIns_DropsOnlySuccessfulAndFailedSignIns()
    {
        var result = await Arrange().Handle(new GetAuditLogsQuery(PageSize: 10, ExcludeSignIns: true), CancellationToken.None);

        Assert.Equal(2, result.TotalCount);
        Assert.Equal([4, 1], result.Items.Select(i => i.Id));
    }

    [Fact]
    public async Task Handle_ByDefault_KeepsSignIns()
    {
        var result = await Arrange().Handle(new GetAuditLogsQuery(PageSize: 10), CancellationToken.None);

        Assert.Equal(4, result.TotalCount);
    }
}
