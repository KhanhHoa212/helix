using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.Commands.ReEvaluateSubmissionAiFeedback;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.AiFeedback;

public class ReEvaluateSubmissionAiFeedbackCommandHandlerTests
{
    private static readonly DateTime Now = new(2026, 11, 24, 8, 0, 0, DateTimeKind.Utc);

    private readonly User _mentor = new() { Id = 10, Role = UserRole.Mentor, FullName = "Mentor M" };
    private readonly User _otherMentor = new() { Id = 11, Role = UserRole.Mentor, FullName = "Mentor N" };
    private readonly Submission _submission;
    private readonly SubmissionAiFeedback _feedback;
    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<ICurrentUserService> _currentUser = new();
    private readonly Mock<IDateTimeService> _clock = new();

    public ReEvaluateSubmissionAiFeedbackCommandHandlerTests()
    {
        var @class = new Class { Id = 1, MentorId = 10 };
        var assignment = new Assignment { Id = 100, ClassId = 1, Class = @class, Title = "Essay" };
        _feedback = new SubmissionAiFeedback
        {
            Id = 1,
            SubmissionId = 600,
            GenerationStatus = AiFeedbackGenerationStatus.Generated,
            Language = "vi",
            SuggestedScore = 7m,
            OverallFeedback = "Raw AI overall",
            PerQuestionJson = "[]",
            FailureReason = "old failure",
            GeneratedAt = DateTimeOffset.UtcNow.AddHours(-1),
            AttemptCount = 2,
            NextAttemptAt = DateTimeOffset.UtcNow,
            ClaimedAt = DateTimeOffset.UtcNow,
            ClaimedBy = "worker-1",
            UpdatedAt = DateTimeOffset.UtcNow.AddHours(-1)
        };
        _submission = new Submission
        {
            Id = 600, AssignmentId = 100, Assignment = assignment, StudentId = 30,
            Status = SubmissionStatus.Submitted, AiFeedback = _feedback
        };

        _context.SetupGet(c => c.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> { _submission }).Object);
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _mentor, _otherMentor }).Object);
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("10");
        _clock.SetupGet(c => c.UtcNow).Returns(Now);
    }

    private ReEvaluateSubmissionAiFeedbackCommandHandler Handler() =>
        new(_context.Object, _currentUser.Object, _clock.Object);

    [Fact]
    public async Task Handle_GeneratedPendingReview_ResetsFeedbackForWorkerInRequestedLanguage()
    {
        var result = await Handler().Handle(new ReEvaluateSubmissionAiFeedbackCommand(600, "EN"), CancellationToken.None);

        Assert.Equal("en", _feedback.Language);
        Assert.Equal(AiFeedbackGenerationStatus.Pending, _feedback.GenerationStatus);
        Assert.Null(_feedback.PerQuestionJson);
        Assert.Null(_feedback.OverallFeedback);
        Assert.Null(_feedback.SuggestedScore);
        Assert.Null(_feedback.FailureReason);
        Assert.Null(_feedback.GeneratedAt);
        Assert.Equal(0, _feedback.AttemptCount);
        Assert.Null(_feedback.NextAttemptAt);
        Assert.Null(_feedback.ClaimedAt);
        Assert.Null(_feedback.ClaimedBy);
        Assert.Equal(new DateTimeOffset(Now), _feedback.UpdatedAt);
        Assert.Equal(AiFeedbackGenerationStatus.Pending, result.GenerationStatus);
        Assert.Equal("en", result.Language);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_NullLanguage_UsesVietnamese()
    {
        _feedback.Language = "en";

        var result = await Handler().Handle(new ReEvaluateSubmissionAiFeedbackCommand(600), CancellationToken.None);

        Assert.Equal("vi", _feedback.Language);
        Assert.Equal("vi", result.Language);
    }

    [Fact]
    public async Task Handle_FailedGeneration_CanBeReEvaluated()
    {
        _feedback.GenerationStatus = AiFeedbackGenerationStatus.Failed;

        await Handler().Handle(new ReEvaluateSubmissionAiFeedbackCommand(600, "en"), CancellationToken.None);

        Assert.Equal(AiFeedbackGenerationStatus.Pending, _feedback.GenerationStatus);
    }

    [Fact]
    public async Task Handle_AlreadyApproved_ThrowsConflictAndKeepsFeedback()
    {
        _feedback.ReviewStatus = AiFeedbackReviewStatus.Approved;

        await Assert.ThrowsAsync<ConflictException>(() =>
            Handler().Handle(new ReEvaluateSubmissionAiFeedbackCommand(600, "en"), CancellationToken.None));

        Assert.Equal(AiFeedbackGenerationStatus.Generated, _feedback.GenerationStatus);
        Assert.Equal("Raw AI overall", _feedback.OverallFeedback);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(AiFeedbackGenerationStatus.Pending)]
    [InlineData(AiFeedbackGenerationStatus.Processing)]
    public async Task Handle_EvaluationInProgress_ThrowsConflict(AiFeedbackGenerationStatus status)
    {
        _feedback.GenerationStatus = status;

        await Assert.ThrowsAsync<ConflictException>(() =>
            Handler().Handle(new ReEvaluateSubmissionAiFeedbackCommand(600, "en"), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_NotAssignedMentor_ThrowsForbidden()
    {
        _currentUser.SetupGet(u => u.UserId).Returns("11");

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            Handler().Handle(new ReEvaluateSubmissionAiFeedbackCommand(600, "en"), CancellationToken.None));

        Assert.Equal("vi", _feedback.Language);
    }

    [Fact]
    public async Task Handle_UnknownSubmission_ThrowsNotFound()
    {
        await Assert.ThrowsAsync<NotFoundException>(() =>
            Handler().Handle(new ReEvaluateSubmissionAiFeedbackCommand(999, "en"), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_ConcurrentUpdate_ThrowsConflict()
    {
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException());

        await Assert.ThrowsAsync<ConflictException>(() =>
            Handler().Handle(new ReEvaluateSubmissionAiFeedbackCommand(600, "en"), CancellationToken.None));
    }
}
