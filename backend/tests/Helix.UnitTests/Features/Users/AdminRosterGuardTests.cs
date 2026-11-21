using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users.Commands.SetUserStatus;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.Users;

/// <summary>
/// ADMIN-01: a change that removes an active Admin checks the remaining Admins, ends sessions and saves
/// inside the admin-roster lock, so two concurrent requests cannot each leave the other as "the last one".
/// </summary>
public class AdminRosterGuardTests
{
    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly List<string> _order = [];
    private bool _insideLock;

    private SetUserStatusCommandHandler Handler(List<User> users, string actorId)
    {
        _context.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        _context.Setup(c => c.Classes).Returns(new List<Class>().BuildMockDbSet().Object);
        _context.Setup(c => c.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        _context.Setup(c => c.Enrollments).Returns(new List<Enrollment>().BuildMockDbSet().Object);
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() => _order.Add(_insideLock ? "save:locked" : "save"))
            .ReturnsAsync(1);
        _context.Setup(c => c.RevokeUserRefreshTokensAsync(
                It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .Callback(() => _order.Add(_insideLock ? "revoke:locked" : "revoke"))
            .ReturnsAsync(1);
        _context.Setup(c => c.ExecuteWithAdminRosterLockAsync(
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task>, CancellationToken>(async (operation, token) =>
            {
                _insideLock = true;
                try { await operation(token); }
                finally { _insideLock = false; }
            });

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(c => c.UserId).Returns(actorId);
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 20, 8, 0, 0, DateTimeKind.Utc));
        return new SetUserStatusCommandHandler(_context.Object, currentUser.Object,
            new AuditScope { Current = new AuditLog() }, clock.Object);
    }

    private static User Admin(long id, UserStatus status = UserStatus.Active) =>
        new() { Id = id, Email = $"a{id}@example.com", FullName = $"Admin {id}", Role = UserRole.Admin, Status = status, PasswordHash = "x" };

    [Fact]
    public async Task DeactivatingAnActiveAdmin_ChecksRevokesAndSavesInsideTheLock()
    {
        var users = new List<User> { Admin(1), Admin(2) };

        await Handler(users, actorId: "1").Handle(new SetUserStatusCommand(2, UserStatus.Inactive), CancellationToken.None);

        Assert.Equal(["revoke:locked", "save:locked"], _order);
        _context.Verify(c => c.ExecuteWithAdminRosterLockAsync(
            It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task WhenTheOtherAdminWasDeactivatedFirst_TheSecondRequestIsRefusedAndEndsNoSession()
    {
        // The concurrent request (B deactivating A) committed first; under the lock this request sees it.
        var users = new List<User> { Admin(1, UserStatus.Inactive), Admin(2) };

        await Assert.ThrowsAsync<ConflictException>(() =>
            Handler(users, actorId: "1").Handle(new SetUserStatusCommand(2, UserStatus.Inactive), CancellationToken.None));

        Assert.Empty(_order); // no session revoked, nothing saved
    }

    [Fact]
    public async Task ChangesThatKeepEveryAdmin_DoNotTakeTheLock()
    {
        var student = new User { Id = 3, Email = "s@example.com", FullName = "S", Role = UserRole.Student, Status = UserStatus.Active, PasswordHash = "x" };
        var users = new List<User> { Admin(1), student };

        await Handler(users, actorId: "1").Handle(new SetUserStatusCommand(3, UserStatus.Inactive), CancellationToken.None);

        _context.Verify(c => c.ExecuteWithAdminRosterLockAsync(
            It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Never);
        Assert.Equal(["revoke", "save"], _order);
    }
}
