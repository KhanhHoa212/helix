using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users.Commands.UpdateUser;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Users;

public class UpdateUserCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<ICurrentUserService> _currentUserMock = new();

    [Fact]
    public async Task Handle_WhenUserDoesNotExist_ThrowsNotFoundException()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>());

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(new UpdateUserCommand(999, "New Name", null, UserRole.Student, UserStatus.Active), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenAdminChangesOwnRole_ThrowsConflictException()
    {
        // Arrange
        var user = new User { Id = 1, FullName = "Admin", Role = UserRole.Admin, Status = UserStatus.Active };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>());

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new UpdateUserCommand(1, "Admin Renamed", null, UserRole.Mentor, UserStatus.Active), CancellationToken.None));
        Assert.Equal("You cannot change your own role.", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenAdminDeactivatesOwnAccount_ThrowsConflictException()
    {
        // Arrange
        var user = new User { Id = 1, FullName = "Admin", Role = UserRole.Admin, Status = UserStatus.Active };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>());

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new UpdateUserCommand(1, "Admin", null, UserRole.Admin, UserStatus.Inactive), CancellationToken.None));
        Assert.Equal("You cannot deactivate your own account.", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenValidUpdate_UpdatesAndReturnsUserDto()
    {
        // Arrange
        var user = new User { Id = 2, FullName = "Old Name", Phone = "0123", Role = UserRole.Student, Status = UserStatus.Active };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>());

        // Act
        var result = await handler.Handle(
            new UpdateUserCommand(2, "New Name", "0999888777", UserRole.Mentor, UserStatus.Active),
            CancellationToken.None);

        // Assert
        Assert.Equal("New Name", result.FullName);
        Assert.Equal("0999888777", result.Phone);
        Assert.Equal(UserRole.Mentor, result.Role);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenMultipleFieldsChange_RecordsEveryChangeInAuditScope()
    {
        // Arrange
        var user = new User { Id = 2, FullName = "Old Name", Phone = "0123", Role = UserRole.Student, Status = UserStatus.Active };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var scope = new AuditScope { Current = new AuditLog() };
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, scope);

        // Act
        await handler.Handle(
            new UpdateUserCommand(2, "New Name", "0999888777", UserRole.Mentor, UserStatus.Inactive),
            CancellationToken.None);

        // Assert
        Assert.NotNull(scope.Current);
        Assert.Contains("FullName: 'Old Name' -> 'New Name'", scope.Current.Details);
        Assert.Contains("Phone: '0123' -> '0999888777'", scope.Current.Details);
        Assert.Contains("Role: Student -> Mentor", scope.Current.Details);
        Assert.Contains("Status: Active -> Inactive", scope.Current.Details);
    }

    [Fact]
    public async Task Handle_WhenChangingOwnStatusToPending_ThrowsConflictException()
    {
        var user = new User { Id = 1, FullName = "Admin", Role = UserRole.Admin, Status = UserStatus.Active };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>());

        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new UpdateUserCommand(1, "Admin", null, UserRole.Admin, UserStatus.Pending), CancellationToken.None));

        Assert.Equal("You cannot change your own account status.", ex.Message);
    }

    [Theory]
    [InlineData(UserStatus.Inactive)]
    [InlineData(UserStatus.Pending)]
    public async Task Handle_WhenChangingAnotherActiveAdminToNonActive_ThrowsConflictException(UserStatus status)
    {
        var user = new User { Id = 2, FullName = "Only Admin", Role = UserRole.Admin, Status = UserStatus.Active };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>());

        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new UpdateUserCommand(2, "Only Admin", null, UserRole.Admin, status), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenActivatingPendingAccountWithoutPassword_ThrowsConflictException()
    {
        var user = new User
        {
            Id = 2,
            FullName = "Invited Student",
            Role = UserRole.Student,
            Status = UserStatus.Pending,
            PasswordHash = null,
            GoogleId = null
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>());

        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new UpdateUserCommand(2, "Invited Student", null, UserRole.Student, UserStatus.Active), CancellationToken.None));
    }
}
