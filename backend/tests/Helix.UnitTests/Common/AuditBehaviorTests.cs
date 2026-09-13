using Helix.Application.Common.Behaviors;
using Helix.Application.Common.Security;using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Common;

public class AuditBehaviorTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<ICurrentUserService> _currentUserMock = new();
    private readonly Mock<DbSet<AuditLog>> _auditSetMock;
    private AuditLog? _captured;

    public AuditBehaviorTests()
    {
        _auditSetMock = new List<AuditLog>().BuildMockDbSet();
        _auditSetMock
            .Setup(s => s.Add(It.IsAny<AuditLog>()))
            .Callback<AuditLog>(log => _captured = log);
        _contextMock.Setup(c => c.AuditLogs).Returns(_auditSetMock.Object);
    }

    private sealed record AuditableCommand : IRequest<string>, IAuditableCommand
    {
        public string AuditAction => "User.StatusChanged";
        public string? AuditEntityType => "User";
        public string? AuditEntityId => "42";
        public string? AuditDetails => "Status -> Inactive";
    }

    private sealed record PlainCommand : IRequest<string>;

    private static Task<string> Next(CancellationToken cancellationToken) => Task.FromResult("ok");

    [Fact]
    public async Task Handle_WhenCommandIsAuditable_AddsAuditLogWithActorAndMetadata()
    {
        // Arrange
        _currentUserMock.Setup(c => c.UserId).Returns("7");
        _currentUserMock.Setup(c => c.IpAddress).Returns("192.168.1.10");
        _currentUserMock.Setup(c => c.UserAgent).Returns("TestAgent/1.0");
        var behavior = new AuditBehavior<AuditableCommand, string>(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>());

        // Act
        var result = await behavior.Handle(new AuditableCommand(), Next, CancellationToken.None);

        // Assert
        Assert.Equal("ok", result);
        Assert.NotNull(_captured);
        Assert.Equal("User.StatusChanged", _captured.Action);
        Assert.Equal("User", _captured.EntityType);
        Assert.Equal("42", _captured.EntityId);
        Assert.Equal(7, _captured.ActorUserId);
        Assert.Equal("192.168.1.10", _captured.IpAddress);
        Assert.Equal("TestAgent/1.0", _captured.UserAgent);
        _auditSetMock.Verify(s => s.Add(It.IsAny<AuditLog>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenCommandIsNotAuditable_DoesNotTouchAuditTrail()
    {
        // Arrange
        var behavior = new AuditBehavior<PlainCommand, string>(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>());

        // Act
        var result = await behavior.Handle(new PlainCommand(), Next, CancellationToken.None);

        // Assert
        Assert.Equal("ok", result);
        _auditSetMock.Verify(s => s.Add(It.IsAny<AuditLog>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenUserIdIsNotNumeric_StoresNullActor()
    {
        // Arrange
        _currentUserMock.Setup(c => c.UserId).Returns("not-a-number");
        var behavior = new AuditBehavior<AuditableCommand, string>(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>());

        // Act
        await behavior.Handle(new AuditableCommand(), Next, CancellationToken.None);

        // Assert
        Assert.NotNull(_captured);
        Assert.Null(_captured.ActorUserId);
    }

    [Fact]
    public async Task Handle_WhenMetadataExceedsColumnLimits_TruncatesToMaxLengths()
    {
        // Arrange
        _currentUserMock.Setup(c => c.IpAddress).Returns(new string('9', 100));
        var behavior = new AuditBehavior<OverlongCommand, string>(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>());

        // Act
        await behavior.Handle(new OverlongCommand(), Next, CancellationToken.None);

        // Assert
        Assert.NotNull(_captured);
        Assert.Equal(100, _captured.Action.Length);
        Assert.Equal(45, _captured.IpAddress!.Length);
    }

    private sealed record OverlongCommand : IRequest<string>, IAuditableCommand
    {
        public string AuditAction => new('A', 200);
    }
}
