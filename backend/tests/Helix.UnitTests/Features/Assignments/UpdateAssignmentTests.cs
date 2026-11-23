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

    [Theory]
    [InlineData((short)1)]
    [InlineData((short)5)]
    [InlineData((short)99)]
    public void Validate_WhenResubmissionEnabledWithinRange_IsValid(short count)
    {
        var result = new UpdateAssignmentCommandValidator().Validate(ValidCommand() with
        {
            AllowResubmission = true,
            MaxResubmissionCount = count
        });

        Assert.True(result.IsValid);
    }

    [Theory]
    [InlineData((short)0)]
    [InlineData((short)100)]
    public void Validate_WhenResubmissionEnabledOutOfRange_IsInvalid(short count)
    {
        var result = new UpdateAssignmentCommandValidator().Validate(ValidCommand() with
        {
            AllowResubmission = true,
            MaxResubmissionCount = count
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
    public async Task Handle_PublishedPolicyChange_ThrowsConflictWithoutSaving()
    {
        var fixture = CreateFixture(AssignmentStatus.Published);

        var exception = await Record.ExceptionAsync(() => fixture.Handler.Handle(ValidCommand(), CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(AssignmentStatus.Published)]
    [InlineData(AssignmentStatus.PastDue)]
    public async Task Handle_PublishedDetails_UpdatesWithoutChangingQuestionsOrSubmissions(AssignmentStatus status)
    {
        var fixture = CreateFixture(status);
        var submission = new Submission { Id = 44, AssignmentId = 20, Status = SubmissionStatus.Submitted };
        fixture.Assignment.Submissions.Add(submission);
        fixture.Assignment.Exercise = new AssignmentExercise { AssignmentId = 20, DraftJson = "{\"questions\":[]}" };

        var result = await fixture.Handler.Handle(PublishedCommand(), CancellationToken.None);

        Assert.Equal("Updated essay", result.Title);
        Assert.Equal("Updated instructions", result.Instructions);
        Assert.Equal(PublishedCommand().Deadline, result.Deadline);
        Assert.Equal(status, fixture.Assignment.Status);
        Assert.Equal(100, fixture.Assignment.MaxScore);
        Assert.False(fixture.Assignment.AllowResubmission);
        Assert.Equal("{\"questions\":[]}", fixture.Assignment.Exercise.DraftJson);
        Assert.Same(submission, Assert.Single(fixture.Assignment.Submissions));
        Assert.Equal(SubmissionStatus.Submitted, submission.Status);
        Assert.True(result.HasInteractiveExercise);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData("score")]
    [InlineData("skill")]
    [InlineData("files")]
    [InlineData("resubmission")]
    [InlineData("late")]
    [InlineData("session")]
    public async Task Handle_PublishedLockedSettings_RejectsBeforeMutation(string field)
    {
        var fixture = CreateFixture(AssignmentStatus.Published);
        var command = field switch
        {
            "score" => PublishedCommand() with { MaxScore = 50 },
            "skill" => PublishedCommand() with { SkillAreaId = 2 },
            "files" => PublishedCommand() with { MaxSubmissionFiles = 2 },
            "resubmission" => PublishedCommand() with { AllowResubmission = true, MaxResubmissionCount = 1 },
            "late" => PublishedCommand() with { AllowLateSubmission = true },
            _ => PublishedCommand() with { SessionId = 100 }
        };

        await Assert.ThrowsAsync<ConflictException>(() => fixture.Handler.Handle(command, CancellationToken.None));
        Assert.Equal("Essay", fixture.Assignment.Title);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_PublishedDeadlineInPast_RejectsWithoutSaving()
    {
        var fixture = CreateFixture(AssignmentStatus.Published);
        await Assert.ThrowsAsync<ConflictException>(() => fixture.Handler.Handle(
            PublishedCommand() with { Deadline = Version }, CancellationToken.None));
        Assert.Equal("Essay", fixture.Assignment.Title);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_OverdueTitleOnlyEdit_KeepsOriginalDeadline()
    {
        var fixture = CreateFixture(AssignmentStatus.Published);
        fixture.Assignment.Deadline = Version.AddDays(-1);
        var result = await fixture.Handler.Handle(PublishedCommand() with { Deadline = fixture.Assignment.Deadline }, CancellationToken.None);
        Assert.Equal(Version.AddDays(-1), result.Deadline);
        Assert.Equal(AssignmentStatus.PastDue, result.Status);
    }

    [Theory]
    [InlineData("closed")]
    [InlineData("stale")]
    [InlineData("other-mentor")]
    public async Task Handle_PublishedDetailsWithoutPermissionOrFreshVersion_Rejects(string reason)
    {
        var fixture = CreateFixture(reason == "closed" ? AssignmentStatus.Closed : AssignmentStatus.Published);
        if (reason == "other-mentor") fixture.Assignment.Class.MentorId = 999;
        var command = reason == "stale" ? PublishedCommand() with { ExpectedUpdatedAt = Version.AddSeconds(-1) } : PublishedCommand();
        var error = await Record.ExceptionAsync(() => fixture.Handler.Handle(command, CancellationToken.None));
        if (reason == "other-mentor") Assert.IsType<ForbiddenAccessException>(error);
        else Assert.IsType<ConflictException>(error);
        Assert.Equal("Essay", fixture.Assignment.Title);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private static UpdateAssignmentCommand PublishedCommand() => ValidCommand() with
    {
        AllowResubmission = false,
        MaxResubmissionCount = 0,
        MaxSubmissionFiles = 1
    };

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

    [Fact]
    public async Task Handle_Draft_UpdatesVisibilityFlags()
    {
        var fixture = CreateFixture(AssignmentStatus.Draft);

        var result = await fixture.Handler.Handle(
            ValidCommand() with { ShowScoreImmediately = false, ShowFeedbackImmediately = false },
            CancellationToken.None);

        Assert.False(result.ShowScoreImmediately);
        Assert.False(result.ShowFeedbackImmediately);
        Assert.False(fixture.Assignment.ShowScoreImmediately);
        Assert.False(fixture.Assignment.ShowFeedbackImmediately);
    }

    [Fact]
    public async Task Handle_PublishedVisibilityChange_ThrowsConflictWithoutSaving()
    {
        var fixture = CreateFixture(AssignmentStatus.Published);

        var exception = await Record.ExceptionAsync(() => fixture.Handler.Handle(
            PublishedCommand() with { ShowScoreImmediately = false },
            CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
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

        return new Fixture(context, new UpdateAssignmentCommandHandler(context.Object, currentUser.Object, clock.Object), assignment);
    }

    private sealed record Fixture(Mock<IApplicationDbContext> Context, UpdateAssignmentCommandHandler Handler, Assignment Assignment);
}
