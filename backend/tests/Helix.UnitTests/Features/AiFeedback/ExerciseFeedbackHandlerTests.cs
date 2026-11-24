using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.Commands.ApproveQuestionFeedback;
using Helix.Application.Features.AiFeedback.Commands.GenerateExerciseFeedback;
using Helix.Application.Features.AiFeedback.Commands.RegenerateQuestionFeedback;
using Helix.Application.Features.AiFeedback.Commands.RejectQuestionFeedback;
using Helix.Application.Features.AiFeedback.Commands.UpdateQuestionFeedback;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.AiFeedback.Queries.GetExerciseFeedbackStatus;
using Helix.Application.Features.AiFeedback.Queries.GetFeedbackVersionHistory;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.AiFeedback;

public class ExerciseFeedbackHandlerTests
{
    private readonly User _mentor = new()
    {
        Id = 5,
        Role = UserRole.Mentor,
        Status = UserStatus.Active,
        FullName = "Mentor Jane"
    };

    private readonly Class _class;
    private readonly Assignment _assignment;
    private readonly Mock<ICurrentUserService> _currentUser;
    private readonly Mock<IApplicationDbContext> _context;
    private readonly List<ExerciseQuestionFeedbackVersion> _versions = new();

    public ExerciseFeedbackHandlerTests()
    {
        _class = new Class { Id = 1, MentorId = 5, Name = "English 101" };

        var questions = new List<ExerciseQuestionDto>
        {
            new("q1", "multiple_choice", "Choose correct option", "Context",
                new List<ExerciseOptionDto> { new("a", "1"), new("b", "2") },
                new List<string> { "b" }, 1.0m, 1)
        };
        var draft = new ExerciseDraftDto(questions, new List<int> { 1 }, "Coverage");
        var draftJson = JsonSerializer.Serialize(draft);

        _assignment = new Assignment
        {
            Id = 10,
            ClassId = 1,
            Class = _class,
            SkillAreaId = 1,
            SkillArea = new SkillArea { Id = 1, Name = "Grammar" },
            Title = "Grammar Quiz",
            Instructions = "Answer all",
            Status = AssignmentStatus.Published,
            Exercise = new AssignmentExercise
            {
                AssignmentId = 10,
                Status = "approved",
                DraftJson = draftJson
            }
        };

        _currentUser = new Mock<ICurrentUserService>();
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("5");

        _context = new Mock<IApplicationDbContext>();
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _mentor }).Object);
        _context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { _assignment }).Object);
        _context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea> { new() { Id = 1, Name = "Grammar" } }).Object);
        _context.SetupGet(c => c.ExerciseQuestionFeedbackVersions).Returns(MockDbSetFactory.Create(_versions).Object);
    }

    [Fact]
    public async Task GetExerciseFeedbackStatus_ReturnsAggregatedCountsAndItems()
    {
        var feedback = new ExerciseQuestionFeedback
        {
            Id = 100,
            AssignmentId = 10,
            QuestionId = "q1",
            QuestionHash = "hash1",
            Status = QuestionFeedbackStatus.Approved,
            Source = "ai",
            AiContentJson = "{\"correctAnswerExplanation\":\"Good\"}",
            ApprovedBy = 5,
            Approver = _mentor,
            ApprovedAt = DateTimeOffset.UtcNow,
            Versions = new List<ExerciseQuestionFeedbackVersion>
            {
                new() { Id = 1, FeedbackId = 100, VersionNumber = 1, StatusSnapshot = "approved", SourceSnapshot = "ai", ContentJson = "{}" }
            }
        };

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { feedback }).Object);

        var handler = new GetExerciseFeedbackStatusQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetExerciseFeedbackStatusQuery(10), CancellationToken.None);

        Assert.Equal(10, result.AssignmentId);
        Assert.Equal(1, result.Summary.Total);
        Assert.Equal(1, result.Summary.Approved);
        Assert.Equal(0, result.Summary.Pending);
        Assert.Single(result.Items);
        Assert.Equal("q1", result.Items[0].QuestionId);
        Assert.Equal("Mentor Jane", result.Items[0].ApprovedByName);
    }

    [Fact]
    public async Task GetFeedbackVersionHistory_ExistingFeedback_ReturnsVersionsAscending()
    {
        var feedback = new ExerciseQuestionFeedback
        {
            Id = 100,
            AssignmentId = 10,
            QuestionId = "q1"
        };
        var versions = new List<ExerciseQuestionFeedbackVersion>
        {
            new() { Id = 1, FeedbackId = 100, VersionNumber = 1, StatusSnapshot = "pending", SourceSnapshot = "ai", ContentJson = "v1", Changer = _mentor },
            new() { Id = 2, FeedbackId = 100, VersionNumber = 2, StatusSnapshot = "approved", SourceSnapshot = "ai", ContentJson = "v2", Changer = _mentor }
        };

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { feedback }).Object);
        _context.SetupGet(c => c.ExerciseQuestionFeedbackVersions)
            .Returns(MockDbSetFactory.Create(versions).Object);

        var handler = new GetFeedbackVersionHistoryQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetFeedbackVersionHistoryQuery(10, "q1"), CancellationToken.None);

        Assert.Equal(2, result.Count);
        Assert.Equal((short)1, result[0].VersionNumber);
        Assert.Equal("v1", result[0].ContentJson);
        Assert.Equal((short)2, result[1].VersionNumber);
        Assert.Equal("v2", result[1].ContentJson);
    }

    [Fact]
    public async Task UpdateQuestionFeedback_SavesMentorContentAndAppendsVersion()
    {
        var feedback = new ExerciseQuestionFeedback
        {
            Id = 100,
            AssignmentId = 10,
            QuestionId = "q1",
            Status = QuestionFeedbackStatus.NeedsReview,
            Source = "ai",
            AiContentJson = "original",
            Versions = new List<ExerciseQuestionFeedbackVersion>()
        };

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { feedback }).Object);

        var handler = new UpdateQuestionFeedbackCommandHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new UpdateQuestionFeedbackCommand(10, "q1", "{\"explanation\":\"Good\"}"), CancellationToken.None);

        Assert.Equal("mentor", result.Source);
        Assert.Equal("{\"explanation\":\"Good\"}", feedback.MentorContentJson);
        Assert.Equal(QuestionFeedbackStatus.Pending, feedback.Status); // reset from NeedsReview to Pending
        Assert.Single(_versions);
        Assert.Equal(FeedbackChangeType.MentorEdited, _versions.First().ChangeType);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task ApproveQuestionFeedback_MarksApprovedAndSetsApprovedBy()
    {
        var draft = ExerciseJson.Draft(_assignment.Exercise!.DraftJson);
        var hash = QuestionHasher.ComputeHash(draft.Questions[0]);

        var feedback = new ExerciseQuestionFeedback
        {
            Id = 100,
            AssignmentId = 10,
            QuestionId = "q1",
            QuestionHash = hash,
            Status = QuestionFeedbackStatus.Pending,
            Source = "ai",
            AiContentJson = "{\"explanation\":\"valid-explanation\"}",
            Versions = new List<ExerciseQuestionFeedbackVersion>()
        };

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { feedback }).Object);

        var handler = new ApproveQuestionFeedbackCommandHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new ApproveQuestionFeedbackCommand(10, "q1"), CancellationToken.None);

        Assert.Equal(QuestionFeedbackStatus.Approved, result.Status);
        Assert.Equal(5, result.ApprovedBy);
        Assert.Equal("Mentor Jane", result.ApprovedByName);
        Assert.Single(_versions);
        Assert.Equal(FeedbackChangeType.Approved, _versions.First().ChangeType);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task ApproveQuestionFeedback_StaleHash_ThrowsConflictException()
    {
        var feedback = new ExerciseQuestionFeedback
        {
            Id = 100,
            AssignmentId = 10,
            QuestionId = "q1",
            QuestionHash = "outdated-hash",
            Status = QuestionFeedbackStatus.Pending,
            Source = "ai",
            AiContentJson = "{\"explanation\":\"valid-explanation\"}",
            Versions = new List<ExerciseQuestionFeedbackVersion>()
        };

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { feedback }).Object);

        var handler = new ApproveQuestionFeedbackCommandHandler(_context.Object, _currentUser.Object);
        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new ApproveQuestionFeedbackCommand(10, "q1"), CancellationToken.None));
    }

    [Fact]
    public async Task ApproveQuestionFeedback_WhenStatusIsRejected_ThrowsConflictException()
    {
        var draft = ExerciseJson.Draft(_assignment.Exercise!.DraftJson);
        var question = draft.Questions.First(q => q.Id == "q1");
        var hash = QuestionHasher.ComputeHash(question);

        var feedback = new ExerciseQuestionFeedback
        {
            Id = 100,
            AssignmentId = 10,
            QuestionId = "q1",
            QuestionHash = hash,
            Status = QuestionFeedbackStatus.Rejected,
            Source = "ai",
            AiContentJson = "{\"explanation\":\"valid-explanation\"}",
            Versions = new List<ExerciseQuestionFeedbackVersion>()
        };

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { feedback }).Object);

        var handler = new ApproveQuestionFeedbackCommandHandler(_context.Object, _currentUser.Object);
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new ApproveQuestionFeedbackCommand(10, "q1"), CancellationToken.None));

        Assert.Contains("rejected", ex.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("not-a-json")]
    [InlineData("{\"relatedKnowledge\":\"Grammar\"}")]
    public async Task ApproveQuestionFeedback_InvalidSchemaOrMissingExplanation_ThrowsConflictException(string invalidContent)
    {
        var draft = ExerciseJson.Draft(_assignment.Exercise!.DraftJson);
        var question = draft.Questions.First(q => q.Id == "q1");
        var hash = QuestionHasher.ComputeHash(question);

        var feedback = new ExerciseQuestionFeedback
        {
            Id = 100,
            AssignmentId = 10,
            QuestionId = "q1",
            QuestionHash = hash,
            Status = QuestionFeedbackStatus.Pending,
            Source = "ai",
            AiContentJson = invalidContent,
            Versions = new List<ExerciseQuestionFeedbackVersion>()
        };

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { feedback }).Object);

        var handler = new ApproveQuestionFeedbackCommandHandler(_context.Object, _currentUser.Object);
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new ApproveQuestionFeedbackCommand(10, "q1"), CancellationToken.None));

        Assert.Contains("explanation", ex.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task RejectQuestionFeedback_MarksRejectedAndSetsReason()
    {
        var feedback = new ExerciseQuestionFeedback
        {
            Id = 100,
            AssignmentId = 10,
            QuestionId = "q1",
            Status = QuestionFeedbackStatus.Pending,
            Source = "ai",
            AiContentJson = "{\"explanation\":\"valid-explanation\"}",
            Versions = new List<ExerciseQuestionFeedbackVersion>()
        };

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { feedback }).Object);

        var handler = new RejectQuestionFeedbackCommandHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new RejectQuestionFeedbackCommand(10, "q1", "Explanation too short"), CancellationToken.None);

        Assert.Equal(QuestionFeedbackStatus.Rejected, result.Status);
        Assert.Equal("Explanation too short", result.RejectionReason);
        Assert.Null(feedback.ApprovedBy);
        Assert.Single(_versions);
        Assert.Equal(FeedbackChangeType.Rejected, _versions.First().ChangeType);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task RegenerateQuestionFeedback_ApprovedWithoutForce_ThrowsConflictException()
    {
        var feedback = new ExerciseQuestionFeedback
        {
            Id = 100,
            AssignmentId = 10,
            QuestionId = "q1",
            Status = QuestionFeedbackStatus.Approved,
            Source = "ai",
            AiContentJson = "valid-explanation",
            Versions = new List<ExerciseQuestionFeedbackVersion>()
        };

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { feedback }).Object);

        var aiService = new Mock<IAiFeedbackService>();
        var logger = new Mock<ILogger<RegenerateQuestionFeedbackCommandHandler>>();

        var handler = new RegenerateQuestionFeedbackCommandHandler(_context.Object, _currentUser.Object, aiService.Object, logger.Object);

        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new RegenerateQuestionFeedbackCommand(10, "q1", Force: false), CancellationToken.None));
    }

    [Fact]
    public async Task RegenerateQuestionFeedback_ApprovedWithForce_RegeneratesAndResetsToPending()
    {
        var feedback = new ExerciseQuestionFeedback
        {
            Id = 100,
            AssignmentId = 10,
            QuestionId = "q1",
            Status = QuestionFeedbackStatus.Approved,
            Source = "mentor",
            MentorContentJson = "old mentor edit",
            AiContentJson = "old ai",
            GenerationAttempt = 1,
            Versions = new List<ExerciseQuestionFeedbackVersion>()
        };

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { feedback }).Object);

        var aiService = new Mock<IAiFeedbackService>();
        aiService.Setup(s => s.GenerateQuestionExplanationAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(),
                It.IsAny<IReadOnlyList<ExerciseOptionDto>>(), It.IsAny<IReadOnlyList<string>>(),
                It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new QuestionExplanationDto(
                Explanation: "New explanation",
                IncorrectOptionExplanations: new Dictionary<string, string> { ["a"] = "Incorrect" },
                RelatedKnowledge: "Grammar",
                CommonMisconceptions: "Misconception"));

        var logger = new Mock<ILogger<RegenerateQuestionFeedbackCommandHandler>>();

        var handler = new RegenerateQuestionFeedbackCommandHandler(_context.Object, _currentUser.Object, aiService.Object, logger.Object);
        var result = await handler.Handle(new RegenerateQuestionFeedbackCommand(10, "q1", Force: true), CancellationToken.None);

        Assert.Equal(QuestionFeedbackStatus.Pending, result.Status);
        Assert.Equal("ai", result.Source);
        Assert.Equal((short)2, feedback.GenerationAttempt);
        Assert.Null(feedback.ApprovedBy);
        Assert.Single(_versions);
        Assert.Equal(FeedbackChangeType.Regenerated, _versions.First().ChangeType);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task GenerateExerciseFeedback_ValidQuestions_GeneratesFeedback()
    {
        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback>()).Object);
        _context.SetupGet(c => c.ExerciseQuestionFeedbackVersions)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedbackVersion>()).Object);

        var aiService = new Mock<IAiFeedbackService>();
        aiService.Setup(s => s.GenerateQuestionExplanationAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(),
                It.IsAny<IReadOnlyList<ExerciseOptionDto>>(), It.IsAny<IReadOnlyList<string>>(),
                It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new QuestionExplanationDto(
                Explanation: "Explanation",
                IncorrectOptionExplanations: new Dictionary<string, string> { ["a"] = "No" },
                RelatedKnowledge: "Grammar",
                CommonMisconceptions: "None"));

        var logger = new Mock<ILogger<GenerateExerciseFeedbackCommandHandler>>();
        var handler = new GenerateExerciseFeedbackCommandHandler(_context.Object, _currentUser.Object, aiService.Object, logger.Object);

        var result = await handler.Handle(new GenerateExerciseFeedbackCommand(10, new List<string> { "q1" }), CancellationToken.None);

        Assert.Equal(1, result.QuestionsGenerated);
        Assert.Equal(0, result.QuestionsSkipped);
        Assert.Empty(result.FailedQuestionIds);
        Assert.Contains("q1", result.GeneratedQuestionIds);
    }

    [Theory]
    [InlineData(null, "vi")]
    [InlineData("vi", "vi")]
    [InlineData("en", "en")]
    public async Task GenerateExerciseFeedback_DraftLanguage_IsPassedToAiService(string? draftLanguage, string expectedLanguage)
    {
        var draft = ExerciseJson.Draft(_assignment.Exercise!.DraftJson) with { AiFeedbackLanguage = draftLanguage };
        _assignment.Exercise!.DraftJson = ExerciseJson.Write(draft);
        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback>()).Object);
        _context.SetupGet(c => c.ExerciseQuestionFeedbackVersions)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedbackVersion>()).Object);

        var aiService = new Mock<IAiFeedbackService>();
        aiService.Setup(s => s.GenerateQuestionExplanationAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(),
                It.IsAny<IReadOnlyList<ExerciseOptionDto>>(), It.IsAny<IReadOnlyList<string>>(),
                It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new QuestionExplanationDto(
                Explanation: "Explanation",
                IncorrectOptionExplanations: new Dictionary<string, string> { ["a"] = "No" },
                RelatedKnowledge: "Grammar",
                CommonMisconceptions: "None"));
        var handler = new GenerateExerciseFeedbackCommandHandler(
            _context.Object, _currentUser.Object, aiService.Object, new Mock<ILogger<GenerateExerciseFeedbackCommandHandler>>().Object);

        await handler.Handle(new GenerateExerciseFeedbackCommand(10, new List<string> { "q1" }), CancellationToken.None);

        aiService.Verify(s => s.GenerateQuestionExplanationAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<IReadOnlyList<ExerciseOptionDto>>(), It.IsAny<IReadOnlyList<string>>(),
            It.IsAny<string>(), It.IsAny<string?>(), expectedLanguage, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task GenerateExerciseFeedback_AlreadyApprovedSameHash_SkipsQuestion()
    {
        var draft = ExerciseJson.Draft(_assignment.Exercise!.DraftJson);
        var hash = QuestionHasher.ComputeHash(draft.Questions[0]);

        var existingFeedback = new ExerciseQuestionFeedback
        {
            Id = 1,
            AssignmentId = 10,
            QuestionId = "q1",
            QuestionHash = hash,
            Status = QuestionFeedbackStatus.Approved,
            Source = "ai",
            Versions = new List<ExerciseQuestionFeedbackVersion>()
        };

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { existingFeedback }).Object);
        _context.SetupGet(c => c.ExerciseQuestionFeedbackVersions)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedbackVersion>()).Object);

        var aiService = new Mock<IAiFeedbackService>();
        var logger = new Mock<ILogger<GenerateExerciseFeedbackCommandHandler>>();
        var handler = new GenerateExerciseFeedbackCommandHandler(_context.Object, _currentUser.Object, aiService.Object, logger.Object);

        var result = await handler.Handle(new GenerateExerciseFeedbackCommand(10, new List<string> { "q1" }), CancellationToken.None);

        Assert.Equal(0, result.QuestionsGenerated);
        Assert.Equal(1, result.QuestionsSkipped);
        Assert.Contains("q1", result.SkippedQuestionIds);
        aiService.Verify(s => s.GenerateQuestionExplanationAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<IReadOnlyList<ExerciseOptionDto>>(), It.IsAny<IReadOnlyList<string>>(),
            It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task ApproveQuestionFeedback_WhenQuestionHashMismatchesCurrentQuestion_ThrowsConflictException()
    {
        // Feedback has old hash from before question was edited
        var feedback = new ExerciseQuestionFeedback
        {
            Id = 1,
            AssignmentId = 10,
            QuestionId = "q1",
            QuestionHash = "old_stale_hash_from_previous_version",
            AiContentJson = "{\"explanation\":\"Old explanation\"}",
            Status = QuestionFeedbackStatus.NeedsReview,
            Source = "ai",
            Versions = new List<ExerciseQuestionFeedbackVersion>()
        };

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { feedback }).Object);

        var handler = new ApproveQuestionFeedbackCommandHandler(_context.Object, _currentUser.Object);

        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new ApproveQuestionFeedbackCommand(10, "q1"), CancellationToken.None));

        Assert.Contains("question content has changed", ex.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task UpdateQuestionFeedback_RebindsQuestionHashToCurrentQuestion_AllowsSubsequentApproval()
    {
        var feedback = new ExerciseQuestionFeedback
        {
            Id = 1,
            AssignmentId = 10,
            QuestionId = "q1",
            QuestionHash = "old_stale_hash",
            AiContentJson = "{\"explanation\":\"Old explanation\"}",
            Status = QuestionFeedbackStatus.NeedsReview,
            Source = "ai",
            Versions = new List<ExerciseQuestionFeedbackVersion>()
        };

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { feedback }).Object);
        _context.SetupGet(c => c.ExerciseQuestionFeedbackVersions)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedbackVersion>()).Object);

        var updateHandler = new UpdateQuestionFeedbackCommandHandler(_context.Object, _currentUser.Object);
        await updateHandler.Handle(new UpdateQuestionFeedbackCommand(10, "q1", "{\"explanation\":\"Updated mentor explanation\"}"), CancellationToken.None);

        var draft = ExerciseJson.Draft(_assignment.Exercise!.DraftJson);
        var expectedHash = QuestionHasher.ComputeHash(draft.Questions[0]);
        Assert.Equal(expectedHash, feedback.QuestionHash);
        Assert.Equal(QuestionFeedbackStatus.Pending, feedback.Status);

        var approveHandler = new ApproveQuestionFeedbackCommandHandler(_context.Object, _currentUser.Object);
        var approvedItem = await approveHandler.Handle(new ApproveQuestionFeedbackCommand(10, "q1"), CancellationToken.None);

        Assert.Equal(QuestionFeedbackStatus.Approved, approvedItem.Status);
    }

    [Fact]
    public async Task GenerateExerciseFeedback_WhenIndividualQuestionTimesOut_DoesNotCrashAndRecordsFailure()
    {
        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback>()).Object);
        _context.SetupGet(c => c.ExerciseQuestionFeedbackVersions)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedbackVersion>()).Object);

        var aiService = new Mock<IAiFeedbackService>();
        aiService.Setup(s => s.GenerateQuestionExplanationAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<IReadOnlyList<ExerciseOptionDto>>(), It.IsAny<IReadOnlyList<string>>(),
            It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new TimeoutException("AI generation timed out."));

        var logger = new Mock<ILogger<GenerateExerciseFeedbackCommandHandler>>();
        var handler = new GenerateExerciseFeedbackCommandHandler(_context.Object, _currentUser.Object, aiService.Object, logger.Object);

        var result = await handler.Handle(new GenerateExerciseFeedbackCommand(10, new List<string> { "q1" }), CancellationToken.None);

        Assert.Equal(0, result.QuestionsGenerated);
        Assert.Single(result.FailedQuestionIds);
        Assert.Contains("q1", result.FailedQuestionIds);
        Assert.NotNull(result.FailureReasons);
        Assert.Contains("timed out", result.FailureReasons!["q1"], StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task UpdateQuestionFeedback_UnknownQuestionId_ThrowsNotFoundExceptionAndDoesNotSave()
    {
        var feedbacks = new List<ExerciseQuestionFeedback>();
        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(feedbacks).Object);

        var handler = new UpdateQuestionFeedbackCommandHandler(_context.Object, _currentUser.Object);

        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(
                new UpdateQuestionFeedbackCommand(10, "unknown-q999", "{\"explanation\":\"Orphan\"}"),
                CancellationToken.None));

        Assert.Empty(feedbacks);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task UpdateQuestionFeedback_NoExercise_ThrowsConflictExceptionAndDoesNotSave()
    {
        var assignmentWithoutExercise = new Assignment
        {
            Id = 99,
            ClassId = 1,
            Class = _class,
            SkillAreaId = 1,
            Title = "No Exercise",
            Status = AssignmentStatus.Published,
            Exercise = null
        };
        _context.SetupGet(c => c.Assignments)
            .Returns(MockDbSetFactory.Create(new List<Assignment> { assignmentWithoutExercise }).Object);

        var handler = new UpdateQuestionFeedbackCommandHandler(_context.Object, _currentUser.Object);

        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(
                new UpdateQuestionFeedbackCommand(99, "q1", "{\"explanation\":\"Orphan\"}"),
                CancellationToken.None));

        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task GenerateExerciseFeedback_WhenExerciseInReviewStatus_GeneratesFeedback()
    {
        _assignment.Status = AssignmentStatus.Draft;
        _assignment.Exercise!.Status = "review";

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback>()).Object);
        _context.SetupGet(c => c.ExerciseQuestionFeedbackVersions)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedbackVersion>()).Object);

        var aiService = new Mock<IAiFeedbackService>();
        aiService.Setup(s => s.GenerateQuestionExplanationAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(),
                It.IsAny<IReadOnlyList<ExerciseOptionDto>>(), It.IsAny<IReadOnlyList<string>>(),
                It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new QuestionExplanationDto(
                Explanation: "Draft explanation",
                IncorrectOptionExplanations: new Dictionary<string, string> { ["a"] = "No" }));

        var logger = new Mock<ILogger<GenerateExerciseFeedbackCommandHandler>>();
        var handler = new GenerateExerciseFeedbackCommandHandler(_context.Object, _currentUser.Object, aiService.Object, logger.Object);

        var result = await handler.Handle(new GenerateExerciseFeedbackCommand(10, new List<string> { "q1" }), CancellationToken.None);

        Assert.Equal(1, result.QuestionsGenerated);
        Assert.Empty(result.FailedQuestionIds);
        Assert.Contains("q1", result.GeneratedQuestionIds);
    }

    [Theory]
    [InlineData("queued")]
    [InlineData("processing")]
    [InlineData("failed")]
    public async Task GenerateExerciseFeedback_WhenExerciseNotReadyForReview_ThrowsConflictException(string status)
    {
        _assignment.Status = AssignmentStatus.Draft;
        _assignment.Exercise!.Status = status;

        var aiService = new Mock<IAiFeedbackService>();
        var logger = new Mock<ILogger<GenerateExerciseFeedbackCommandHandler>>();
        var handler = new GenerateExerciseFeedbackCommandHandler(_context.Object, _currentUser.Object, aiService.Object, logger.Object);

        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new GenerateExerciseFeedbackCommand(10, new List<string> { "q1" }), CancellationToken.None));
    }

    [Fact]
    public async Task RegenerateQuestionFeedback_WhenExerciseInReviewStatus_RegeneratesSuccessfully()
    {
        _assignment.Status = AssignmentStatus.Draft;
        _assignment.Exercise!.Status = "review";

        var feedback = new ExerciseQuestionFeedback
        {
            Id = 100,
            AssignmentId = 10,
            QuestionId = "q1",
            Status = QuestionFeedbackStatus.Pending,
            Source = "ai",
            AiContentJson = "old ai",
            GenerationAttempt = 1,
            Versions = new List<ExerciseQuestionFeedbackVersion>()
        };

        _context.SetupGet(c => c.ExerciseQuestionFeedbacks)
            .Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { feedback }).Object);

        var aiService = new Mock<IAiFeedbackService>();
        aiService.Setup(s => s.GenerateQuestionExplanationAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(),
                It.IsAny<IReadOnlyList<ExerciseOptionDto>>(), It.IsAny<IReadOnlyList<string>>(),
                It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new QuestionExplanationDto(
                Explanation: "Regenerated draft explanation",
                IncorrectOptionExplanations: new Dictionary<string, string> { ["a"] = "Wrong" }));

        var logger = new Mock<ILogger<RegenerateQuestionFeedbackCommandHandler>>();
        var handler = new RegenerateQuestionFeedbackCommandHandler(_context.Object, _currentUser.Object, aiService.Object, logger.Object);

        var result = await handler.Handle(new RegenerateQuestionFeedbackCommand(10, "q1", Force: false), CancellationToken.None);

        Assert.Equal(QuestionFeedbackStatus.Pending, result.Status);
        Assert.Equal((short)2, feedback.GenerationAttempt);
    }
}
