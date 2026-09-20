using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Audit.Queries.GetAuditLogs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Audit;

public class GetAuditLogsQueryHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    private static List<User> Users() =>
    [
        new() { Id = 1, FullName = "Admin One", Email = "a1@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
        new() { Id = 2, FullName = "Mentor Two", Email = "m2@helix.com", Role = UserRole.Mentor, Status = UserStatus.Active },
    ];

    private static List<AuditLog> Logs(DateTimeOffset baseDate) =>
    [
        new() { Id = 1, ActorUserId = 1, Action = "User.Created", EntityType = "User", EntityId = "10", CreatedAt = baseDate.AddHours(-5) },
        new() { Id = 2, ActorUserId = 2, Action = "User.StatusChanged", EntityType = "User", EntityId = "10", CreatedAt = baseDate.AddHours(-3) },
        // Orphan row: actor deleted or never existed — name must resolve to null, row must survive.
        new() { Id = 3, ActorUserId = 999, Action = "User.Created", EntityType = "User", EntityId = "11", CreatedAt = baseDate.AddHours(-1) },
    ];

    private GetAuditLogsQueryHandler Arrange(DateTimeOffset baseDate)
    {
        _contextMock.Setup(c => c.AuditLogs).Returns(Logs(baseDate).BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Users).Returns(Users().BuildMockDbSet().Object);
        return new GetAuditLogsQueryHandler(_contextMock.Object);
    }

    [Fact]
    public async Task Handle_WithNoFilters_ReturnsNewestFirstWithActorNames()
    {
        // Arrange
        var handler = Arrange(new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero));

        // Act
        var result = await handler.Handle(new GetAuditLogsQuery(PageSize: 10), CancellationToken.None);

        // Assert
        Assert.Equal(3, result.TotalCount);
        Assert.Equal([3, 2, 1], result.Items.Select(i => i.Id));
        Assert.Equal("Mentor Two", result.Items.Single(i => i.Id == 2).ActorName);
        Assert.Null(result.Items.Single(i => i.Id == 3).ActorName);
    }

    [Fact]
    public async Task Handle_WithActorAndActionFilters_FiltersCorrectly()
    {
        // Arrange
        var handler = Arrange(new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero));

        // Act
        var result = await handler.Handle(
            new GetAuditLogsQuery(ActorUserId: 1, Action: "User.Created", PageSize: 10),
            CancellationToken.None);

        // Assert
        Assert.Equal(1, result.TotalCount);
        var item = Assert.Single(result.Items);
        Assert.Equal(1, item.Id);
        Assert.Equal("Admin One", item.ActorName);
    }

    [Fact]
    public async Task Handle_WithDateRange_FiltersByCreatedAt()
    {
        // Arrange
        var baseDate = new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero);
        var handler = Arrange(baseDate);

        // Act
        var result = await handler.Handle(
            new GetAuditLogsQuery(From: baseDate.AddHours(-4), To: baseDate.AddHours(-2), PageSize: 10),
            CancellationToken.None);

        // Assert
        Assert.Equal(1, result.TotalCount);
        Assert.Equal(2, Assert.Single(result.Items).Id);
    }

    [Fact]
    public async Task Handle_WithSecondPage_ReturnsCorrectSlice()
    {
        // Arrange
        var handler = Arrange(new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero));

        // Act
        var result = await handler.Handle(new GetAuditLogsQuery(PageNumber: 2, PageSize: 2), CancellationToken.None);

        // Assert
        Assert.Equal(3, result.TotalCount);
        Assert.Equal(2, result.PageNumber);
        Assert.Equal([1], result.Items.Select(i => i.Id));
    }

    [Fact]
    public async Task Handle_WithUserTargets_ResolvesTargetNamesInOneBatch()
    {
        // Arrange: log #2 targets user #10 "Target Student"; log #3 targets missing user #11.
        var baseDate = new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero);
        var users = Users();
        users.Add(new User { Id = 10, FullName = "Target Student", Email = "t@helix.com", Role = UserRole.Student, Status = UserStatus.Active });
        _contextMock.Setup(c => c.AuditLogs).Returns(Logs(baseDate).BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        var handler = new GetAuditLogsQueryHandler(_contextMock.Object);

        // Act
        var result = await handler.Handle(new GetAuditLogsQuery(PageSize: 10), CancellationToken.None);

        // Assert
        Assert.Equal("Target Student", result.Items.Single(i => i.Id == 2).EntityName);
        Assert.Null(result.Items.Single(i => i.Id == 3).EntityName);
    }

    [Fact]
    public async Task Handle_WhenTrailIsEmpty_ReturnsEmptyPage()
    {
        // Arrange
        _contextMock.Setup(c => c.AuditLogs).Returns(new List<AuditLog>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        var handler = new GetAuditLogsQueryHandler(_contextMock.Object);

        // Act
        var result = await handler.Handle(new GetAuditLogsQuery(), CancellationToken.None);

        // Assert
        Assert.Equal(0, result.TotalCount);
        Assert.Empty(result.Items);
    }

    [Fact]
    public async Task Handle_WithSearchTermMatchingActorName_ReturnsActorLogs()
    {
        // Arrange
        var handler = Arrange(new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero));

        // Act
        var result = await handler.Handle(
            new GetAuditLogsQuery(SearchTerm: "mentor two", PageSize: 10),
            CancellationToken.None);

        // Assert
        Assert.Equal(1, result.TotalCount);
        Assert.Equal(2, Assert.Single(result.Items).Id);
    }

    [Fact]
    public async Task Handle_WithSearchTermMatchingActorEmailCaseInsensitive_ReturnsActorLogs()
    {
        // Arrange
        var handler = Arrange(new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero));

        // Act
        var result = await handler.Handle(
            new GetAuditLogsQuery(SearchTerm: "A1@HELIX.COM", PageSize: 10),
            CancellationToken.None);

        // Assert
        Assert.Equal(1, result.TotalCount);
        Assert.Equal(1, Assert.Single(result.Items).Id);
    }

    [Fact]
    public async Task Handle_WithSearchTermMatchingTargetEmail_ReturnsTargetLogs()
    {
        // Arrange: logs #1 and #2 both target user #10.
        var baseDate = new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero);
        var users = Users();
        users.Add(new User { Id = 10, FullName = "Target Student", Email = "target10@helix.com", Role = UserRole.Student, Status = UserStatus.Active });
        _contextMock.Setup(c => c.AuditLogs).Returns(Logs(baseDate).BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        var handler = new GetAuditLogsQueryHandler(_contextMock.Object);

        // Act
        var result = await handler.Handle(
            new GetAuditLogsQuery(SearchTerm: "target10@helix.com", PageSize: 10),
            CancellationToken.None);

        // Assert
        Assert.Equal(2, result.TotalCount);
        Assert.Equal([2, 1], result.Items.Select(i => i.Id));
    }

    [Fact]
    public async Task Handle_WithSearchTermMatchingNothing_ReturnsEmptyPage()
    {
        // Arrange
        var handler = Arrange(new DateTimeOffset(2026, 9, 13, 12, 0, 0, TimeSpan.Zero));

        // Act
        var result = await handler.Handle(
            new GetAuditLogsQuery(SearchTerm: "zzz-no-such-person", PageSize: 10),
            CancellationToken.None);

        // Assert
        Assert.Equal(0, result.TotalCount);
        Assert.Empty(result.Items);
    }
}
