using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.Commands.ApproveSubmissionAiFeedback;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.AiFeedback;

public class ApproveSubmissionAiFeedbackCommandHandlerTests
{
    private static readonly DateTime Now = new(2026, 11, 19, 8, 0, 0, DateTimeKind.Utc);
    private static readonly DateTimeOffset Version = new(2026, 11, 19, 7, 0, 0, TimeSpan.Zero);

    private readonly User _mentor = new() { Id = 10, Role = UserRole.Mentor, FullName = "Mentor M" };
    private readonly User _otherMentor = new() { Id = 11, Role = UserRole.Mentor, FullName = "Mentor N" };
    private readonly Submission _submission;
    private readonly SubmissionAiFeedback _feedback;
    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<ICurrentUserService> _currentUser = new();
    private readonly Mock<IDateTimeService> _clock = new();
    private readonly Mock<IAppNotificationPublisher> _publisher = new();
    private readonly List<string> _order = [];

    public ApproveSubmissionAiFeedbackCommandHandlerTests()
    {
        var @class = new Class { Id = 1, MentorId = 10 };
        var assignment = new Assignment
        {
            Id = 100, ClassId = 1, Class = @class, Title = "Essay",
            ShowScoreImmediately = true, ShowFeedbackImmediately = true
        };
        _feedback = new SubmissionAiFeedback
        {
            Id = 1,
            SubmissionId = 600,
            GenerationStatus = AiFeedbackGenerationStatus.Generated,
            SuggestedScore = 7m,
            OverallFeedback = "Raw AI overall",
            PerQuestionJson = EssayFeedbackJson.Write([
                new("q1", 7m, 10m, "Raw summary", ["g"], ["v"], ["s"], ["i"], "analysis")
            ]),
            UpdatedAt = Version
        };
        _submission = new Submission
        {
            Id = 600,
            AssignmentId = 100,
            Assignment = assignment,
            StudentId = 30,
            Status = SubmissionStatus.Submitted,
            AiFeedback = _feedback
        };

        _context.SetupGet(c => c.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> { _submission }).Object);
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _mentor, _otherMentor }).Object);
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() => _order.Add("save"))
            .ReturnsAsync(1);
        _publisher.Setup(p => p.Enqueue(It.IsAny<long>(), It.IsAny<NotificationType>(), It.IsAny<string>(),
                It.IsAny<string?>(), It.IsAny<string?>()))
            .Callback(() => _order.Add("enqueue"));
        _publisher.Setup(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()))
            .Callback(() => _order.Add("dispatch"))
            .Returns(Task.CompletedTask);
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("10");
        _clock.SetupGet(c => c.UtcNow).Returns(Now);
    }

    private ApproveSubmissionAiFeedbackCommandHandler Handler() =>
        new(_context.Object, _currentUser.Object, _clock.Object, _publisher.Object);

    private static ApproveSubmissionAiFeedbackCommand Command(
        DateTimeOffset? expected = null, string questionId = "q1") =>
        new(600, "  Edited overall  ",
            [new ReleasedEssayQuestionFeedback(questionId, " Edited summary ", ["Clear thesis", " "], ["More detail"], null, null, null)],
            expected ?? Version);

    [Fact]
    public async Task Handle_AssignedMentor_ReleasesEditedTextWithoutAiPoints()
    {
        var result = await Handler().Handle(Command(), CancellationToken.None);

        Assert.Equal(AiFeedbackReviewStatus.Approved, result.ReviewStatus);
        Assert.Equal(AiFeedbackReviewStatus.Approved, _feedback.ReviewStatus);
        Assert.Equal(10, _feedback.ReviewedBy);
        Assert.Equal(new DateTimeOffset(Now), _feedback.ReviewedAt);
        Assert.Equal("Edited overall", _feedback.ReleasedOverallFeedback);

        var released = Assert.Single(EssayFeedbackJson.Read(_feedback.ReleasedPerQuestionJson));
        Assert.Equal("Edited summary", released.EvaluationSummary);
        Assert.Null(released.SuggestedPoints);
        Assert.Equal(10m, released.MaxPoints);
        Assert.Equal(["Clear thesis"], released.Strengths);
        // Raw AI output is kept for audit.
        Assert.Equal("Raw AI overall", _feedback.OverallFeedback);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_NotAssignedMentor_ThrowsForbidden()
    {
        _currentUser.SetupGet(u => u.UserId).Returns("11");

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler().Handle(Command(), CancellationToken.None));
        Assert.Equal(AiFeedbackReviewStatus.Pending, _feedback.ReviewStatus);
    }

    [Theory]
    [InlineData(AiFeedbackGenerationStatus.Pending)]
    [InlineData(AiFeedbackGenerationStatus.Processing)]
    [InlineData(AiFeedbackGenerationStatus.Failed)]
    public async Task Handle_GenerationNotFinished_ThrowsConflict(AiFeedbackGenerationStatus status)
    {
        _feedback.GenerationStatus = status;

        await Assert.ThrowsAsync<ConflictException>(() => Handler().Handle(Command(), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_StaleVersion_ThrowsConflictWithoutSaving()
    {
        await Assert.ThrowsAsync<ConflictException>(
            () => Handler().Handle(Command(Version.AddSeconds(-1)), CancellationToken.None));
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_ConcurrentWrite_MapsToConflict()
    {
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException("changed"));

        await Assert.ThrowsAsync<ConflictException>(() => Handler().Handle(Command(), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_UnknownQuestion_ThrowsValidation()
    {
        await Assert.ThrowsAsync<ValidationException>(
            () => Handler().Handle(Command(questionId: "q9"), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WithdrawnSubmission_ThrowsConflict()
    {
        _submission.Status = SubmissionStatus.NotSubmitted;

        await Assert.ThrowsAsync<ConflictException>(() => Handler().Handle(Command(), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_FirstReleaseVisibleToStudent_NotifiesStudentOnceAfterSave()
    {
        await Handler().Handle(Command(), CancellationToken.None);

        _publisher.Verify(p => p.Enqueue(
            30, NotificationType.GradeReturned, It.IsAny<string>(), "Essay", "/student/assignments/100"), Times.Once);
        // Saved with the approval, pushed only after the commit.
        Assert.Equal(["enqueue", "save", "dispatch"], _order);
    }

    [Fact]
    public async Task Handle_NotifyStudentFalse_FirstRelease_DoesNotNotify()
    {
        await Handler().Handle(Command() with { NotifyStudent = false }, CancellationToken.None);

        _publisher.Verify(p => p.Enqueue(It.IsAny<long>(), It.IsAny<NotificationType>(), It.IsAny<string>(),
            It.IsAny<string?>(), It.IsAny<string?>()), Times.Never);
        Assert.Equal(AiFeedbackReviewStatus.Approved, _feedback.ReviewStatus);
    }

    [Fact]
    public async Task Handle_ReEditOfApprovedRelease_DoesNotNotifyAgain()
    {
        _feedback.ReviewStatus = AiFeedbackReviewStatus.Approved;
        _feedback.ReviewedBy = 10;
        _feedback.ReviewedAt = DateTimeOffset.UtcNow;

        await Handler().Handle(Command(), CancellationToken.None);

        _publisher.Verify(p => p.Enqueue(It.IsAny<long>(), It.IsAny<NotificationType>(), It.IsAny<string>(),
            It.IsAny<string?>(), It.IsAny<string?>()), Times.Never);
    }

    [Fact]
    public async Task Handle_ScoreStillHidden_DoesNotNotify_GradeReturnedCoversItLater()
    {
        _submission.Assignment.ShowScoreImmediately = false;

        var result = await Handler().Handle(Command(), CancellationToken.None);

        Assert.Equal(AiFeedbackReviewStatus.Approved, result.ReviewStatus);
        _publisher.Verify(p => p.Enqueue(It.IsAny<long>(), It.IsAny<NotificationType>(), It.IsAny<string>(),
            It.IsAny<string?>(), It.IsAny<string?>()), Times.Never);
    }

    [Fact]
    public async Task Handle_FailedSave_DoesNotPushNotification()
    {
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException("changed"));

        await Assert.ThrowsAsync<ConflictException>(() => Handler().Handle(Command(), CancellationToken.None));

        _publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
}

public class ApproveSubmissionAiFeedbackCommandValidatorTests
{
    private readonly ApproveSubmissionAiFeedbackCommandValidator _validator = new();

    private static ReleasedEssayQuestionFeedback Item(string id = "q1", string summary = "ok") =>
        new(id, summary, null, null, null, null, null);

    [Fact]
    public void Validate_ValidCommand_Passes() =>
        Assert.True(_validator.Validate(new ApproveSubmissionAiFeedbackCommand(1, null, [Item()], DateTimeOffset.UtcNow)).IsValid);

    [Fact]
    public void Validate_EmptyRelease_Fails() =>
        Assert.False(_validator.Validate(new ApproveSubmissionAiFeedbackCommand(1, " ", [], DateTimeOffset.UtcNow)).IsValid);

    [Fact]
    public void Validate_DuplicateQuestion_Fails() =>
        Assert.False(_validator.Validate(new ApproveSubmissionAiFeedbackCommand(1, null, [Item(), Item()], DateTimeOffset.UtcNow)).IsValid);

    [Fact]
    public void Validate_EmptySummary_Fails() =>
        Assert.False(_validator.Validate(new ApproveSubmissionAiFeedbackCommand(1, null, [Item(summary: "")], DateTimeOffset.UtcNow)).IsValid);

    [Fact]
    public void Validate_OverlongListItem_Fails()
    {
        var item = new ReleasedEssayQuestionFeedback("q1", "ok", [new string('x', 501)], null, null, null, null);
        Assert.False(_validator.Validate(new ApproveSubmissionAiFeedbackCommand(1, null, [item], DateTimeOffset.UtcNow)).IsValid);
    }
}
