using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Queries.GetAssignments;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class GetAssignmentsTests
{
    private static readonly DateTime Now = new(2026, 9, 13, 0, 0, 0, DateTimeKind.Utc);

    [Fact]
    public async Task Handle_PastDueFilter_ReturnsOnlyExpiredPublishedAssignments()
    {
        var handler = CreateHandler(out _);

        var result = await handler.Handle(
            new GetAssignmentsQuery(Status: AssignmentStatus.PastDue), CancellationToken.None);

        var assignment = Assert.Single(result.Items);
        Assert.Equal(2, assignment.Id);
        Assert.Equal(AssignmentStatus.PastDue, assignment.Status);
        Assert.True(assignment.IsPastDue);
    }

    [Fact]
    public async Task Handle_PublishedFilter_ExcludesEffectivePastDueAssignments()
    {
        var handler = CreateHandler(out _);

        var result = await handler.Handle(
            new GetAssignmentsQuery(Status: AssignmentStatus.Published), CancellationToken.None);

        var assignment = Assert.Single(result.Items);
        Assert.Equal(1, assignment.Id);
        Assert.Equal(AssignmentStatus.Published, assignment.Status);
        Assert.False(assignment.IsPastDue);
    }

    private static GetAssignmentsQueryHandler CreateHandler(out Mock<IApplicationDbContext> context)
    {
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, Name = "Class A", MentorId = mentor.Id };
        var skill = new SkillArea { Id = 1, Name = "Writing" };
        var assignments = new List<Assignment>
        {
            CreateAssignment(1, AssignmentStatus.Published, Now.AddDays(1), classEntity, skill),
            CreateAssignment(2, AssignmentStatus.Published, Now.AddMinutes(-1), classEntity, skill),
            CreateAssignment(3, AssignmentStatus.Draft, Now.AddDays(-1), classEntity, skill),
            CreateAssignment(4, AssignmentStatus.Closed, Now.AddDays(-1), classEntity, skill)
        };

        context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Assignments).Returns(MockDbSetFactory.Create(assignments).Object);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(Now);

        return new GetAssignmentsQueryHandler(context.Object, currentUser.Object, clock.Object);
    }

    private static Assignment CreateAssignment(
        long id,
        AssignmentStatus status,
        DateTime deadline,
        Class classEntity,
        SkillArea skill) => new()
    {
        Id = id,
        ClassId = classEntity.Id,
        Class = classEntity,
        SkillAreaId = skill.Id,
        SkillArea = skill,
        Title = $"Assignment {id}",
        Deadline = new DateTimeOffset(deadline),
        MaxScore = 100,
        Status = status
    };
}
