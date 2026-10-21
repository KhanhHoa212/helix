using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.UpdateAssignment;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class UpdateAssignmentTests
{
    private static readonly DateTimeOffset Version = new(2026, 9, 12, 0, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Validate_WhenResubmissionIsDisabledButCountIsPositive_IsInvalid()
    {
        var result = new UpdateAssignmentCommandValidator().Validate(ValidCommand() with
        {
            AllowResubmission = false,
            MaxResubmissionCount = 1
        });

        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenSubmissionFileLimitExceedsUiContract_IsInvalid()
    {
        var result = new UpdateAssignmentCommandValidator().Validate(
            ValidCommand() with { MaxSubmissionFiles = 6 });

        Assert.False(result.IsValid);
    }

    [Fact]
    public async Task Handle_DraftOwnedByMentor_UpdatesPolicy()
    {
        var fixture = CreateFixture(AssignmentStatus.Draft);
        var result = await fixture.Handler.Handle(ValidCommand(), CancellationToken.None);

        Assert.Equal("Updated essay", result.Title);
        Assert.Equal(0, result.LatePenaltyPercent);
        Assert.Equal(2, result.MaxResubmissionCount);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public void Validate_WhenBothSessionIdAndClearSessionSpecified_IsInvalid()
    {
        var result = new UpdateAssignmentCommandValidator().Validate(
            ValidCommand() with { SessionId = 10, ClearSession = true });

        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenSessionIdIsZeroOrNegative_IsInvalid()
    {
        var result = new UpdateAssignmentCommandValidator().Validate(
            ValidCommand() with { SessionId = 0 });

        Assert.False(result.IsValid);
    }

    [Fact]
    public async Task Handle_PublishedAssignment_ThrowsConflictWithoutSaving()
    {
        var fixture = CreateFixture(AssignmentStatus.Published);

        var exception = await Record.ExceptionAsync(() => fixture.Handler.Handle(ValidCommand(), CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_Draft_CanAssignSession()
    {
        var fixture = CreateFixture(AssignmentStatus.Draft, sessionId: 100, sessionClassId: 10);

        var result = await fixture.Handler.Handle(ValidCommand() with { SessionId = 100 }, CancellationToken.None);

        Assert.Equal(100, result.SessionId);
        Assert.Equal("Session 100", result.SessionTitle);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_Draft_CanClearSession()
    {
        var fixture = CreateFixture(AssignmentStatus.Draft, initialAssignmentSessionId: 100);

        var result = await fixture.Handler.Handle(ValidCommand() with { ClearSession = true }, CancellationToken.None);

        Assert.Null(result.SessionId);
        Assert.Null(result.SessionTitle);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_Draft_WithSessionFromAnotherClass_ThrowsNotFound()
    {
        var fixture = CreateFixture(AssignmentStatus.Draft, sessionId: 100, sessionClassId: 999);

        var exception = await Record.ExceptionAsync(() =>
            fixture.Handler.Handle(ValidCommand() with { SessionId = 100 }, CancellationToken.None));

        Assert.IsType<NotFoundException>(exception);
    }

    private static UpdateAssignmentCommand ValidCommand() => new(
        20, "Updated essay", "Updated instructions", 1,
        new DateTimeOffset(2026, 10, 2, 0, 0, 0, TimeSpan.Zero),
        100, false, 0, true, 2, 3, Version);

    private static Fixture CreateFixture(
        AssignmentStatus status,
        long? sessionId = null,
        long? sessionClassId = null,
        long? initialAssignmentSessionId = null)
    {
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, Name = "Class A", MentorId = mentor.Id, Status = ClassStatus.InProgress };
        var skill = new SkillArea { Id = 1, Name = "Writing" };
        var sessions = new List<Session>();
        if (sessionId.HasValue)
        {
            sessions.Add(new Session
            {
                Id = sessionId.Value,
                ClassId = sessionClassId ?? classEntity.Id,
                Title = $"Session {sessionId.Value}"
            });
        }
        var assignment = new Assignment
        {
            Id = 20,
            ClassId = classEntity.Id,
            Class = classEntity,
            SkillAreaId = skill.Id,
            SkillArea = skill,
            SessionId = initialAssignmentSessionId,
            Title = "Essay",
            Deadline = new DateTimeOffset(2026, 10, 1, 0, 0, 0, TimeSpan.Zero),
            MaxScore = 100,
            Status = status,
            UpdatedAt = Version
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { assignment }).Object);
        context.SetupGet(item => item.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea> { skill }).Object);
        context.SetupGet(item => item.Sessions).Returns(MockDbSetFactory.Create(sessions).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(new DateTime(2026, 9, 12, 0, 0, 0, DateTimeKind.Utc));

        return new Fixture(context, new UpdateAssignmentCommandHandler(context.Object, currentUser.Object, clock.Object));
    }

    private sealed record Fixture(Mock<IApplicationDbContext> Context, UpdateAssignmentCommandHandler Handler);
}
