using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.UpdateAssignmentDeadline;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class UpdateAssignmentDeadlineTests
{
    private static readonly DateTimeOffset Version = new(2026, 9, 12, 0, 0, 0, TimeSpan.Zero);
    private static readonly DateTime UtcNow = new(2026, 9, 12, 10, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Validate_WhenNewDeadlineIsDefault_IsInvalid()
    {
        var validator = new UpdateAssignmentDeadlineCommandValidator();
        var result = validator.Validate(new UpdateAssignmentDeadlineCommand(1, default, Version));

        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenExpectedUpdatedAtIsDefault_IsInvalid()
    {
        var validator = new UpdateAssignmentDeadlineCommandValidator();
        var result = validator.Validate(new UpdateAssignmentDeadlineCommand(1, Version.AddDays(1), default));

        Assert.False(result.IsValid);
    }

    [Fact]
    public async Task Handle_PublishedAssignment_UpdatesDeadlineToFutureUtc()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, status: AssignmentStatus.Published);
        var newDeadline = new DateTimeOffset(2026, 9, 15, 0, 0, 0, TimeSpan.Zero);

        var result = await fixture.Handler.Handle(
            new UpdateAssignmentDeadlineCommand(20, newDeadline, Version), CancellationToken.None);

        Assert.Equal(newDeadline.ToUniversalTime(), result.Deadline);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_DraftAssignment_ThrowsConflict()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, status: AssignmentStatus.Draft);
        var newDeadline = new DateTimeOffset(2026, 9, 15, 0, 0, 0, TimeSpan.Zero);

        var exception = await Record.ExceptionAsync(() =>
            fixture.Handler.Handle(new UpdateAssignmentDeadlineCommand(20, newDeadline, Version), CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_StaleExpectedUpdatedAt_ThrowsConflict()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, status: AssignmentStatus.Published);
        var newDeadline = new DateTimeOffset(2026, 9, 15, 0, 0, 0, TimeSpan.Zero);
        var staleVersion = Version.AddMinutes(-5);

        var exception = await Record.ExceptionAsync(() =>
            fixture.Handler.Handle(new UpdateAssignmentDeadlineCommand(20, newDeadline, staleVersion), CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_PastOrPresentDeadline_ThrowsConflict()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, status: AssignmentStatus.Published);
        var pastDeadline = new DateTimeOffset(2026, 9, 11, 0, 0, 0, TimeSpan.Zero);

        var exception = await Record.ExceptionAsync(() =>
            fixture.Handler.Handle(new UpdateAssignmentDeadlineCommand(20, pastDeadline, Version), CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_MentorOfDifferentClass_ThrowsForbidden()
    {
        var fixture = CreateFixture(mentorId: 9, actorId: 2, status: AssignmentStatus.Published);
        var newDeadline = new DateTimeOffset(2026, 9, 15, 0, 0, 0, TimeSpan.Zero);

        var exception = await Record.ExceptionAsync(() =>
            fixture.Handler.Handle(new UpdateAssignmentDeadlineCommand(20, newDeadline, Version), CancellationToken.None));

        Assert.IsType<ForbiddenAccessException>(exception);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_NonExistentAssignment_ThrowsNotFound()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, status: AssignmentStatus.Published);
        var newDeadline = new DateTimeOffset(2026, 9, 15, 0, 0, 0, TimeSpan.Zero);

        var exception = await Record.ExceptionAsync(() =>
            fixture.Handler.Handle(new UpdateAssignmentDeadlineCommand(999, newDeadline, Version), CancellationToken.None));

        Assert.IsType<NotFoundException>(exception);
    }

    private static Fixture CreateFixture(long mentorId, long actorId, AssignmentStatus status)
    {
        var actor = new User { Id = actorId, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, Name = "Class A", MentorId = mentorId, Status = ClassStatus.InProgress };
        var skill = new SkillArea { Id = 1, Name = "Writing" };
        var session = new Session { Id = 100, ClassId = classEntity.Id, Title = "Session 1" };
        var assignment = new Assignment
        {
            Id = 20,
            ClassId = classEntity.Id,
            Class = classEntity,
            SkillAreaId = skill.Id,
            SkillArea = skill,
            SessionId = session.Id,
            Session = session,
            Title = "Essay",
            Deadline = new DateTimeOffset(2026, 9, 13, 0, 0, 0, TimeSpan.Zero),
            MaxScore = 100,
            Status = status,
            UpdatedAt = Version
        };

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(item => item.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { assignment }).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(actorId.ToString());

        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(UtcNow);

        return new Fixture(context, new UpdateAssignmentDeadlineCommandHandler(context.Object, currentUser.Object, clock.Object));
    }

    private sealed record Fixture(Mock<IApplicationDbContext> Context, UpdateAssignmentDeadlineCommandHandler Handler);
}
