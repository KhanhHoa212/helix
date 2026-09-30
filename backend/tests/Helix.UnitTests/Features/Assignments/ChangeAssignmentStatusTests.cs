using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.ChangeAssignmentStatus;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using MediatR;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class ChangeAssignmentStatusTests
{
    [Fact]
    public async Task Handle_PublishWithExpiredDeadline_ThrowsConflictWithoutSaving()
    {
        var now = new DateTime(2026, 9, 13, 0, 0, 0, DateTimeKind.Utc);
        var version = new DateTimeOffset(2026, 9, 12, 0, 0, 0, TimeSpan.Zero);
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, Name = "Class A", MentorId = mentor.Id };
        var skill = new SkillArea { Id = 1, Name = "Writing" };
        var assignment = new Assignment
        {
            Id = 20,
            ClassId = classEntity.Id,
            Class = classEntity,
            SkillAreaId = skill.Id,
            SkillArea = skill,
            Title = "Essay",
            Deadline = new DateTimeOffset(now),
            MaxScore = 100,
            Status = AssignmentStatus.Draft,
            UpdatedAt = version
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { assignment }).Object);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(now);
        var handler = new ChangeAssignmentStatusCommandHandler(context.Object, currentUser.Object, clock.Object, Mock.Of<IMediator>());

        var exception = await Record.ExceptionAsync(() => handler.Handle(
            new ChangeAssignmentStatusCommand(assignment.Id, AssignmentStatus.Published, version),
            CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
}
