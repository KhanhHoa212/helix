using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.TestSupport;

internal static class ClassReadTestActor
{
    public static ICurrentUserService Configure(Mock<IApplicationDbContext> context, UserRole role = UserRole.Coordinator, long id = 999, UserStatus status = UserStatus.Active)
    {
        Helix.UnitTests.Features.Classes.AcademicTestData.ConfigureScheduleLock(context);
        context.SetupGet(c => c.Users).Returns(new List<User> { new() { Id = id, Role = role, Status = status } }.BuildMockDbSet().Object);
        var current = new Mock<ICurrentUserService>();
        current.SetupGet(c => c.IsAuthenticated).Returns(true);
        current.SetupGet(c => c.UserId).Returns(id.ToString());
        return current.Object;
    }
}
