using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Auth.Commands.ForgotPassword;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging;
using MockQueryable.Moq;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.Auth;

/// <summary>
/// The cooldown, token write and email queueing are one SQL statement
/// (IssuePasswordResetAsync). The mock applies the same condition to an in-memory user so the
/// handler's arguments are checked against the behaviour they must produce.
/// </summary>
public class ForgotPasswordCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<IOutboxEmailProcessor> _outboxMock = new();
    private readonly Mock<IAppUrlService> _urlMock = new();
    private readonly Mock<IDateTimeService> _clockMock = new();
    private readonly List<OutboxEmailJob> _outboxJobs = [];
    private readonly ForgotPasswordCommandHandler _handler;

    public ForgotPasswordCommandHandlerTests()
    {
        _urlMock
            .Setup(u => u.GetPasswordResetUrl(It.IsAny<string>()))
            .Returns<string>(token => $"http://localhost:5173/auth/reset-password?token={token}");
        _clockMock.Setup(c => c.UtcNow).Returns(DateTime.UtcNow);

        _handler = new ForgotPasswordCommandHandler(
            _contextMock.Object,
            _outboxMock.Object,
            _urlMock.Object,
            _clockMock.Object,
            Mock.Of<ILogger<ForgotPasswordCommandHandler>>());
    }

    private void Arrange(params User[] users)
    {
        _contextMock.Setup(c => c.Users).Returns(users.ToList().BuildMockDbSet().Object);
        _contextMock
            .Setup(c => c.IssuePasswordResetAsync(It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<OutboxEmailJob>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((long userId, string hash, DateTimeOffset expiresAt, DateTimeOffset cutoff,
                OutboxEmailJob email, DateTimeOffset _, CancellationToken _) =>
            {
                var user = users.SingleOrDefault(u => u.Id == userId);
                if (user is null)
                    return false; // the SQL UPDATE matches no row, so nothing is queued
                if (user.PasswordResetTokenExpiresAt is { } current && current > cutoff)
                    return false; // same condition as the SQL WHERE
                user.PasswordResetToken = hash;
                user.PasswordResetTokenExpiresAt = expiresAt;
                _outboxJobs.Add(email);
                return true;
            });
    }

    [Fact]
    public async Task Handle_WhenUserExistsWithPassword_StoresTokenHashAndQueuesEmailWithRawToken()
    {
        var user = new User
        {
            Id = 10, FullName = "Nguyen Van A", Email = "student@helix.local",
            PasswordHash = "hashed-pw", Role = UserRole.Student, Status = UserStatus.Active
        };
        Arrange(user);

        var result = await _handler.Handle(new ForgotPasswordCommand("student@helix.local"), CancellationToken.None);

        Assert.True(result.Success);
        Assert.Contains("If your email is registered", result.Message);
        Assert.True(user.PasswordResetTokenExpiresAt > DateTimeOffset.UtcNow.AddMinutes(14));
        Assert.True(user.PasswordResetTokenExpiresAt <= DateTimeOffset.UtcNow.AddMinutes(15));

        // AUTH-02 (hash): only the hash is stored; the queued email carries the raw token.
        var job = Assert.Single(_outboxJobs);
        Assert.Equal("student@helix.local", job.ToEmail);
        Assert.Contains("Đặt lại mật khẩu", job.Subject);
        Assert.Equal(OutboxEmailStatus.Pending, job.Status);
        Assert.Equal(user.PasswordResetTokenExpiresAt, job.ExpiresAt); // the email dies with its link
        OneTimeTokenAssert.EmailCarriesRawTokenFor(user.PasswordResetToken, job.Body);
        _outboxMock.Verify(o => o.Trigger(), Times.Once);
        // Token and email are written by the single statement, never by a tracked SaveChanges.
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenUserNotFound_ReturnsGenericSuccessMessageAndRunsSameStatementForNonexistentUserId()
    {
        Arrange();

        var result = await _handler.Handle(new ForgotPasswordCommand("nonexistent@helix.local"), CancellationToken.None);

        Assert.True(result.Success);
        Assert.Contains("If your email is registered", result.Message);
        Assert.Empty(_outboxJobs);
        // BR-04 timing: the database round trip happens on both paths, against id 0 (never a real row).
        _contextMock.Verify(c => c.IssuePasswordResetAsync(0, It.IsAny<string>(), It.IsAny<DateTimeOffset>(),
            It.IsAny<DateTimeOffset>(), It.IsAny<OutboxEmailJob>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Once);
        _contextMock.Verify(c => c.IssuePasswordResetAsync(It.Is<long>(id => id != 0), It.IsAny<string>(), It.IsAny<DateTimeOffset>(),
            It.IsAny<DateTimeOffset>(), It.IsAny<OutboxEmailJob>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
        _outboxMock.Verify(o => o.Trigger(), Times.Never);
    }

    [Theory]
    [InlineData(UserStatus.Pending)]
    [InlineData(UserStatus.Inactive)]
    public async Task Handle_WhenAccountIsNotActive_ReturnsGenericMessageAndQueuesNoEmail(UserStatus status)
    {
        // Arrange — an invited/imported (Pending) or deactivated account cannot log in, so it gets no link.
        var user = new User
        {
            Id = 12, FullName = "Not Active", Email = "inactive@helix.local",
            PasswordHash = "hashed-pw", Role = UserRole.Student, Status = status
        };
        Arrange(user);

        // Act
        var result = await _handler.Handle(new ForgotPasswordCommand("inactive@helix.local"), CancellationToken.None);

        // Assert — same answer and same statement against id 0 as an unknown email (BR-04).
        Assert.True(result.Success);
        Assert.Contains("If your email is registered", result.Message);
        Assert.Empty(_outboxJobs);
        Assert.Null(user.PasswordResetToken);
        _contextMock.Verify(c => c.IssuePasswordResetAsync(0, It.IsAny<string>(), It.IsAny<DateTimeOffset>(),
            It.IsAny<DateTimeOffset>(), It.IsAny<OutboxEmailJob>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Once);
        _contextMock.Verify(c => c.IssuePasswordResetAsync(user.Id, It.IsAny<string>(), It.IsAny<DateTimeOffset>(),
            It.IsAny<DateTimeOffset>(), It.IsAny<OutboxEmailJob>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
        _outboxMock.Verify(o => o.Trigger(), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenUserHasEmptyPasswordHash_GeneratesTokenAndQueuesEmail()
    {
        // User registered with Google SSO only (no local password yet).
        var user = new User
        {
            Id = 11, FullName = "Google User", Email = "google-only@helix.local",
            PasswordHash = null, GoogleId = "google-123", Status = UserStatus.Active
        };
        Arrange(user);

        var result = await _handler.Handle(new ForgotPasswordCommand("google-only@helix.local"), CancellationToken.None);

        Assert.True(result.Success);
        var job = Assert.Single(_outboxJobs);
        Assert.Equal("google-only@helix.local", job.ToEmail);
        OneTimeTokenAssert.EmailCarriesRawTokenFor(user.PasswordResetToken, job.Body);
    }

    [Fact]
    public async Task Handle_PassesCooldownCutoffOfIssuedTwoMinutesAgo()
    {
        // A link issued exactly ResendCooldown ago expires at now - cooldown + 15 min.
        var now = new DateTime(2026, 11, 17, 8, 0, 0, DateTimeKind.Utc);
        _clockMock.Setup(c => c.UtcNow).Returns(now);
        Arrange(new User { Id = 16, Email = "cut@helix.local", Status = UserStatus.Active });

        await _handler.Handle(new ForgotPasswordCommand("cut@helix.local"), CancellationToken.None);

        var expectedCutoff = new DateTimeOffset(now) - ForgotPasswordCommandHandler.ResendCooldown + TimeSpan.FromMinutes(15);
        _contextMock.Verify(c => c.IssuePasswordResetAsync(16, It.IsAny<string>(), new DateTimeOffset(now).AddMinutes(15),
            expectedCutoff, It.IsAny<OutboxEmailJob>(), new DateTimeOffset(now), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_RepeatedWithinCooldown_KeepsTheIssuedLinkAndSendsNoSecondEmail()
    {
        // AUTH-04: spamming the form must neither flood the inbox nor invalidate the link.
        var now = new DateTime(2026, 11, 17, 8, 0, 0, DateTimeKind.Utc);
        _clockMock.Setup(c => c.UtcNow).Returns(now);
        var user = new User { Id = 14, Email = "again@helix.local", PasswordHash = "hash", Status = UserStatus.Active };
        Arrange(user);

        await _handler.Handle(new ForgotPasswordCommand("again@helix.local"), CancellationToken.None);
        var first = user.PasswordResetToken;
        _clockMock.Setup(c => c.UtcNow).Returns(now.AddSeconds(90));
        var second = await _handler.Handle(new ForgotPasswordCommand("again@helix.local"), CancellationToken.None);

        Assert.True(second.Success);
        Assert.Contains("If your email is registered", second.Message); // same public answer
        Assert.Equal(first, user.PasswordResetToken);
        Assert.Single(_outboxJobs);
        _outboxMock.Verify(o => o.Trigger(), Times.Once);
    }

    [Fact]
    public async Task Handle_AfterCooldown_IssuesANewTokenAndEmail()
    {
        var now = new DateTime(2026, 11, 17, 8, 0, 0, DateTimeKind.Utc);
        _clockMock.Setup(c => c.UtcNow).Returns(now);
        var user = new User { Id = 15, Email = "later@helix.local", PasswordHash = "hash", Status = UserStatus.Active };
        Arrange(user);

        await _handler.Handle(new ForgotPasswordCommand("later@helix.local"), CancellationToken.None);
        var first = user.PasswordResetToken;
        _clockMock.Setup(c => c.UtcNow).Returns(now.AddMinutes(3));
        await _handler.Handle(new ForgotPasswordCommand("later@helix.local"), CancellationToken.None);

        Assert.NotEqual(first, user.PasswordResetToken);
        Assert.Equal(2, _outboxJobs.Count);
        Assert.False(OneTimeTokenAssert.Carries(user.PasswordResetToken, _outboxJobs[0].Body));
        Assert.True(OneTimeTokenAssert.Carries(user.PasswordResetToken, _outboxJobs[1].Body));
    }

    [Fact]
    public async Task Handle_EmailIsNormalizedCaseInsensitively()
    {
        var user = new User { Id = 13, Email = "casetest@helix.local", PasswordHash = "hash", Status = UserStatus.Active };
        Arrange(user);

        var result = await _handler.Handle(new ForgotPasswordCommand("  CASETEST@HELIX.LOCAL  "), CancellationToken.None);

        Assert.True(result.Success);
        Assert.NotNull(user.PasswordResetToken);
    }
}
