using Helix.Application.Common.Security;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Moq;

namespace Helix.UnitTests.Common;

/// <summary>Builds an authenticated <see cref="ICurrentUserService"/> whose validated actor has the given role.</summary>
public static class TestActors
{
    public static Mock<ICurrentUserService> CurrentUser(UserRole role, long id = 9000)
    {
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns(id.ToString());
        currentUser.SetupGet(u => u.ValidatedActor)
            .Returns(new AuthenticatedActor(id, role, UserStatus.Active, role.ToString()));
        return currentUser;
    }
}
