using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Features.Sessions;
using Helix.Domain.Enums;
using Xunit;

namespace Helix.UnitTests.Features.Sessions;

public class SessionAccessTests
{
    [Theory]
    [InlineData(UserRole.Admin, true)]
    [InlineData(UserRole.Coordinator, true)]
    [InlineData(UserRole.Mentor, false)]
    [InlineData(UserRole.Student, false)]
    [InlineData(UserRole.HopeSchoolRepresentative, false)]
    public void RequireScheduleManager_ValidatesRoleProperly(UserRole role, bool isAllowed)
    {
        var actor = new AuthenticatedActor(1, role, UserStatus.Active, "Test User");

        if (isAllowed)
        {
            SessionAccess.RequireScheduleManager(actor);
        }
        else
        {
            Assert.Throws<ForbiddenAccessException>(() => SessionAccess.RequireScheduleManager(actor));
        }
    }

    [Theory]
    [InlineData(UserRole.Mentor, 5L, 5L, true)]
    [InlineData(UserRole.Mentor, 5L, 6L, false)]
    [InlineData(UserRole.Admin, 5L, 5L, false)]
    [InlineData(UserRole.Coordinator, 5L, 5L, false)]
    [InlineData(UserRole.Student, 5L, 5L, false)]
    public void RequireAssignedMentor_ValidatesMentorAssignment(UserRole role, long actorId, long mentorId, bool isAllowed)
    {
        var actor = new AuthenticatedActor(actorId, role, UserStatus.Active, "Mentor");

        if (isAllowed)
        {
            SessionAccess.RequireAssignedMentor(actor, mentorId);
        }
        else
        {
            Assert.Throws<ForbiddenAccessException>(() => SessionAccess.RequireAssignedMentor(actor, mentorId));
        }
    }
}
