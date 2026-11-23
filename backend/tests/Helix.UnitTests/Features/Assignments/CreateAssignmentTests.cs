using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.CreateAssignment;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class CreateAssignmentTests
{
    [Fact]
    public void Validate_WhenLateIsDisabledButPenaltyIsPositive_IsInvalid()
    {
        // Arrange
        var validator = new CreateAssignmentCommandValidator();
        var command = ValidCommand() with { AllowLateSubmission = false, LatePenaltyPercent = 10 };

        // Act
        var result = validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenSubmissionFileLimitExceedsUiContract_IsInvalid()
    {
        var result = new CreateAssignmentCommandValidator().Validate(
            ValidCommand() with { MaxSubmissionFiles = 6 });

        Assert.False(result.IsValid);
    }

    [Theory]
    [InlineData((short)1)]
    [InlineData((short)5)]
    [InlineData((short)99)]
    public void Validate_WhenResubmissionEnabledWithinRange_IsValid(short count)
    {
        var result = new CreateAssignmentCommandValidator().Validate(
            ValidCommand() with { AllowResubmission = true, MaxResubmissionCount = count, SessionId = 100 });

        Assert.True(result.IsValid);
    }

    [Theory]
    [InlineData((short)0)]
    [InlineData((short)100)]
    public void Validate_WhenResubmissionEnabledOutOfRange_IsInvalid(short count)
    {
        var result = new CreateAssignmentCommandValidator().Validate(
            ValidCommand() with { AllowResubmission = true, MaxResubmissionCount = count, SessionId = 100 });

        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenSessionIsMissing_IsInvalid()
    {
        var result = new CreateAssignmentCommandValidator().Validate(ValidCommand() with { SessionId = null });
        Assert.Contains(result.Errors, error => error.PropertyName == nameof(CreateAssignmentCommand.SessionId));
    }

    [Fact]
    public void Validate_WhenSessionIdIsZeroOrNegative_IsInvalid()
    {
        var result = new CreateAssignmentCommandValidator().Validate(
            ValidCommand() with { SessionId = 0 });

        Assert.False(result.IsValid);
    }

    [Fact]
    public async Task Handle_WithAssignedMentor_CreatesDraft()
    {
        // Arrange
        var fixture = CreateFixture(mentorId: 2, actorId: 2);
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(ValidCommand(), CancellationToken.None);

        // Assert
        Assert.Equal(AssignmentStatus.Draft, result.Status);
        Assert.Single(fixture.Assignments);
        Assert.Equal(2, fixture.Assignments[0].CreatedBy);
    }

    [Fact]
    public async Task Handle_WithValidSessionId_CreatesDraftLinkedToSession()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, sessionId: 100, sessionClassId: 10);
        var handler = fixture.CreateHandler();

        var result = await handler.Handle(ValidCommand() with { SessionId = 100 }, CancellationToken.None);

        Assert.Equal(AssignmentStatus.Draft, result.Status);
        Assert.Equal(100, result.SessionId);
        Assert.Equal("Session 1", result.SessionTitle);
        Assert.Single(fixture.Assignments);
        Assert.Equal(100, fixture.Assignments[0].SessionId);
    }

    [Fact]
    public async Task Handle_WithSessionFromDifferentClass_ThrowsNotFound()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, sessionId: 100, sessionClassId: 999);
        var handler = fixture.CreateHandler();

        var exception = await Record.ExceptionAsync(() =>
            handler.Handle(ValidCommand() with { SessionId = 100 }, CancellationToken.None));

        Assert.IsType<NotFoundException>(exception);
        Assert.Empty(fixture.Assignments);
    }

    [Fact]
    public async Task Handle_WithUnassignedMentor_ThrowsForbidden()
    {
        // Arrange
        var fixture = CreateFixture(mentorId: 9, actorId: 2);
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(ValidCommand(), CancellationToken.None));

        // Assert
        Assert.IsType<ForbiddenAccessException>(exception);
        Assert.Empty(fixture.Assignments);
    }

    [Fact]
    public async Task Handle_DefaultsVisibilityFlagsToTrue_AndPersistsCustomVisibilitySettings()
    {
        // Arrange
        var fixture = CreateFixture(mentorId: 2, actorId: 2);
        var handler = fixture.CreateHandler();

        // Act
        var defaultResult = await handler.Handle(ValidCommand(), CancellationToken.None);
        var hiddenResult = await handler.Handle(
            ValidCommand() with { ShowScoreImmediately = false, ShowFeedbackImmediately = false },
            CancellationToken.None);

        // Assert
        Assert.True(defaultResult.ShowScoreImmediately);
        Assert.True(defaultResult.ShowFeedbackImmediately);
        Assert.False(hiddenResult.ShowScoreImmediately);
        Assert.False(hiddenResult.ShowFeedbackImmediately);
        Assert.False(fixture.Assignments[1].ShowScoreImmediately);
        Assert.False(fixture.Assignments[1].ShowFeedbackImmediately);
    }

    private static CreateAssignmentCommand ValidCommand() => new(
        10, "Essay", "Write an essay", 1,
        new DateTimeOffset(2026, 10, 1, 0, 0, 0, TimeSpan.Zero),
        100, false, 0, true, 1, 2);

    private static Fixture CreateFixture(long mentorId, long actorId, long? sessionId = null, long? sessionClassId = null)
    {
        var actor = new User { Id = actorId, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, Name = "Class A", MentorId = mentorId, Status = ClassStatus.InProgress };
        var skill = new SkillArea { Id = 1, Name = "Writing" };
        var assignments = new List<Assignment>();
        var sessions = new List<Session>();
        if (sessionId.HasValue)
        {
            sessions.Add(new Session
            {
                Id = sessionId.Value,
                ClassId = sessionClassId ?? classEntity.Id,
                Title = "Session 1"
            });
        }
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(item => item.Classes).Returns(MockDbSetFactory.Create(new List<Class> { classEntity }).Object);
        context.SetupGet(item => item.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea> { skill }).Object);
        context.SetupGet(item => item.Assignments).Returns(MockDbSetFactory.Create(assignments).Object);
        context.SetupGet(item => item.Sessions).Returns(MockDbSetFactory.Create(sessions).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(actorId.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(new DateTime(2026, 9, 12, 0, 0, 0, DateTimeKind.Utc));
        return new Fixture(context, currentUser, clock, assignments);
    }

    private sealed record Fixture(
        Mock<IApplicationDbContext> Context,
        Mock<ICurrentUserService> CurrentUser,
        Mock<IDateTimeService> Clock,
        IList<Assignment> Assignments)
    {
        public CreateAssignmentCommandHandler CreateHandler() => new(Context.Object, CurrentUser.Object, Clock.Object);
    }
}
