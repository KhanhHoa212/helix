using System.Text;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Account;
using Helix.Application.Features.Account.Commands.ChangePassword;
using Helix.Application.Features.Account.Commands.RemoveAvatar;
using Helix.Application.Features.Account.Commands.SetPassword;
using Helix.Application.Features.Account.Commands.SignOutOtherDevices;
using Helix.Application.Features.Account.Commands.UpdateMyAccount;
using Helix.Application.Features.Account.Commands.UploadAvatar;
using Helix.Application.Features.Account.Queries.GetAvatarReadUrl;
using Helix.Application.Features.Account.Queries.GetMyAccount;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging;
using Moq;
using Xunit;
using ValidationException = Helix.Application.Common.Exceptions.ValidationException;

namespace Helix.UnitTests.Features.Account;

public class AccountCommandHandlerTests
{
    private static readonly DateTime Now = new(2026, 11, 21, 8, 0, 0, DateTimeKind.Utc);

    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<ICurrentUserService> _currentUser = new();
    private readonly Mock<IIdentityService> _identity = new();
    private readonly Mock<ITokenService> _tokens = new();
    private readonly Mock<IDateTimeService> _clock = new();
    private readonly Mock<IOutboxEmailProcessor> _outbox = new();
    private readonly Mock<IProfileAvatarStorage> _avatarStorage = new();
    private readonly Mock<IFileStorageService> _fileStorage = new();
    private readonly List<RefreshToken> _refreshTokens = [];
    private readonly List<OutboxEmailJob> _emails = [];
    private User _user = null!;

    public AccountCommandHandlerTests()
    {
        _clock.Setup(c => c.UtcNow).Returns(Now);
        _currentUser.Setup(c => c.IsAuthenticated).Returns(true);
        _identity.Setup(i => i.HashPassword(It.IsAny<string>())).Returns<string>(p => "HASH:" + p);
        _identity.Setup(i => i.VerifyPassword(It.IsAny<string>(), It.IsAny<string>()))
            .Returns<string, string>((hash, password) => hash == "HASH:" + password);
        _tokens.Setup(t => t.GenerateRefreshToken()).Returns("new-refresh");
        _tokens.Setup(t => t.HashRefreshToken(It.IsAny<string>())).Returns<string>(t => "H:" + t);
        _tokens.Setup(t => t.GenerateAccessToken(It.IsAny<long>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<int>()))
            .Returns<long, string, string, int>((_, _, _, sv) => $"access-sv{sv}");
        _context.SetupGet(c => c.RefreshTokens).Returns(() => MockDbSetFactory.Create(_refreshTokens).Object);
        _context.SetupGet(c => c.OutboxEmailJobs).Returns(() => MockDbSetFactory.Create(_emails).Object);
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _context.Setup(c => c.ExecuteInTransactionAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task>, CancellationToken>((operation, token) => operation(token));
        _context.Setup(c => c.RevokeUserRefreshTokensAsync(It.IsAny<long>(), "compromised", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(() =>
            {
                // The real statement revokes every live token and bumps security_version.
                var live = _refreshTokens.Count(t => !t.IsRevoked);
                _refreshTokens.ForEach(t => t.IsRevoked = true);
                _user.SecurityVersion++;
                return live;
            });
        SignIn(new User
        {
            Id = 7,
            Email = "mentor@helix.local",
            FullName = "Mentor One",
            Role = UserRole.Mentor,
            Status = UserStatus.Active,
            PasswordHash = "HASH:OldPassword1",
            SecurityVersion = 3
        });
    }

    private void SignIn(User user)
    {
        _user = user;
        _currentUser.Setup(c => c.UserId).Returns(user.Id.ToString());
        _context.SetupGet(c => c.Users).Returns(() => MockDbSetFactory.Create(new List<User> { _user }).Object);
    }

    private void AddCurrentSession(DateTimeOffset sessionEnd) =>
        _refreshTokens.Add(new RefreshToken
        {
            UserId = _user.Id,
            Token = "H:current-refresh",
            ExpiresAt = new DateTimeOffset(Now).AddDays(3),
            SessionExpiresAt = sessionEnd
        });

    // ── Profile read / update ────────────────────────────────────────────

    [Fact]
    public async Task GetMyAccount_ReturnsOwnAccountWithoutSecrets()
    {
        _user.GoogleId = "google-sub";

        var result = await new GetMyAccountQueryHandler(_context.Object, _currentUser.Object)
            .Handle(new GetMyAccountQuery(), CancellationToken.None);

        Assert.Equal(7, result.Id);
        Assert.True(result.HasPassword);
        Assert.True(result.IsGoogleLinked);
        Assert.True(result.CanEditFullName);
        Assert.False(result.HasUploadedAvatar);
    }

    [Fact]
    public async Task UpdateMyAccount_StudentChangingName_ThrowsForbiddenAndKeepsName()
    {
        SignIn(new User { Id = 9, Email = "s@helix.local", FullName = "Imported Name", Role = UserRole.Student, Status = UserStatus.Active });
        var handler = new UpdateMyAccountCommandHandler(_context.Object, _currentUser.Object);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            handler.Handle(new UpdateMyAccountCommand("New Name", "0905123456"), CancellationToken.None));

        Assert.Equal("Imported Name", _user.FullName);
        Assert.Null(_user.Phone);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task UpdateMyAccount_StudentKeepingNameAndChangingPhone_SavesPhone()
    {
        SignIn(new User { Id = 9, Email = "s@helix.local", FullName = "Imported Name", Role = UserRole.Student, Status = UserStatus.Active });

        var result = await new UpdateMyAccountCommandHandler(_context.Object, _currentUser.Object)
            .Handle(new UpdateMyAccountCommand(null, " 0905123456 "), CancellationToken.None);

        Assert.Equal("0905123456", result.Phone);
        Assert.Equal("Imported Name", result.FullName);
        Assert.False(result.CanEditFullName);
    }

    [Fact]
    public async Task UpdateMyAccount_StaffChangingName_SavesTrimmedName()
    {
        var result = await new UpdateMyAccountCommandHandler(_context.Object, _currentUser.Object)
            .Handle(new UpdateMyAccountCommand("  Mentor Renamed ", null), CancellationToken.None);

        Assert.Equal("Mentor Renamed", _user.FullName);
        Assert.Equal("Mentor Renamed", result.FullName);
    }

    // ── Password ────────────────────────────────────────────────────────

    private ChangePasswordCommandHandler ChangeHandler() => new(
        _context.Object, _currentUser.Object, _identity.Object, _tokens.Object, _clock.Object, _outbox.Object,
        Mock.Of<ILogger<ChangePasswordCommandHandler>>());

    [Fact]
    public async Task ChangePassword_WithCorrectPassword_StoresHashEndsOtherSessionsAndRenewsCurrent()
    {
        var sessionEnd = new DateTimeOffset(Now).AddDays(20);
        AddCurrentSession(sessionEnd);
        _refreshTokens.Add(new RefreshToken { UserId = 7, Token = "H:other-device", ExpiresAt = new DateTimeOffset(Now).AddDays(5) });
        _user.FailedLoginAttempts = 2;

        var result = await ChangeHandler().Handle(
            new ChangePasswordCommand("OldPassword1", "NewPassword2", "current-refresh"), CancellationToken.None);

        Assert.Equal("HASH:NewPassword2", _user.PasswordHash);
        Assert.Equal(0, _user.FailedLoginAttempts);
        Assert.Equal("access-sv4", result.AccessToken); // carries the bumped security version
        Assert.Equal("new-refresh", result.RefreshToken);
        Assert.Equal(1, result.OtherSessionsEnded);
        var renewed = Assert.Single(_refreshTokens, t => !t.IsRevoked);
        Assert.Equal("H:new-refresh", renewed.Token);
        Assert.Equal(sessionEnd, renewed.SessionExpiresAt); // the device's session is not extended
        var email = Assert.Single(_emails);
        Assert.Equal("mentor@helix.local", email.ToEmail);
        _outbox.Verify(o => o.Trigger(), Times.Once);
    }

    [Fact]
    public async Task ChangePassword_WithWrongPassword_CountsFailedAttemptAndKeepsPassword()
    {
        _context.Setup(c => c.RegisterFailedLoginAttemptAsync(7, 5, It.IsAny<DateTimeOffset>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new FailedLoginAttemptState(1, null));

        var error = await Assert.ThrowsAsync<ValidationException>(() => ChangeHandler().Handle(
            new ChangePasswordCommand("Wrong", "NewPassword2"), CancellationToken.None));

        Assert.True(error.Errors.ContainsKey("CurrentPassword"));
        Assert.Equal("HASH:OldPassword1", _user.PasswordHash);
        _context.Verify(c => c.RegisterFailedLoginAttemptAsync(7, 5, It.IsAny<DateTimeOffset>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Once);
        _context.Verify(c => c.RevokeUserRefreshTokensAsync(It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task ChangePassword_WhileLockedOut_RejectsWithoutCheckingPassword()
    {
        _user.LockoutEnd = new DateTimeOffset(Now).AddMinutes(10);

        var error = await Assert.ThrowsAsync<ValidationException>(() => ChangeHandler().Handle(
            new ChangePasswordCommand("OldPassword1", "NewPassword2"), CancellationToken.None));

        Assert.Equal(AccountConflictCodes.PasswordAttemptsLocked, Assert.Single(error.Issues).Code);
        _identity.Verify(i => i.VerifyPassword(It.IsAny<string>(), It.IsAny<string>()), Times.Never);
        Assert.Equal("HASH:OldPassword1", _user.PasswordHash);
    }

    [Fact]
    public async Task ChangePassword_ForGoogleOnlyAccount_ThrowsConflict()
    {
        _user.PasswordHash = null;

        var error = await Assert.ThrowsAsync<ConflictException>(() => ChangeHandler().Handle(
            new ChangePasswordCommand("anything", "NewPassword2"), CancellationToken.None));

        Assert.Equal(AccountConflictCodes.PasswordNotSet, error.Code);
    }

    [Fact]
    public async Task ChangePassword_WithSameNewPassword_ThrowsValidation()
    {
        await Assert.ThrowsAsync<ValidationException>(() => ChangeHandler().Handle(
            new ChangePasswordCommand("OldPassword1", "OldPassword1"), CancellationToken.None));

        _context.Verify(c => c.ExecuteInTransactionAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    private SetPasswordCommandHandler SetHandler() => new(
        _context.Object, _currentUser.Object, _identity.Object, _tokens.Object, _clock.Object, _outbox.Object,
        Mock.Of<ILogger<SetPasswordCommandHandler>>());

    [Fact]
    public async Task SetPassword_ForGoogleOnlyAccount_StoresPasswordAndRenewsSession()
    {
        _user.PasswordHash = null;
        _user.GoogleId = "google-sub";

        var result = await SetHandler().Handle(new SetPasswordCommand("FirstPassword1"), CancellationToken.None);

        Assert.Equal("HASH:FirstPassword1", _user.PasswordHash);
        Assert.Equal("access-sv4", result.AccessToken);
        Assert.Single(_emails);
    }

    [Fact]
    public async Task SetPassword_WhenPasswordExists_ThrowsConflictAndKeepsPassword()
    {
        var error = await Assert.ThrowsAsync<ConflictException>(() =>
            SetHandler().Handle(new SetPasswordCommand("FirstPassword1"), CancellationToken.None));

        Assert.Equal(AccountConflictCodes.PasswordAlreadySet, error.Code);
        Assert.Equal("HASH:OldPassword1", _user.PasswordHash);
    }

    [Fact]
    public async Task SignOutOtherDevices_KeepsOnlyARenewedCurrentSession()
    {
        AddCurrentSession(new DateTimeOffset(Now).AddDays(10));
        _refreshTokens.Add(new RefreshToken { UserId = 7, Token = "H:lab-pc", ExpiresAt = new DateTimeOffset(Now).AddDays(5) });
        _refreshTokens.Add(new RefreshToken { UserId = 7, Token = "H:phone", ExpiresAt = new DateTimeOffset(Now).AddDays(5) });

        var result = await new SignOutOtherDevicesCommandHandler(_context.Object, _currentUser.Object, _tokens.Object,
                _clock.Object, Mock.Of<ILogger<SignOutOtherDevicesCommandHandler>>())
            .Handle(new SignOutOtherDevicesCommand("current-refresh"), CancellationToken.None);

        Assert.Equal(2, result.OtherSessionsEnded);
        Assert.Equal("H:new-refresh", Assert.Single(_refreshTokens, t => !t.IsRevoked).Token);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task SignOutOtherDevices_AfterCommit_NotifiesDevicesAndSurvivesRealtimeFailure(bool realtimeThrows)
    {
        AddCurrentSession(new DateTimeOffset(Now).AddDays(10));
        var realtime = new Mock<INotificationRealtimeService>();
        if (realtimeThrows)
        {
            realtime.Setup(r => r.NotifySessionsRevokedAsync(It.IsAny<long>(), It.IsAny<CancellationToken>()))
                .ThrowsAsync(new InvalidOperationException("hub down"));
        }

        var result = await new SignOutOtherDevicesCommandHandler(_context.Object, _currentUser.Object, _tokens.Object,
                _clock.Object, Mock.Of<ILogger<SignOutOtherDevicesCommandHandler>>(), realtime.Object)
            .Handle(new SignOutOtherDevicesCommand("current-refresh"), CancellationToken.None);

        Assert.NotNull(result);
        realtime.Verify(r => r.NotifySessionsRevokedAsync(7, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task ChangePassword_AfterCommit_NotifiesDevices()
    {
        var realtime = new Mock<INotificationRealtimeService>();
        var handler = new ChangePasswordCommandHandler(
            _context.Object, _currentUser.Object, _identity.Object, _tokens.Object, _clock.Object, _outbox.Object,
            Mock.Of<ILogger<ChangePasswordCommandHandler>>(), realtime.Object);

        await handler.Handle(
            new ChangePasswordCommand("OldPassword1", "NewPassword2", "current-refresh"), CancellationToken.None);

        realtime.Verify(r => r.NotifySessionsRevokedAsync(7, It.IsAny<CancellationToken>()), Times.Once);
    }

    // ── Avatar ──────────────────────────────────────────────────────────

    private UploadAvatarCommandHandler UploadHandler() => new(
        _context.Object, _currentUser.Object, _avatarStorage.Object, _fileStorage.Object,
        Mock.Of<ILogger<UploadAvatarCommandHandler>>());

    private static byte[] TinyPng() =>
    [
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
        0, 0, 0, 13, (byte)'I', (byte)'H', (byte)'D', (byte)'R', 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 0, 1, (byte)'I', (byte)'D', (byte)'A', (byte)'T', 0, 0, 0, 0, 0,
        0, 0, 0, 0, (byte)'I', (byte)'E', (byte)'N', (byte)'D', 0, 0, 0, 0
    ];

    [Fact]
    public async Task UploadAvatar_ValidImage_StoresUnderProfileAvatarAndDeletesPreviousUpload()
    {
        var previousName = new string('a', 32) + ".jpg";
        _user.AvatarUrl = AccountAvatar.PublicUrl(previousName);
        var png = TinyPng();
        string? storedKey = null;
        _avatarStorage.Setup(s => s.UploadAvatarAsync(It.IsAny<Stream>(), It.IsAny<string>(), "image/png", It.IsAny<CancellationToken>()))
            .Callback<Stream, string, string, CancellationToken>((_, key, _, _) => storedKey = key)
            .Returns(Task.CompletedTask);

        var result = await UploadHandler().Handle(new UploadAvatarCommand(new MemoryStream(png), png.Length), CancellationToken.None);

        Assert.NotNull(storedKey);
        Assert.StartsWith("profile/avatar/", storedKey);
        Assert.EndsWith(".png", storedKey);
        Assert.Equal(AccountAvatar.PublicPathPrefix + storedKey["profile/avatar/".Length..], _user.AvatarUrl);
        Assert.True(result.HasUploadedAvatar);
        _fileStorage.Verify(s => s.DeleteFileAsync("profile/avatar/" + previousName, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task UploadAvatar_NotAnImage_ThrowsValidationAndUploadsNothing()
    {
        var bytes = Encoding.ASCII.GetBytes("<html>not an image</html>");

        await Assert.ThrowsAsync<ValidationException>(() =>
            UploadHandler().Handle(new UploadAvatarCommand(new MemoryStream(bytes), bytes.Length), CancellationToken.None));

        _avatarStorage.Verify(s => s.UploadAvatarAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task UploadAvatar_WhenSaveFails_DeletesTheNewObject()
    {
        var png = TinyPng();
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new InvalidOperationException("db down"));

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            UploadHandler().Handle(new UploadAvatarCommand(new MemoryStream(png), png.Length), CancellationToken.None));

        _fileStorage.Verify(s => s.DeleteFileAsync(It.Is<string>(k => k.StartsWith("profile/avatar/")), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task RemoveAvatar_UploadedPicture_ClearsUrlAndDeletesObject()
    {
        var name = new string('b', 32) + ".webp";
        _user.AvatarUrl = AccountAvatar.PublicUrl(name);

        var result = await new RemoveAvatarCommandHandler(_context.Object, _currentUser.Object, _fileStorage.Object,
                Mock.Of<ILogger<RemoveAvatarCommandHandler>>())
            .Handle(new RemoveAvatarCommand(), CancellationToken.None);

        Assert.Null(result.AvatarUrl);
        _fileStorage.Verify(s => s.DeleteFileAsync("profile/avatar/" + name, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task RemoveAvatar_GooglePicture_ClearsUrlWithoutTouchingStorage()
    {
        _user.AvatarUrl = "https://lh3.googleusercontent.com/a/photo";

        await new RemoveAvatarCommandHandler(_context.Object, _currentUser.Object, _fileStorage.Object,
                Mock.Of<ILogger<RemoveAvatarCommandHandler>>())
            .Handle(new RemoveAvatarCommand(), CancellationToken.None);

        Assert.Null(_user.AvatarUrl);
        _fileStorage.Verify(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData("../secret.png")]
    [InlineData("ABCDEF.png")]
    [InlineData("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.svg")]
    public async Task GetAvatarReadUrl_InvalidFileName_ReturnsNull(string fileName)
    {
        var result = await new GetAvatarReadUrlQueryHandler(_context.Object, _fileStorage.Object)
            .Handle(new GetAvatarReadUrlQuery(fileName), CancellationToken.None);

        Assert.Null(result);
        _fileStorage.Verify(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task GetAvatarReadUrl_ReplacedPicture_ReturnsNull()
    {
        _user.AvatarUrl = AccountAvatar.PublicUrl(new string('c', 32) + ".png");

        var result = await new GetAvatarReadUrlQueryHandler(_context.Object, _fileStorage.Object)
            .Handle(new GetAvatarReadUrlQuery(new string('d', 32) + ".png"), CancellationToken.None);

        Assert.Null(result);
    }

    [Fact]
    public async Task GetAvatarReadUrl_CurrentPicture_ReturnsPresignedUrl()
    {
        var name = new string('c', 32) + ".png";
        _user.AvatarUrl = AccountAvatar.PublicUrl(name);
        _fileStorage.Setup(s => s.GetPresignedUrlAsync("profile/avatar/" + name, It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("https://r2.example/signed");

        var result = await new GetAvatarReadUrlQueryHandler(_context.Object, _fileStorage.Object)
            .Handle(new GetAvatarReadUrlQuery(name), CancellationToken.None);

        Assert.Equal("https://r2.example/signed", result);
    }
}
