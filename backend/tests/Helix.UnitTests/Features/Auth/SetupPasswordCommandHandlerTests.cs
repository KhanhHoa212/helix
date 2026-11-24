using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Auth.Commands.SetupPassword;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.Extensions.Logging;
using MockQueryable.Moq;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.Auth;

public class SetupPasswordCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<IIdentityService> _identityMock = new();
    private readonly Mock<IDateTimeService> _clockMock = new();
    private readonly Mock<IAppNotificationPublisher> _publisherMock = new();
    private readonly Mock<ICurrentUserService> _currentUserMock = new();
    private readonly List<AuditLog> _auditLogs = new();
    private readonly SetupPasswordCommandHandler _handler;

    public SetupPasswordCommandHandlerTests()
    {
        _clockMock.Setup(c => c.UtcNow).Returns(DateTime.UtcNow);
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("HASHED_PW");
        _contextMock.Setup(c => c.Notifications).Returns(new List<Notification>().BuildMockDbSet().Object);
        var auditSet = _auditLogs.BuildMockDbSet();
        auditSet.Setup(s => s.Add(It.IsAny<AuditLog>()))
            .Callback<AuditLog>(_auditLogs.Add)
            .Returns((AuditLog _) => null!);
        _contextMock.Setup(c => c.AuditLogs).Returns(auditSet.Object);
        _currentUserMock.SetupGet(u => u.IpAddress).Returns("192.0.2.9");

        _publisherMock.Setup(p => p.Enqueue(
                It.IsAny<long>(),
                It.IsAny<NotificationType>(),
                It.IsAny<string>(),
                It.IsAny<string>(),
                It.IsAny<string?>()))
            .Callback<long, NotificationType, string, string, string?>((userId, type, title, content, link) =>
            {
                _contextMock.Object.Notifications.Add(new Notification
                {
                    UserId = userId,
                    Type = type,
                    Title = title,
                    Content = content,
                    LinkUrl = link,
                    IsRead = false
                });
            });

        _handler = new SetupPasswordCommandHandler(
            _contextMock.Object,
            _identityMock.Object,
            _clockMock.Object,
            _currentUserMock.Object,
            Mock.Of<ILogger<SetupPasswordCommandHandler>>(),
            _publisherMock.Object);
    }

    [Fact]
    public async Task Handle_WithValidToken_ActivatesUserAndSetsPassword()
    {
        // Arrange
        var user = new User
        {
            Id = 1,
            Email = "student@helix.local",
            Status = UserStatus.Pending,
            ActivationToken = OneTimeToken.Hash("valid_token"),
            ActivationTokenExpiresAt = DateTimeOffset.UtcNow.AddHours(24)
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _contextMock.Setup(c => c.ConsumeActivationTokenAsync(
                OneTimeToken.Hash("valid_token"), "HASHED_PW", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        var command = new SetupPasswordCommand("valid_token", "MyNewPassword123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert — password, activation and token consumption happen inside the atomic
        // conditional UPDATE (single-use gate, BR-03).
        Assert.True(result.Success);
        _contextMock.Verify(c => c.ConsumeActivationTokenAsync(
            OneTimeToken.Hash("valid_token"), "HASHED_PW", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Once);

        // The audit row commits in the same save as the welcome notification.
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        var row = Assert.Single(_auditLogs);
        Assert.Equal("Account.Activated", row.Action);
        Assert.Equal(1, row.ActorUserId);
        Assert.Equal("User", row.EntityType);
        Assert.Equal("1", row.EntityId);
        Assert.Equal("192.0.2.9", row.IpAddress);
    }

    [Fact]
    public async Task Handle_WhenIpAndUserAgentExceedColumnLimits_TruncatesThemAndStillActivatesWithOneSave()
    {
        // Arrange — a client fully controls the User-Agent; an over-long value must not fail the save.
        _currentUserMock.SetupGet(u => u.IpAddress).Returns(new string('1', 60));
        _currentUserMock.SetupGet(u => u.UserAgent).Returns(new string('u', 600));
        var user = new User
        {
            Id = 8,
            Email = "long@helix.local",
            Status = UserStatus.Pending,
            ActivationToken = OneTimeToken.Hash("long_token"),
            ActivationTokenExpiresAt = DateTimeOffset.UtcNow.AddHours(24)
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _contextMock.Setup(c => c.ConsumeActivationTokenAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        // Act
        var result = await _handler.Handle(new SetupPasswordCommand("long_token", "MyNewPassword123!"), CancellationToken.None);

        // Assert
        Assert.True(result.Success);
        var row = Assert.Single(_auditLogs);
        Assert.Equal(45, row.IpAddress!.Length);
        Assert.Equal(500, row.UserAgent!.Length);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenAtomicConsumeLosesRace_ReturnsFailureWithoutWelcomeNotification()
    {
        // Arrange — a concurrent submission consumed the activation token first; the
        // conditional UPDATE matches 0 rows, so the loser must not activate or notify.
        var user = new User
        {
            Id = 4,
            FullName = "Raced Student",
            Email = "raced@helix.local",
            Role = UserRole.Student,
            Status = UserStatus.Pending,
            ActivationToken = OneTimeToken.Hash("raced_token"),
            ActivationTokenExpiresAt = DateTimeOffset.UtcNow.AddHours(24)
        };
        var notifications = new List<Notification>();
        var notifDbSetMock = notifications.BuildMockDbSet();
        notifDbSetMock.Setup(d => d.Add(It.IsAny<Notification>()))
            .Callback<Notification>(n => notifications.Add(n));

        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Notifications).Returns(notifDbSetMock.Object);
        _contextMock.Setup(c => c.ConsumeActivationTokenAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(false);

        var command = new SetupPasswordCommand("raced_token", "MyNewPassword123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.False(result.Success);
        Assert.Contains("Invalid or expired", result.Message);
        Assert.Empty(notifications);
        Assert.Empty(_auditLogs);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WithValidToken_CreatesWelcomeNotification()
    {
        // Arrange
        var user = new User
        {
            Id = 1,
            FullName = "Nguyen Van Test",
            Email = "student@helix.local",
            Role = UserRole.Student,
            Status = UserStatus.Pending,
            ActivationToken = OneTimeToken.Hash("valid_token"),
            ActivationTokenExpiresAt = DateTimeOffset.UtcNow.AddHours(24)
        };
        var notifications = new List<Notification>();
        var notifDbSetMock = notifications.BuildMockDbSet();
        notifDbSetMock.Setup(d => d.Add(It.IsAny<Notification>()))
            .Callback<Notification>(n => notifications.Add(n));

        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Notifications).Returns(notifDbSetMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _contextMock.Setup(c => c.ConsumeActivationTokenAsync(
                It.IsAny<string>(), "HASHED_PW", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        var command = new SetupPasswordCommand("valid_token", "MyNewPassword123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.True(result.Success);
        var welcomeNotif = Assert.Single(notifications);
        Assert.Equal(user.Id, welcomeNotif.UserId);
        Assert.Equal(NotificationType.System, welcomeNotif.Type);
        Assert.Contains("Chào mừng", welcomeNotif.Title);
        Assert.Contains("kích hoạt thành công", welcomeNotif.Content);
        Assert.Equal("/student", welcomeNotif.LinkUrl);
        Assert.False(welcomeNotif.IsRead);
    }

    [Fact]
    public async Task Handle_WithValidToken_ForMentor_CreatesWelcomeNotificationWithMentorLink()
    {
        // Arrange
        var user = new User
        {
            Id = 2,
            FullName = "Tran Van Mentor",
            Email = "mentor@helix.local",
            Role = UserRole.Mentor,
            Status = UserStatus.Pending,
            ActivationToken = OneTimeToken.Hash("mentor_token"),
            ActivationTokenExpiresAt = DateTimeOffset.UtcNow.AddHours(24)
        };
        var notifications = new List<Notification>();
        var notifDbSetMock = notifications.BuildMockDbSet();
        notifDbSetMock.Setup(d => d.Add(It.IsAny<Notification>()))
            .Callback<Notification>(n => notifications.Add(n));

        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Notifications).Returns(notifDbSetMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _contextMock.Setup(c => c.ConsumeActivationTokenAsync(
                It.IsAny<string>(), "HASHED_PW", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        var command = new SetupPasswordCommand("mentor_token", "MyNewPassword123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.True(result.Success);
        var welcomeNotif = Assert.Single(notifications);
        Assert.Equal("/mentor", welcomeNotif.LinkUrl);
    }

    [Fact]
    public async Task Handle_WithValidToken_ForHopeSchoolRepresentative_CreatesWelcomeNotificationWithHopeSchoolLink()
    {
        // Arrange
        var user = new User
        {
            Id = 3,
            FullName = "Le Van Rep",
            Email = "rep@helix.local",
            Role = UserRole.HopeSchoolRepresentative,
            Status = UserStatus.Pending,
            ActivationToken = OneTimeToken.Hash("rep_token"),
            ActivationTokenExpiresAt = DateTimeOffset.UtcNow.AddHours(24)
        };
        var notifications = new List<Notification>();
        var notifDbSetMock = notifications.BuildMockDbSet();
        notifDbSetMock.Setup(d => d.Add(It.IsAny<Notification>()))
            .Callback<Notification>(n => notifications.Add(n));

        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Notifications).Returns(notifDbSetMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _contextMock.Setup(c => c.ConsumeActivationTokenAsync(
                It.IsAny<string>(), "HASHED_PW", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        var command = new SetupPasswordCommand("rep_token", "MyNewPassword123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.True(result.Success);
        var welcomeNotif = Assert.Single(notifications);
        Assert.Equal("/hope-school-rep", welcomeNotif.LinkUrl);
    }

    [Fact]
    public async Task Handle_WhenTokenNotFound_ReturnsFailure()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        var command = new SetupPasswordCommand("unknown_token", "MyNewPassword123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.False(result.Success);
    }

    [Fact]
    public async Task Handle_WhenTokenHasNoExpiry_ReturnsFailure()
    {
        var user = new User
        {
            Id = 5,
            Email = "no-expiry@helix.local",
            Status = UserStatus.Pending,
            ActivationToken = OneTimeToken.Hash("no_expiry_token"),
            ActivationTokenExpiresAt = null
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);

        var result = await _handler.Handle(
            new SetupPasswordCommand("no_expiry_token", "MyNewPassword123!"),
            CancellationToken.None);

        Assert.False(result.Success);
        Assert.Contains("expired", result.Message, StringComparison.OrdinalIgnoreCase);
        _contextMock.Verify(c => c.ConsumeActivationTokenAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenTokenExpired_ReturnsFailure()
    {
        // Arrange
        var user = new User
        {
            Id = 1,
            Email = "student@helix.local",
            Status = UserStatus.Pending,
            ActivationToken = OneTimeToken.Hash("expired_token"),
            ActivationTokenExpiresAt = DateTimeOffset.UtcNow.AddHours(-1)
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);

        var command = new SetupPasswordCommand("expired_token", "MyNewPassword123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.False(result.Success);
        Assert.Contains("expired", result.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Empty(_auditLogs);
    }

    [Fact]
    public async Task Handle_WhenUserAlreadyActive_ClearsTokenAndReturnsFailure()
    {
        // Arrange
        var user = new User
        {
            Id = 1,
            Email = "student@helix.local",
            Status = UserStatus.Active,
            PasswordHash = "EXISTING_HASH",
            ActivationToken = OneTimeToken.Hash("reused_token"),
            ActivationTokenExpiresAt = DateTimeOffset.UtcNow.AddHours(24)
        };
        _contextMock.Setup(c => c.Users).Returns(new List<User> { user }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var command = new SetupPasswordCommand("reused_token", "MyNewPassword123!");

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.False(result.Success);
        Assert.Contains("already been activated", result.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Null(user.ActivationToken);
        Assert.Null(user.ActivationTokenExpiresAt);
        Assert.Empty(_auditLogs);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }
}
