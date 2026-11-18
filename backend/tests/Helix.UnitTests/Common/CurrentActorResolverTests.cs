using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Common;

public class CurrentActorResolverTests
{
    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<ICurrentUserService> _currentUser = new();

    public CurrentActorResolverTests()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("7");
    }

    [Fact]
    public async Task GetRequiredAsync_WithRowFromTheValidator_DoesNotQueryTheUserAgain()
    {
        var validated = new AuthenticatedActor(7, UserRole.Mentor, UserStatus.Active, "Lan");
        _currentUser.SetupGet(u => u.ValidatedActor).Returns(validated);

        var actor = await CurrentActorResolver.GetRequiredAsync(_context.Object, _currentUser.Object, CancellationToken.None);

        Assert.Same(validated, actor);
        _context.VerifyGet(c => c.Users, Times.Never);
    }

    [Fact]
    public async Task GetRequiredAsync_WithoutValidatorRow_ReadsTheUser()
    {
        _context.SetupGet(c => c.Users).Returns(new List<User>
        {
            new() { Id = 7, Role = UserRole.Student, Status = UserStatus.Active, FullName = "Minh" }
        }.BuildMockDbSet().Object);

        var actor = await CurrentActorResolver.GetRequiredAsync(_context.Object, _currentUser.Object, CancellationToken.None);

        Assert.Equal(new AuthenticatedActor(7, UserRole.Student, UserStatus.Active, "Minh"), actor);
    }

    [Fact]
    public async Task GetRequiredAsync_WithRowOfAnotherUser_IgnoresItAndReadsTheUser()
    {
        _currentUser.SetupGet(u => u.ValidatedActor)
            .Returns(new AuthenticatedActor(99, UserRole.Admin, UserStatus.Active, "Other"));
        _context.SetupGet(c => c.Users).Returns(new List<User>
        {
            new() { Id = 7, Role = UserRole.Student, Status = UserStatus.Active, FullName = "Minh" }
        }.BuildMockDbSet().Object);

        var actor = await CurrentActorResolver.GetRequiredAsync(_context.Object, _currentUser.Object, CancellationToken.None);

        Assert.Equal(7, actor.Id);
        Assert.Equal(UserRole.Student, actor.Role);
    }

    [Fact]
    public async Task GetRequiredAsync_WithInactiveValidatorRow_IsStillForbidden()
    {
        _currentUser.SetupGet(u => u.ValidatedActor)
            .Returns(new AuthenticatedActor(7, UserRole.Student, UserStatus.Inactive, "Minh"));

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            CurrentActorResolver.GetRequiredAsync(_context.Object, _currentUser.Object, CancellationToken.None));
    }
}
