using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users.Commands.ChangeUserRole;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Users;

public class ChangeUserRoleCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<ICurrentUserService> _currentUserMock = new();
    private readonly Mock<IAuditScope> _auditScopeMock = new();

    private ChangeUserRoleCommandHandler CreateHandler(string? currentUserId = null)
    {
        _currentUserMock.Setup(c => c.UserId).Returns(currentUserId);
        _auditScopeMock.SetupProperty(s => s.Current, new AuditLog());
        return new ChangeUserRoleCommandHandler(_contextMock.Object, _currentUserMock.Object, _auditScopeMock.Object);
    }

    private void SetupUsers(List<User> users)
    {
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        // The admin-roster lock runs the guarded save inline in unit tests (no database).
        _contextMock.Setup(c => c.ExecuteWithAdminRosterLockAsync(
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task>, CancellationToken>((operation, token) => operation(token));
    }

    [Fact]
    public async Task Handle_PromotingMentorToCoordinator_Succeeds()
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
            new() { Id = 2, FullName = "Mentor", Email = "m@helix.com", Role = UserRole.Mentor, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "1");

        // Act
        var result = await handler.Handle(new ChangeUserRoleCommand(2, UserRole.Coordinator), CancellationToken.None);

        // Assert
        Assert.Equal(UserRole.Coordinator, result.Role);
    }

    [Fact]
    public async Task Handle_WhenRoleUnchanged_ReturnsDtoWithoutSaving()
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "1");

        // Act — assigning yourself the role you already have is a no-op, not a conflict.
        var result = await handler.Handle(new ChangeUserRoleCommand(1, UserRole.Admin), CancellationToken.None);

        // Assert
        Assert.Equal(UserRole.Admin, result.Role);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_ChangingOwnRole_ThrowsConflictException()
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "1");

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new ChangeUserRoleCommand(1, UserRole.Mentor), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_DemotingLastActiveAdmin_ThrowsConflictException()
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Only Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "2");

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new ChangeUserRoleCommand(1, UserRole.Mentor), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenRoleChanges_RecordsOldToNewRoleInAuditScope()
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
            new() { Id = 2, FullName = "Mentor", Email = "m@helix.com", Role = UserRole.Mentor, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "1");

        // Act
        await handler.Handle(new ChangeUserRoleCommand(2, UserRole.Coordinator), CancellationToken.None);

        // Assert
        Assert.Equal("Role: Mentor -> Coordinator", _auditScopeMock.Object.Current!.Details);
    }
}
