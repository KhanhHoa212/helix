using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users.Commands.SetUserStatus;
using Helix.Application.Features.Users;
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
    private readonly Mock<IDateTimeService> _clockMock = new();

    private SetUserStatusCommandHandler CreateHandler(string? currentUserId = null, INotificationRealtimeService? realtime = null)
    {
        _currentUserMock.Setup(c => c.UserId).Returns(currentUserId);
        _clockMock.Setup(c => c.UtcNow).Returns(new DateTime(2026, 6, 1, 12, 0, 0, DateTimeKind.Utc));
        _auditScopeMock.SetupProperty(s => s.Current, new AuditLog());
        return new SetUserStatusCommandHandler(
            _contextMock.Object,
            _currentUserMock.Object,
            _auditScopeMock.Object,
            _clockMock.Object,
            realtime);
    }

    private void SetupAcademicLinks(
        List<Class>? classes = null,
        List<Session>? sessions = null,
        List<Enrollment>? enrollments = null)
    {
        _contextMock.Setup(c => c.Classes).Returns((classes ?? []).BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Sessions).Returns((sessions ?? []).BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Enrollments).Returns((enrollments ?? []).BuildMockDbSet().Object);
    }

    private void SetupUsers(List<User> users)
    {
        SetupAcademicLinks();
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        // The admin-roster lock runs the guarded save inline in unit tests (no database).
        _contextMock.Setup(c => c.ExecuteWithAdminRosterLockAsync(
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task>, CancellationToken>((operation, token) => operation(token));
        _contextMock.Setup(c => c.RevokeUserRefreshTokensAsync(
                It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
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
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            2, "compromised", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Once);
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
            PasswordHash = "hashed-password",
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

    [Fact]
    public async Task Handle_ActivatingInactiveAccountWithoutCredentials_ThrowsConflictException()
    {
        var inactiveUser = new User
        {
            Id = 2,
            FullName = "Invited",
            Email = "i@helix.com",
            Role = UserRole.Student,
            Status = UserStatus.Inactive,
            ActivationToken = "existing-token",
            ActivationTokenExpiresAt = DateTimeOffset.UtcNow.AddHours(24)
        };
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
            inactiveUser
        });
        var handler = CreateHandler(currentUserId: "1");

        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new SetUserStatusCommand(2, UserStatus.Active), CancellationToken.None));

        Assert.Equal(UserStatus.Inactive, inactiveUser.Status);
        Assert.Equal("existing-token", inactiveUser.ActivationToken);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_ActivatingInactiveGoogleAccountWithoutPassword_Succeeds()
    {
        var inactiveUser = new User
        {
            Id = 2,
            FullName = "Google Student",
            Email = "google@helix.com",
            Role = UserRole.Student,
            Status = UserStatus.Inactive,
            GoogleId = "google-sub-123"
        };
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
            inactiveUser
        });
        var handler = CreateHandler(currentUserId: "1");

        var result = await handler.Handle(new SetUserStatusCommand(2, UserStatus.Active), CancellationToken.None);

        Assert.Equal(UserStatus.Active, result.Status);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_ActivatingInactiveAccountWithPassword_Succeeds()
    {
        var inactiveUser = new User
        {
            Id = 2,
            FullName = "Student",
            Email = "student@helix.com",
            Role = UserRole.Student,
            Status = UserStatus.Inactive,
            PasswordHash = "hashed-password"
        };
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
            inactiveUser
        });
        var handler = CreateHandler(currentUserId: "1");

        var result = await handler.Handle(new SetUserStatusCommand(2, UserStatus.Active), CancellationToken.None);

        Assert.Equal(UserStatus.Active, result.Status);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    private User ArrangeTarget(UserRole role, UserStatus status = UserStatus.Active)
    {
        var target = new User { Id = 2, FullName = "Target", Email = "t@helix.com", Role = role, Status = status, PasswordHash = "x" };
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
            target,
        });
        return target;
    }

    [Fact]
    public async Task Handle_DeactivatingMentorWithActiveClass_ThrowsConflictAndKeepsSessions()
    {
        // Arrange
        var target = ArrangeTarget(UserRole.Mentor);
        SetupAcademicLinks(classes: [new Class { Id = 21, MentorId = 2, Status = ClassStatus.InProgress }]);
        var handler = CreateHandler(currentUserId: "1");

        // Act
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new SetUserStatusCommand(2, UserStatus.Inactive), CancellationToken.None));

        // Assert
        Assert.StartsWith("Cannot deactivate a mentor who is still teaching", ex.Message);
        Assert.Equal(UserConflictCodes.MentorStillTeaching, ex.Code);
        Assert.Equal(UserStatus.Active, target.Status);
        _contextMock.Verify(c => c.RevokeUserRefreshTokensAsync(
            It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(UserStatus.Active)]
    [InlineData(UserStatus.Pending)]
    public async Task Handle_DeactivatingStudentWithActiveEnrollment_ThrowsConflict(UserStatus currentStatus)
    {
        // Arrange
        ArrangeTarget(UserRole.Student, currentStatus);
        SetupAcademicLinks(enrollments: [new Enrollment { Id = 7, StudentId = 2, Status = EnrollmentStatus.Active, Class = new Class { Status = ClassStatus.InProgress } }]);
        var handler = CreateHandler(currentUserId: "1");

        // Act
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new SetUserStatusCommand(2, UserStatus.Inactive), CancellationToken.None));

        // Assert
        Assert.StartsWith("Cannot deactivate a student with 1 active class enrollment(s)", ex.Message);
    }

    [Fact]
    public async Task Handle_ReactivatingStudentWithActiveEnrollment_IsNotBlocked()
    {
        // Arrange
        var target = ArrangeTarget(UserRole.Student, UserStatus.Inactive);
        SetupAcademicLinks(enrollments: [new Enrollment { Id = 7, StudentId = 2, Status = EnrollmentStatus.Active, Class = new Class { Status = ClassStatus.InProgress } }]);
        var handler = CreateHandler(currentUserId: "1");

        // Act
        await handler.Handle(new SetUserStatusCommand(2, UserStatus.Active), CancellationToken.None);

        // Assert
        Assert.Equal(UserStatus.Active, target.Status);
    }

    [Fact]
    public async Task Handle_DeactivatingMentorWithOnlyFinishedWork_Succeeds()
    {
        // Arrange
        var target = ArrangeTarget(UserRole.Mentor);
        SetupAcademicLinks(
            classes: [new Class { Id = 21, MentorId = 2, Status = ClassStatus.Completed }],
            sessions: [new Session { Id = 5, MentorId = 2, Status = SessionStatus.Done }]);
        var handler = CreateHandler(currentUserId: "1");

        // Act
        await handler.Handle(new SetUserStatusCommand(2, UserStatus.Inactive), CancellationToken.None);

        // Assert
        Assert.Equal(UserStatus.Inactive, target.Status);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Handle_DeactivatingMentor_NotifiesDevicesAndSurvivesRealtimeFailure(bool realtimeThrows)
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
            new() { Id = 2, FullName = "Mentor", Email = "m@helix.com", Role = UserRole.Mentor, Status = UserStatus.Active }
        });
        var realtime = new Mock<INotificationRealtimeService>();
        if (realtimeThrows)
        {
            realtime.Setup(r => r.NotifySessionsRevokedAsync(It.IsAny<long>(), It.IsAny<CancellationToken>()))
                .ThrowsAsync(new InvalidOperationException("hub down"));
        }
        var handler = CreateHandler(currentUserId: "1", realtime.Object);

        // Act
        var result = await handler.Handle(new SetUserStatusCommand(2, UserStatus.Inactive), CancellationToken.None);

        // Assert
        Assert.Equal(UserStatus.Inactive, result.Status);
        realtime.Verify(r => r.NotifySessionsRevokedAsync(2, It.IsAny<CancellationToken>()), Times.Once);
    }
}
