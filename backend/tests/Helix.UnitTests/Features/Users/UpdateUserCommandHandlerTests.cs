using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users;
using Helix.Application.Features.Users.Commands.UpdateUser;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Users;

public class UpdateUserCommandHandlerTests
{
    private static readonly DateTimeOffset Stamp = new(2026, 5, 1, 8, 0, 0, TimeSpan.Zero);

    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<ICurrentUserService> _currentUserMock = new();
    private readonly Mock<IDateTimeService> _clockMock = new();

    public UpdateUserCommandHandlerTests()
    {
        _clockMock.Setup(c => c.UtcNow).Returns(new DateTime(2026, 6, 1, 12, 0, 0, DateTimeKind.Utc));
        _contextMock.Setup(c => c.Classes).Returns(new List<Class>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Enrollments).Returns(new List<Enrollment>().BuildMockDbSet().Object);
        // The admin-roster lock runs the guarded save inline in unit tests (no database).
        _contextMock.Setup(c => c.ExecuteWithAdminRosterLockAsync(
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task>, CancellationToken>((operation, token) => operation(token));
    }

    [Fact]
    public async Task Handle_WhenUserDoesNotExist_ThrowsNotFoundException()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object);

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(new UpdateUserCommand(999, "New Name", null, UserRole.Student, UserStatus.Active, Stamp), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenAdminChangesOwnRole_ThrowsConflictException()
    {
        // Arrange
        var user = new User { UpdatedAt = Stamp, Id = 1, FullName = "Admin", Role = UserRole.Admin, Status = UserStatus.Active };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new UpdateUserCommand(1, "Admin Renamed", null, UserRole.Mentor, UserStatus.Active, Stamp), CancellationToken.None));
        Assert.Equal("You cannot change your own role.", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenAdminDeactivatesOwnAccount_ThrowsConflictException()
    {
        // Arrange
        var user = new User { UpdatedAt = Stamp, Id = 1, FullName = "Admin", Role = UserRole.Admin, Status = UserStatus.Active };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new UpdateUserCommand(1, "Admin", null, UserRole.Admin, UserStatus.Inactive, Stamp), CancellationToken.None));
        Assert.Equal("You cannot deactivate your own account.", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenValidUpdate_UpdatesAndReturnsUserDto()
    {
        // Arrange
        var user = new User { UpdatedAt = Stamp, Id = 2, FullName = "Old Name", Phone = "0123", Role = UserRole.Student, Status = UserStatus.Active };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object);

        // Act
        var result = await handler.Handle(
            new UpdateUserCommand(2, "New Name", "0999888777", UserRole.Mentor, UserStatus.Active, Stamp),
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
        var user = new User { UpdatedAt = Stamp, Id = 2, FullName = "Old Name", Phone = "0123", Role = UserRole.Student, Status = UserStatus.Active };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var scope = new AuditScope { Current = new AuditLog() };
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, scope, _clockMock.Object);

        // Act
        await handler.Handle(
            new UpdateUserCommand(2, "New Name", "0999888777", UserRole.Mentor, UserStatus.Inactive, Stamp),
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
        var user = new User { UpdatedAt = Stamp, Id = 1, FullName = "Admin", Role = UserRole.Admin, Status = UserStatus.Active };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object);

        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new UpdateUserCommand(1, "Admin", null, UserRole.Admin, UserStatus.Pending, Stamp), CancellationToken.None));

        Assert.Equal("You cannot change your own account status.", ex.Message);
    }

    [Theory]
    [InlineData(UserStatus.Inactive)]
    [InlineData(UserStatus.Pending)]
    public async Task Handle_WhenChangingAnotherActiveAdminToNonActive_ThrowsConflictException(UserStatus status)
    {
        var user = new User { UpdatedAt = Stamp, Id = 2, FullName = "Only Admin", Role = UserRole.Admin, Status = UserStatus.Active };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object);

        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new UpdateUserCommand(2, "Only Admin", null, UserRole.Admin, status, Stamp), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenActivatingPendingAccountWithoutPassword_ThrowsConflictException()
    {
        var user = new User
        {
            UpdatedAt = Stamp,
            Id = 2,
            FullName = "Invited Student",
            Role = UserRole.Student,
            Status = UserStatus.Pending,
            PasswordHash = null,
            GoogleId = null
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object);

        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new UpdateUserCommand(2, "Invited Student", null, UserRole.Student, UserStatus.Active, Stamp), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenActivatingInactiveAccountWithoutCredentials_ThrowsConflictException()
    {
        var user = new User
        {
            UpdatedAt = Stamp,
            Id = 2,
            FullName = "Invited Student",
            Role = UserRole.Student,
            Status = UserStatus.Inactive,
            PasswordHash = null,
            GoogleId = null,
            ActivationToken = "existing-token",
            ActivationTokenExpiresAt = DateTimeOffset.UtcNow.AddHours(24)
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object);

        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new UpdateUserCommand(2, "Invited Student", null, UserRole.Student, UserStatus.Active, Stamp), CancellationToken.None));

        Assert.Equal(UserStatus.Inactive, user.Status);
        Assert.Equal("existing-token", user.ActivationToken);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenActivatingInactiveGoogleAccountWithoutPassword_Succeeds()
    {
        var user = new User
        {
            UpdatedAt = Stamp,
            Id = 2,
            FullName = "Google Student",
            Role = UserRole.Student,
            Status = UserStatus.Inactive,
            GoogleId = "google-sub-123"
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object);

        var result = await handler.Handle(
            new UpdateUserCommand(2, "Google Student", null, UserRole.Student, UserStatus.Active, Stamp),
            CancellationToken.None);

        Assert.Equal(UserStatus.Active, result.Status);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenDeactivatingActiveUser_RevokesRefreshTokens()
    {
        var user = new User
        {
            UpdatedAt = Stamp,
            Id = 2,
            FullName = "Mentor",
            Role = UserRole.Mentor,
            Status = UserStatus.Active,
            PasswordHash = "hashed-password"
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _contextMock.Setup(c => c.RevokeUserRefreshTokensAsync(
                It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object);

        var result = await handler.Handle(
            new UpdateUserCommand(2, "Mentor", null, UserRole.Mentor, UserStatus.Inactive, Stamp),
            CancellationToken.None);

        Assert.Equal(UserStatus.Inactive, result.Status);
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            2, "compromised", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenStudentWithActiveEnrollmentChangesRole_ThrowsConflictAndSavesNothing()
    {
        // Arrange
        var user = new User { UpdatedAt = Stamp, Id = 2, FullName = "Enrolled", Role = UserRole.Student, Status = UserStatus.Active };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Enrollments).Returns(new List<Enrollment>
        {
            new() { Id = 7, StudentId = 2, Status = EnrollmentStatus.Active, Class = new Class { Status = ClassStatus.InProgress } },
        }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object);

        // Act
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(
            new UpdateUserCommand(2, "Enrolled", null, UserRole.Mentor, UserStatus.Active, Stamp),
            CancellationToken.None));

        // Assert
        Assert.Contains("active class enrollment", ex.Message);
        Assert.Equal(UserRole.Student, user.Role);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenDeactivatingMentorWithUpcomingSession_ThrowsConflictAndSavesNothing()
    {
        // Arrange
        var user = new User { UpdatedAt = Stamp, Id = 2, FullName = "Teaching", Role = UserRole.Mentor, Status = UserStatus.Active, PasswordHash = "x" };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Sessions).Returns(new List<Session>
        {
            new() { Id = 5, MentorId = 2, Status = SessionStatus.Upcoming },
        }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object);

        // Act
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(
            new UpdateUserCommand(2, "Teaching", null, UserRole.Mentor, UserStatus.Inactive, Stamp),
            CancellationToken.None));

        // Assert
        Assert.StartsWith("Cannot deactivate a mentor who is still teaching", ex.Message);
        Assert.Equal(UserStatus.Active, user.Status);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenExpectedUpdatedAtIsStale_ThrowsConflictWithUserChangedCodeAndDoesNotModifyUser()
    {
        // Arrange: another admin deactivated the account after this form was opened.
        var user = new User
        {
            Id = 2,
            FullName = "Old Name",
            Role = UserRole.Student,
            Status = UserStatus.Inactive,
            PasswordHash = "hashed-password",
            UpdatedAt = Stamp.AddMinutes(5)
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object);

        // Act
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(
            new UpdateUserCommand(2, "New Name", null, UserRole.Student, UserStatus.Active, Stamp),
            CancellationToken.None));

        // Assert
        Assert.Equal(UserConflictCodes.Changed, ex.Code);
        Assert.Equal("Old Name", user.FullName);
        Assert.Equal(UserStatus.Inactive, user.Status);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenExpectedUpdatedAtMatches_UpdatesUser()
    {
        // Arrange
        var user = new User { UpdatedAt = Stamp, Id = 2, FullName = "Old Name", Role = UserRole.Student, Status = UserStatus.Active };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        var handler = new UpdateUserCommandHandler(_contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object);

        // Act
        var result = await handler.Handle(
            new UpdateUserCommand(2, "New Name", null, UserRole.Student, UserStatus.Active, Stamp),
            CancellationToken.None);

        // Assert
        Assert.Equal("New Name", result.FullName);
        Assert.Equal("New Name", user.FullName);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenDeactivatingActiveUser_NotifiesDevicesAfterRevocation()
    {
        var user = new User
        {
            UpdatedAt = Stamp, Id = 2, FullName = "Mentor", Role = UserRole.Mentor,
            Status = UserStatus.Active, PasswordHash = "hashed-password"
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _contextMock.Setup(c => c.RevokeUserRefreshTokensAsync(
                It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
        var realtime = new Mock<INotificationRealtimeService>();
        realtime.Setup(r => r.NotifySessionsRevokedAsync(It.IsAny<long>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("hub down"));
        var handler = new UpdateUserCommandHandler(
            _contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object, realtime.Object);

        var result = await handler.Handle(
            new UpdateUserCommand(2, "Mentor", null, UserRole.Mentor, UserStatus.Inactive, Stamp),
            CancellationToken.None);

        Assert.Equal(UserStatus.Inactive, result.Status);
        realtime.Verify(r => r.NotifySessionsRevokedAsync(2, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenSessionsAreNotEnded_DoesNotNotifyDevices()
    {
        var user = new User
        {
            UpdatedAt = Stamp, Id = 2, FullName = "Mentor", Role = UserRole.Mentor,
            Status = UserStatus.Active, PasswordHash = "hashed-password"
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _currentUserMock.Setup(c => c.UserId).Returns("1");
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var realtime = new Mock<INotificationRealtimeService>();
        var handler = new UpdateUserCommandHandler(
            _contextMock.Object, _currentUserMock.Object, Mock.Of<IAuditScope>(), _clockMock.Object, realtime.Object);

        await handler.Handle(
            new UpdateUserCommand(2, "Renamed", null, UserRole.Mentor, UserStatus.Active, Stamp),
            CancellationToken.None);

        realtime.Verify(r => r.NotifySessionsRevokedAsync(It.IsAny<long>(), It.IsAny<CancellationToken>()), Times.Never);
    }
}
