using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback;
using Helix.Application.Features.AiFeedback.Commands.EvaluateSubmissionEssayAi;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.AiFeedback;

public class EvaluateSubmissionEssayAiCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<IAiFeedbackService> _aiService = new();
    private readonly Mock<ILogger<EvaluateSubmissionEssayAiCommandHandler>> _logger = new();

    private readonly Assignment _assignment;
    private readonly Submission _submission;
    private readonly SubmissionAiFeedback _aiFeedback;

    public EvaluateSubmissionEssayAiCommandHandlerTests()
    {
        var questions = new List<ExerciseQuestionDto>
        {
            new("q1", "SingleChoice", "2+2=?", "Context",
                new List<ExerciseOptionDto> { new("a", "4"), new("b", "5") },
                new List<string> { "a" }, 2m, 1),
            new("q2", "Essay", "Describe your favorite hobby.", "Context",
                new List<ExerciseOptionDto>(),
                new List<string>(), 8m, 1)
        };
        var draft = new ExerciseDraftDto(questions);

        _assignment = new Assignment
        {
            Id = 200,
            ClassId = 1,
            Title = "Mixed Assignment",
            SkillArea = new SkillArea { Id = 1, Name = "Writing" },
            Exercise = new AssignmentExercise
            {
                AssignmentId = 200,
                Status = "approved",
                DraftJson = JsonSerializer.Serialize(draft)
            }
        };

        var studentAnswers = new List<ExerciseAnswerDto>
        {
            new("q1", "a"),
            new("q2", "My favorite hobby is playing football with friends.")
        };

        _aiFeedback = new SubmissionAiFeedback
        {
            Id = 1,
            SubmissionId = 700,
            GenerationStatus = AiFeedbackGenerationStatus.Pending
        };

        _submission = new Submission
        {
            Id = 700,
            AssignmentId = 200,
            Assignment = _assignment,
            StudentId = 40,
            Status = SubmissionStatus.Submitted,
            ExerciseAnswersJson = JsonSerializer.Serialize(studentAnswers),
            AiFeedback = _aiFeedback
        };

        _aiService.SetupGet(s => s.EffectiveFeedbackModel).Returns("gemini-2.5-flash");

        _context.SetupGet(c => c.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> { _submission }).Object);
        _context.SetupGet(c => c.ExerciseQuestionFeedbacks).Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback>()).Object);
        _context.Setup(c => c.HeartbeatSubmissionAiFeedbackClaimAsync(
            It.IsAny<long>(), It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
    }

    [Fact]
    public async Task Handle_HappyPath_EvaluatesEssayAndComputesTotalSuggestedScore()
    {
        var essayResult = new EssaySubmissionFeedbackDto(
            SuggestedPoints: 7.0m,
            EvaluationSummary: "Well-structured response with minor grammar issues.",
            GrammarIssues: new List<string> { "Use of past tense" },
            VocabularyNotes: new List<string> { "Good sports vocabulary" },
            Strengths: new List<string> { "Clear topic sentence" },
            Improvements: new List<string> { "Add more detail" },
            ContentAnalysis: "Relevant to prompt."
        );

        _aiService.Setup(s => s.AnalyzeEssaySubmissionAsync(
            "Describe your favorite hobby.",
            "Context",
            "My favorite hobby is playing football with friends.",
            8m,
            "Writing",
            null,
            null,
            It.IsAny<string>(),
            It.IsAny<CancellationToken>()))
            .ReturnsAsync(essayResult);

        var handler = new EvaluateSubmissionEssayAiCommandHandler(_context.Object, _aiService.Object, _logger.Object);
        var success = await handler.Handle(new EvaluateSubmissionEssayAiCommand(700), CancellationToken.None);

        Assert.True(success);
        Assert.Equal(AiFeedbackGenerationStatus.Generated, _aiFeedback.GenerationStatus);
        // Total suggested score: 2 (q1 auto) + 7 (q2 essay) = 9
        Assert.Equal(9.0m, _aiFeedback.SuggestedScore);
        Assert.Equal(9.0m, _submission.ExerciseSuggestedScore);
        Assert.NotNull(_aiFeedback.OverallFeedback);
        Assert.Equal("Well-structured response with minor grammar issues.", _aiFeedback.OverallFeedback);
        Assert.DoesNotContain("q2", _aiFeedback.OverallFeedback);
        Assert.DoesNotContain("Question", _aiFeedback.OverallFeedback);
        Assert.NotNull(_aiFeedback.PerQuestionJson);
        Assert.Equal("gemini-2.5-flash", _aiFeedback.AiModel);
        Assert.NotNull(_aiFeedback.GeneratedAt);
        Assert.Null(_aiFeedback.FailureReason);
        Assert.Null(_aiFeedback.ClaimedBy);
        Assert.Null(_aiFeedback.ClaimedAt);

        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.AtLeastOnce);
    }

    [Theory]
    [InlineData(null, null, "vi")]
    [InlineData("en", null, "en")]
    [InlineData(null, "en", "en")]
    [InlineData("vi", "en", "en")]
    public async Task Handle_LanguageSources_FeedbackLanguageOverridesDraftAndIsPersisted(
        string? draftLanguage, string? feedbackLanguage, string expected)
    {
        var draft = JsonSerializer.Deserialize<ExerciseDraftDto>(_assignment.Exercise!.DraftJson!)! with
        {
            AiFeedbackLanguage = draftLanguage
        };
        _assignment.Exercise.DraftJson = JsonSerializer.Serialize(draft);
        _aiFeedback.Language = feedbackLanguage;
        _aiService.Setup(s => s.AnalyzeEssaySubmissionAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<decimal>(),
                It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<IReadOnlyList<string>?>(), It.IsAny<string>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(new EssaySubmissionFeedbackDto(
                SuggestedPoints: 5m, EvaluationSummary: "ok", GrammarIssues: [], VocabularyNotes: [],
                Strengths: [], Improvements: [], ContentAnalysis: null));

        var handler = new EvaluateSubmissionEssayAiCommandHandler(_context.Object, _aiService.Object, _logger.Object);
        await handler.Handle(new EvaluateSubmissionEssayAiCommand(700), CancellationToken.None);

        _aiService.Verify(s => s.AnalyzeEssaySubmissionAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<decimal>(),
            It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<IReadOnlyList<string>?>(), expected,
            It.IsAny<CancellationToken>()), Times.Once);
        Assert.Equal(expected, _aiFeedback.Language);
    }

    [Fact]
    public async Task Handle_ClaimedProcessingStatus_EvaluatesAndClearsClaim()
    {
        _aiFeedback.GenerationStatus = AiFeedbackGenerationStatus.Processing;
        _aiFeedback.ClaimedBy = "worker-1";
        _aiFeedback.ClaimedAt = DateTimeOffset.UtcNow;

        var essayResult = new EssaySubmissionFeedbackDto(
            SuggestedPoints: 6.0m,
            EvaluationSummary: "Good job.",
            GrammarIssues: new List<string>(),
            VocabularyNotes: new List<string>(),
            Strengths: new List<string>(),
            Improvements: new List<string>(),
            ContentAnalysis: "Relevant."
        );

        _aiService.Setup(s => s.AnalyzeEssaySubmissionAsync(
            It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string>(), It.IsAny<decimal>(),
            It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<IReadOnlyList<string>?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(essayResult);

        var handler = new EvaluateSubmissionEssayAiCommandHandler(_context.Object, _aiService.Object, _logger.Object);
        var success = await handler.Handle(new EvaluateSubmissionEssayAiCommand(700), CancellationToken.None);

        Assert.True(success);
        Assert.Equal(AiFeedbackGenerationStatus.Generated, _aiFeedback.GenerationStatus);
        Assert.Null(_aiFeedback.ClaimedBy);
        Assert.Null(_aiFeedback.ClaimedAt);
    }

    [Fact]
    public async Task Handle_AiServiceThrowsException_WhenAttemptsAreExhausted_MarksFailed()
    {
        _aiFeedback.AttemptCount = SubmissionEssayEvaluationPolicy.MaxAttempts;
        _aiService.Setup(s => s.AnalyzeEssaySubmissionAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<decimal>(),
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<IReadOnlyList<string>>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new HttpRequestException("Gemini quota exceeded."));

        var handler = new EvaluateSubmissionEssayAiCommandHandler(_context.Object, _aiService.Object, _logger.Object);
        var success = await handler.Handle(new EvaluateSubmissionEssayAiCommand(700), CancellationToken.None);

        Assert.False(success);
        Assert.Equal(AiFeedbackGenerationStatus.Failed, _aiFeedback.GenerationStatus);
        Assert.NotNull(_aiFeedback.FailureReason);
        Assert.Contains("q2", _aiFeedback.FailureReason);
    }

    [Fact]
    public async Task Handle_NoEssayQuestions_ImmediatelyMarksGeneratedWithoutCallingAi()
    {
        // Update draft to have only MCQ questions
        var mcqOnlyQuestions = new List<ExerciseQuestionDto>
        {
            new("q1", "SingleChoice", "2+2=?", "Context",
                new List<ExerciseOptionDto> { new("a", "4"), new("b", "5") },
                new List<string> { "a" }, 2m, 1)
        };
        _assignment.Exercise!.DraftJson = JsonSerializer.Serialize(new ExerciseDraftDto(mcqOnlyQuestions));

        var handler = new EvaluateSubmissionEssayAiCommandHandler(_context.Object, _aiService.Object, _logger.Object);
        var success = await handler.Handle(new EvaluateSubmissionEssayAiCommand(700), CancellationToken.None);

        Assert.True(success);
        Assert.Equal(AiFeedbackGenerationStatus.Generated, _aiFeedback.GenerationStatus);
        _aiService.Verify(s => s.AnalyzeEssaySubmissionAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<decimal>(),
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<IReadOnlyList<string>>(), It.IsAny<string>(), It.IsAny<CancellationToken>()),
            Times.Never);
    }

    [Fact]
    public async Task Handle_MalformedExerciseAnswersJson_MarksFailedSafelyWithoutThrowing()
    {
        _submission.ExerciseAnswersJson = "not_valid_json_at_all{{{";

        var handler = new EvaluateSubmissionEssayAiCommandHandler(_context.Object, _aiService.Object, _logger.Object);
        var success = await handler.Handle(new EvaluateSubmissionEssayAiCommand(700), CancellationToken.None);

        Assert.False(success);
        Assert.Equal(AiFeedbackGenerationStatus.Failed, _aiFeedback.GenerationStatus);
        Assert.Contains("malformed", _aiFeedback.FailureReason, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Handle_CancelledDueToHostShutdown_PreservesPendingStatus()
    {
        _aiFeedback.GenerationStatus = AiFeedbackGenerationStatus.Processing;
        _aiFeedback.ClaimedBy = "worker-1";
        _aiFeedback.AttemptCount = 1;
        _context.Setup(c => c.ReleaseSubmissionAiFeedbackClaimAsync(
            1, "worker-1", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        using var cts = new CancellationTokenSource();
        cts.Cancel(); // Simulate host shutdown

        _aiService.Setup(s => s.AnalyzeEssaySubmissionAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<decimal>(),
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<IReadOnlyList<string>>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new OperationCanceledException(cts.Token));

        var handler = new EvaluateSubmissionEssayAiCommandHandler(_context.Object, _aiService.Object, _logger.Object);
        var success = await handler.Handle(
            new EvaluateSubmissionEssayAiCommand(700, WorkerId: "worker-1"), cts.Token);

        Assert.False(success);
        _context.Verify(c => c.ReleaseSubmissionAiFeedbackClaimAsync(
            1, "worker-1", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_MultipleEssays_OneFails_PreservesPartialResultsAndSchedulesRetry()
    {
        _aiFeedback.AttemptCount = 1;
        var questions = new List<ExerciseQuestionDto>
        {
            new("q1", "SingleChoice", "2+2=?", "Context",
                new List<ExerciseOptionDto> { new("a", "4"), new("b", "5") },
                new List<string> { "a" }, 2m, 1),
            new("q2", "Essay", "Essay 1", "Context",
                new List<ExerciseOptionDto>(),
                new List<string>(), 8m, 1),
            new("q3", "Essay", "Essay 2", "Context",
                new List<ExerciseOptionDto>(),
                new List<string>(), 5m, 1)
        };
        _assignment.Exercise!.DraftJson = JsonSerializer.Serialize(new ExerciseDraftDto(questions));

        var studentAnswers = new List<ExerciseAnswerDto>
        {
            new("q1", "a"),
            new("q2", "Answer for essay 1"),
            new("q3", "Answer for essay 2")
        };
        _submission.ExerciseAnswersJson = JsonSerializer.Serialize(studentAnswers);

        _aiService.Setup(s => s.AnalyzeEssaySubmissionAsync(
            "Essay 1", It.IsAny<string>(), It.IsAny<string>(), 8m,
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<IReadOnlyList<string>>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new EssaySubmissionFeedbackDto(
                6.5m, "Good essay 1",
                new List<string>(), new List<string>(),
                new List<string> { "Clear structure" },
                new List<string>(), "Strong argument"));

        _aiService.Setup(s => s.AnalyzeEssaySubmissionAsync(
            "Essay 2", It.IsAny<string>(), It.IsAny<string>(), 5m,
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<IReadOnlyList<string>>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new HttpRequestException("Network failure"));

        var handler = new EvaluateSubmissionEssayAiCommandHandler(_context.Object, _aiService.Object, _logger.Object);
        var success = await handler.Handle(new EvaluateSubmissionEssayAiCommand(700), CancellationToken.None);

        Assert.False(success);
        Assert.Equal(AiFeedbackGenerationStatus.Pending, _aiFeedback.GenerationStatus);
        Assert.NotNull(_aiFeedback.PerQuestionJson);
        Assert.Contains("q2", _aiFeedback.PerQuestionJson);
        Assert.NotNull(_aiFeedback.FailureReason);
        Assert.Contains("q3", _aiFeedback.FailureReason);
        Assert.NotNull(_aiFeedback.NextAttemptAt);
        // MCQ 2m + Essay 1 6.5m = 8.5m
        Assert.Equal(8.5m, _aiFeedback.SuggestedScore);
    }

    [Fact]
    public async Task Handle_ClaimOwnershipMismatch_AbortsAndReturnsFalseWithoutPersisting()
    {
        // Arrange: feedback was claimed by another worker instance
        _aiFeedback.GenerationStatus = AiFeedbackGenerationStatus.Processing;
        _aiFeedback.ClaimedBy = "ai-worker-other-instance";
        _aiFeedback.ClaimedAt = DateTimeOffset.UtcNow;

        var handler = new EvaluateSubmissionEssayAiCommandHandler(_context.Object, _aiService.Object, _logger.Object);

        // Act: current worker attempts to evaluate
        var success = await handler.Handle(
            new EvaluateSubmissionEssayAiCommand(700, WorkerId: "ai-worker-my-instance"),
            CancellationToken.None);

        // Assert: execution is aborted, Gemini is never called, status remains unchanged
        Assert.False(success);
        Assert.Equal(AiFeedbackGenerationStatus.Processing, _aiFeedback.GenerationStatus);
        Assert.Equal("ai-worker-other-instance", _aiFeedback.ClaimedBy);
        _aiService.Verify(
            s => s.AnalyzeEssaySubmissionAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<decimal>(),
                It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<IReadOnlyList<string>?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()),
            Times.Never);
    }

    [Fact]
    public async Task Handle_ClaimReclaimedDuringLastAiCall_DatabaseFencingDiscardsResult()
    {
        // Arrange: the lease expires during the last Gemini call and another worker reclaims the
        // row. The reclaim is a SQL UPDATE that moves updated_at (the concurrency token); the
        // tracked copy here is unchanged, so only SaveChanges can detect it.
        _aiFeedback.GenerationStatus = AiFeedbackGenerationStatus.Processing;
        _aiFeedback.ClaimedBy = "ai-worker-my-instance";
        _aiFeedback.ClaimedAt = DateTimeOffset.UtcNow.AddMinutes(-4);

        _aiService.Setup(s => s.AnalyzeEssaySubmissionAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<decimal>(),
            It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<IReadOnlyList<string>?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new EssaySubmissionFeedbackDto(
                7m, "Late evaluation",
                new List<string>(), new List<string>(), new List<string>(), new List<string>(), "Summary"));
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new Microsoft.EntityFrameworkCore.DbUpdateConcurrencyException("row changed"));

        var handler = new EvaluateSubmissionEssayAiCommandHandler(_context.Object, _aiService.Object, _logger.Object);

        // Act
        var success = await handler.Handle(
            new EvaluateSubmissionEssayAiCommand(700, WorkerId: "ai-worker-my-instance"),
            CancellationToken.None);

        // Assert: the stale worker reports failure instead of throwing; the new owner's row wins.
        Assert.False(success);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_HeartbeatClaimLost_AbortsExecutionAndReturnsFalse()
    {
        // Arrange: worker starts with valid claim, but heartbeat returns 0 (claim taken by another worker)
        _aiFeedback.GenerationStatus = AiFeedbackGenerationStatus.Processing;
        _aiFeedback.ClaimedBy = "ai-worker-my-instance";
        _aiFeedback.ClaimedAt = DateTimeOffset.UtcNow;

        _context.Setup(c => c.HeartbeatSubmissionAiFeedbackClaimAsync(
            It.IsAny<long>(), "ai-worker-my-instance", It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(0);

        var handler = new EvaluateSubmissionEssayAiCommandHandler(_context.Object, _aiService.Object, _logger.Object);

        // Act
        var success = await handler.Handle(
            new EvaluateSubmissionEssayAiCommand(700, WorkerId: "ai-worker-my-instance"),
            CancellationToken.None);

        // Assert: execution is aborted, Gemini is never called
        Assert.False(success);
        _aiService.Verify(
            s => s.AnalyzeEssaySubmissionAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<decimal>(),
                It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<IReadOnlyList<string>?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()),
            Times.Never);
    }
}

