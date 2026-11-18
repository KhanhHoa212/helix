using Helix.UnitTests.TestSupport;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users.Commands.CreateUser;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Users;

public class CreateUserCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<IIdentityService> _identityMock = new();
    private readonly Mock<IEmailService> _emailMock = new();
    private readonly Mock<IAppUrlService> _appUrlMock = new();
    private readonly Mock<IOutboxEmailProcessor> _outboxMock = new();
    private readonly Mock<IDateTimeService> _clockMock = new();
    private readonly CreateUserCommandHandler _handler;

    public CreateUserCommandHandlerTests()
    {
        _clockMock.Setup(c => c.UtcNow).Returns(DateTime.UtcNow);
        _appUrlMock.Setup(u => u.GetActivationUrl(It.IsAny<string>()))
            .Returns<string>(token => $"https://app.helix.edu.vn/auth/setup-password?token={token}");
        _handler = CreateHandler();
    }

    private CreateUserCommandHandler CreateHandler(IAuditScope? auditScope = null) =>
        new(
            _contextMock.Object,
            _identityMock.Object,
            _emailMock.Object,
            auditScope ?? Mock.Of<IAuditScope>(),
            Mock.Of<ILogger<CreateUserCommandHandler>>(),
            _appUrlMock.Object,
            _outboxMock.Object,
            _clockMock.Object);

    [Fact]
    public async Task Handle_WithValidCommand_CreatesActiveUserWithHashedPassword()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _identityMock.Setup(i => i.HashPassword("Secret@123")).Returns("HASHED");

        var command = new CreateUserCommand("New Mentor", "New.Mentor@helix.com", "Secret@123", UserRole.Mentor);

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal("new.mentor@helix.com", result.Email);
        Assert.Equal(UserRole.Mentor, result.Role);
        Assert.Equal(UserStatus.Active, result.Status);
        _identityMock.Verify(i => i.HashPassword("Secret@123"), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Fact]
    public async Task Handle_WhenInvited_QueuesActivationEmailBeforeSavingWithoutWelcomeNotification()
    {
        var users = new List<User>().BuildMockDbSet();
        User? addedUser = null;
        users.Setup(set => set.Add(It.IsAny<User>())).Callback<User>(user => addedUser = user);
        _contextMock.SetupGet(context => context.Users).Returns(users.Object);
        var jobs = new List<OutboxEmailJob>();
        var jobsSet = jobs.BuildMockDbSet();
        jobsSet.Setup(set => set.Add(It.IsAny<OutboxEmailJob>()))
            .Callback<OutboxEmailJob>(job => jobs.Add(job));
        _contextMock.SetupGet(context => context.OutboxEmailJobs).Returns(jobsSet.Object);
        var notifications = new List<Notification>().BuildMockDbSet();
        _contextMock.SetupGet(context => context.Notifications).Returns(notifications.Object);
        _contextMock.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() => Assert.Single(jobs)).ReturnsAsync(1);
        var urls = new Mock<IAppUrlService>();
        urls.Setup(service => service.GetActivationUrl(It.IsAny<string>()))
            .Returns((string token) => $"https://example.test/first-login?token={token}");
        var processor = new Mock<IOutboxEmailProcessor>();
        var before = DateTime.UtcNow;
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(before);
        var handler = new CreateUserCommandHandler(
            _contextMock.Object, _identityMock.Object, _emailMock.Object,
            Mock.Of<IAuditScope>(), Mock.Of<ILogger<CreateUserCommandHandler>>(),
            urls.Object, processor.Object, clock.Object);
        var rangeStart = before;

        var result = await handler.Handle(
            new CreateUserCommand("Invited Mentor", "invite@example.test", null, UserRole.Mentor),
            CancellationToken.None);

        Assert.Equal(UserStatus.Pending, result.Status);
        Assert.NotNull(addedUser);
        Assert.Null(addedUser.PasswordHash);
        Assert.False(string.IsNullOrWhiteSpace(addedUser.ActivationToken));
        Assert.InRange(addedUser.ActivationTokenExpiresAt!.Value,
            new DateTimeOffset(rangeStart).AddHours(72), DateTimeOffset.UtcNow.AddHours(72));
        var job = Assert.Single(jobs);
        Assert.Equal("invite@example.test", job.ToEmail);
        Assert.Equal(OutboxEmailStatus.Pending, job.Status);
        OneTimeTokenAssert.EmailCarriesRawTokenFor(addedUser.ActivationToken, job.Body);
        notifications.Verify(set => set.Add(It.IsAny<Notification>()), Times.Never);
        processor.Verify(service => service.Trigger(), Times.Once);
        _emailMock.Verify(service => service.SendEmailAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenInvitedWithoutOutbox_SendsActivationEmailUsingConfiguredUrl()
    {
        _contextMock.SetupGet(context => context.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var urls = new Mock<IAppUrlService>();
        urls.Setup(service => service.GetActivationUrl(It.IsAny<string>()))
            .Returns("https://example.test/first-login?token=sample");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(DateTime.UtcNow);
        var handler = new CreateUserCommandHandler(
            _contextMock.Object, _identityMock.Object, _emailMock.Object,
            Mock.Of<IAuditScope>(), Mock.Of<ILogger<CreateUserCommandHandler>>(), urls.Object,
            Mock.Of<IOutboxEmailProcessor>(), clock.Object);

        var result = await handler.Handle(
            new CreateUserCommand("Invited Mentor", "invite@example.test", null, UserRole.Mentor),
            CancellationToken.None);

        Assert.Equal(UserStatus.Pending, result.Status);
        _emailMock.Verify(service => service.SendEmailAsync(
            "invite@example.test", It.IsAny<string>(),
            It.Is<string>(body => body.Contains("https://example.test/first-login?token=sample")),
            It.IsAny<CancellationToken>()), Times.Once);
        _identityMock.Verify(service => service.HashPassword(It.IsAny<string>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenEmailAlreadyRegistered_ThrowsConflictException()
    {
        // Arrange
        var users = new List<User>
        {
            new() { Id = 1, Email = "taken@helix.com", Role = UserRole.Student, Status = UserStatus.Active }
        };
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);

        var command = new CreateUserCommand("Someone", "TAKEN@helix.com", "Secret@123", UserRole.Student);

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() =>
            _handler.Handle(command, CancellationToken.None));
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenUserCreated_BackfillsAuditEntityIdAndDetails()
    {
        // Arrange — simulate DB identity assignment like real EF Core does on INSERT.
        var usersSetMock = new List<User>().BuildMockDbSet();
        usersSetMock.Setup(s => s.Add(It.IsAny<User>())).Callback<User>(u => u.Id = 99);
        _contextMock.Setup(c => c.Users).Returns(usersSetMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("HASHED");
        var scope = new AuditScope { Current = new AuditLog() };
        var handler = CreateHandler(scope);

        // Act
        var result = await handler.Handle(
            new CreateUserCommand("Audit Target", "target@helix.com", "Secret@123", UserRole.Student, "0123"),
            CancellationToken.None);

        // Assert
        Assert.Equal(99, result.Id);
        Assert.Equal("99", scope.Current.EntityId);
        Assert.Contains("Email: target@helix.com", scope.Current.Details);
        Assert.Contains("Role: Student", scope.Current.Details);
        Assert.DoesNotContain("Secret@123", scope.Current.Details);
    }

    [Fact]
    public async Task Handle_WhenUserCreated_SendsAccountEmailToNewAddress()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("HASHED");

        // Act
        var result = await _handler.Handle(
            new CreateUserCommand("New Mentor", "New.Mentor@helix.com", "Secret@123", UserRole.Mentor),
            CancellationToken.None);

        // Assert — normalized lowercase recipient, never the password.
        _emailMock.Verify(e => e.SendEmailAsync(
            "new.mentor@helix.com",
            It.Is<string>(s => !string.IsNullOrWhiteSpace(s)),
            It.Is<string>(b => b.Contains("New Mentor") && !b.Contains("Secret@123")),
            It.IsAny<CancellationToken>()), Times.Once);
        Assert.Equal("new.mentor@helix.com", result.Email);
    }

    [Fact]
    public async Task Handle_WhenWelcomeEmailFails_StillReturnsCreatedUser()
    {
        // Arrange — SMTP down must not fail account creation.
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("HASHED");
        _emailMock.Setup(e => e.SendEmailAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("smtp down"));

        // Act
        var result = await _handler.Handle(
            new CreateUserCommand("Resilient Mail", "mail.ok@helix.com", "Secret@123", UserRole.Student),
            CancellationToken.None);

        // Assert
        Assert.Equal("mail.ok@helix.com", result.Email);
        Assert.Equal(UserStatus.Active, result.Status);
    }

    [Fact]
    public async Task Handle_WhenAuditEnrichmentSaveFails_StillReturnsCreatedUser()
    {
        // Arrange — first save (INSERT) succeeds, second save (audit backfill) blows up.
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.SetupSequence(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1)
            .ThrowsAsync(new InvalidOperationException("audit store down"));
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("HASHED");
        var handler = CreateHandler(new AuditScope { Current = new AuditLog() });

        // Act
        var result = await handler.Handle(
            new CreateUserCommand("Resilient", "resilient@helix.com", "Secret@123", UserRole.Mentor),
            CancellationToken.None);

        // Assert — business result survives a failing audit backfill.
        Assert.Equal("resilient@helix.com", result.Email);
    }

    [Fact]
    public async Task Handle_WhenUserCreated_CreatesWelcomeNotificationWithRoleLink()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("HASHED");

        var notifications = new List<Notification>();
        var notifDbSetMock = notifications.BuildMockDbSet();
        notifDbSetMock.Setup(d => d.Add(It.IsAny<Notification>()))
            .Callback<Notification>(n => notifications.Add(n));
        _contextMock.Setup(c => c.Notifications).Returns(notifDbSetMock.Object);

        // Act - Student
        var studentResult = await _handler.Handle(
            new CreateUserCommand("Student One", "student.one@helix.com", "Secret@123", UserRole.Student),
            CancellationToken.None);

        // Assert
        Assert.Single(notifications);
        var notif = notifications[0];
        Assert.Equal("Chào mừng bạn đến với HELIX!", notif.Title);
        Assert.Equal("/student", notif.LinkUrl);
        Assert.Equal(NotificationType.System, notif.Type);
        Assert.False(notif.IsRead);
    }

    [Fact]
    public async Task Handle_WhenMentorCreated_CreatesWelcomeNotificationWithMentorLink()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("HASHED");

        var notifications = new List<Notification>();
        var notifDbSetMock = notifications.BuildMockDbSet();
        notifDbSetMock.Setup(d => d.Add(It.IsAny<Notification>()))
            .Callback<Notification>(n => notifications.Add(n));
        _contextMock.Setup(c => c.Notifications).Returns(notifDbSetMock.Object);

        // Act - Mentor
        var mentorResult = await _handler.Handle(
            new CreateUserCommand("Mentor One", "mentor.one@helix.com", "Secret@123", UserRole.Mentor),
            CancellationToken.None);

        // Assert
        Assert.Single(notifications);
        var notif = notifications[0];
        Assert.Equal("Chào mừng bạn đến với HELIX!", notif.Title);
        Assert.Equal("/mentor", notif.LinkUrl);
    }

    [Fact]
    public async Task Handle_WhenHopeSchoolRepresentativeCreated_CreatesWelcomeNotificationWithHopeSchoolLink()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _identityMock.Setup(i => i.HashPassword(It.IsAny<string>())).Returns("HASHED");

        var notifications = new List<Notification>();
        var notifDbSetMock = notifications.BuildMockDbSet();
        notifDbSetMock.Setup(d => d.Add(It.IsAny<Notification>()))
            .Callback<Notification>(n => notifications.Add(n));
        _contextMock.Setup(c => c.Notifications).Returns(notifDbSetMock.Object);

        // Act - HopeSchoolRepresentative
        var result = await _handler.Handle(
            new CreateUserCommand("Rep One", "rep.one@helix.com", "Secret@123", UserRole.HopeSchoolRepresentative),
            CancellationToken.None);

        // Assert
        Assert.Single(notifications);
        var notif = notifications[0];
        Assert.Equal("Chào mừng bạn đến với HELIX!", notif.Title);
        Assert.Equal("/hope-school-rep", notif.LinkUrl);
    }
}
