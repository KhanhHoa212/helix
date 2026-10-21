using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users.Commands.SetUserStatus;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Users;

public class SetUserStatusCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<ICurrentUserService> _currentUserMock = new();
    private readonly Mock<IAuditScope> _auditScopeMock = new();

    private SetUserStatusCommandHandler CreateHandler(string? currentUserId = null)
    {
        _currentUserMock.Setup(c => c.UserId).Returns(currentUserId);
        _auditScopeMock.SetupProperty(s => s.Current, new AuditLog());
        return new SetUserStatusCommandHandler(_contextMock.Object, _currentUserMock.Object, _auditScopeMock.Object);
    }

    private void SetupUsers(List<User> users)
    {
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
    }

    [Fact]
    public async Task Handle_DeactivatingMentor_Succeeds()
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
            new() { Id = 2, FullName = "Mentor", Email = "m@helix.com", Role = UserRole.Mentor, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "1");

        // Act
        var result = await handler.Handle(new SetUserStatusCommand(2, UserStatus.Inactive), CancellationToken.None);

        // Assert
        Assert.Equal(UserStatus.Inactive, result.Status);
    }

    [Fact]
    public async Task Handle_DeactivatingSelf_ThrowsConflictException()
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "1");

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new SetUserStatusCommand(1, UserStatus.Inactive), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_DeactivatingLastActiveAdmin_ThrowsConflictException()
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Only Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "2");

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new SetUserStatusCommand(1, UserStatus.Inactive), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenStatusUnchanged_ReturnsDtoWithoutSaving()
    {
        // Arrange — re-deactivating the already-inactive sole admin must not trip the last-admin guard.
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Only Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Inactive }
        });
        var handler = CreateHandler(currentUserId: "2");

        // Act
        var result = await handler.Handle(new SetUserStatusCommand(1, UserStatus.Inactive), CancellationToken.None);

        // Assert
        Assert.Equal(UserStatus.Inactive, result.Status);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenUserMissing_ThrowsNotFoundException()
    {
        // Arrange
        SetupUsers(new List<User>());
        var handler = CreateHandler(currentUserId: "1");

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(new SetUserStatusCommand(999, UserStatus.Inactive), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenStatusChanges_RecordsOldToNewStatusInAuditScope()
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
            new() { Id = 2, FullName = "Mentor", Email = "m@helix.com", Role = UserRole.Mentor, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "1");

        // Act
        await handler.Handle(new SetUserStatusCommand(2, UserStatus.Inactive), CancellationToken.None);

        // Assert
        Assert.Equal("Status: Active -> Inactive", _auditScopeMock.Object.Current!.Details);
    }

    [Fact]
    public async Task Handle_ActivatingUser_ClearsLockoutStateAndFailedLoginAttempts()
    {
        // Arrange
        var lockedUser = new User
        {
            Id = 2,
            FullName = "Student",
            Email = "student@helix.com",
            Role = UserRole.Student,
            Status = UserStatus.Inactive,
            FailedLoginAttempts = 5,
            LockoutEnd = DateTimeOffset.UtcNow.AddMinutes(25)
        };

        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
            lockedUser
        });
        var handler = CreateHandler(currentUserId: "1");

        // Act
        var result = await handler.Handle(new SetUserStatusCommand(2, UserStatus.Active), CancellationToken.None);

        // Assert
        Assert.Equal(UserStatus.Active, result.Status);
        Assert.Equal(0, lockedUser.FailedLoginAttempts);
        Assert.Null(lockedUser.LockoutEnd);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_ChangingOwnStatusToPending_ThrowsConflictException()
    {
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "1");

        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new SetUserStatusCommand(1, UserStatus.Pending), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_ActivatingPendingAccountWithoutPassword_ThrowsConflictException()
    {
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
            new() { Id = 2, FullName = "Invited", Email = "i@helix.com", Role = UserRole.Student, Status = UserStatus.Pending }
        });
        var handler = CreateHandler(currentUserId: "1");

        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new SetUserStatusCommand(2, UserStatus.Active), CancellationToken.None));
    }
}
