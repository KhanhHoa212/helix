using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.Submissions.Queries.GetSubmissionExerciseReview;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.Submissions;

public class GetSubmissionExerciseReviewQueryHandlerTests
{
    private readonly User _student = new()
    {
        Id = 20,
        Role = UserRole.Student,
        Status = UserStatus.Active,
        FullName = "Student John"
    };

    private readonly User _otherStudent = new()
    {
        Id = 21,
        Role = UserRole.Student,
        Status = UserStatus.Active,
        FullName = "Student Bob"
    };

    private readonly User _mentor = new()
    {
        Id = 5,
        Role = UserRole.Mentor,
        Status = UserStatus.Active,
        FullName = "Mentor Jane"
    };

    private readonly ExerciseQuestionDto _q1;
    private readonly ExerciseQuestionDto _q2;
    private readonly ExerciseQuestionDto _qEssay;
    private readonly Assignment _assignment;
    private readonly Submission _submission;
    private readonly ExerciseQuestionFeedback _fbQ2;

    private readonly Mock<ICurrentUserService> _currentUser = new();
    private readonly Mock<IApplicationDbContext> _context = new();

    public GetSubmissionExerciseReviewQueryHandlerTests()
    {
        _q1 = new("q1", "SingleChoice", "What is capital of France?", "Context",
            new List<ExerciseOptionDto> { new("a", "Paris"), new("b", "London") },
            new List<string> { "a" }, 2m, 1);

        _q2 = new("q2", "SingleChoice", "What is 5*5?", "Context",
            new List<ExerciseOptionDto> { new("opt1", "20"), new("opt2", "25") },
            new List<string> { "opt2" }, 3m, 1);

        _qEssay = new("q3", "Essay", "Write about your dream job", "Context",
            new List<ExerciseOptionDto>(),
            new List<string>(), 5m, 1);

        var draft = new ExerciseDraftDto(new List<ExerciseQuestionDto> { _q1, _q2, _qEssay });
        var draftJson = JsonSerializer.Serialize(draft);

        var @class = new Class { Id = 1, MentorId = 5, Name = "English 101" };
        _assignment = new Assignment
        {
            Id = 100,
            ClassId = 1,
            Class = @class,
            Title = "Midterm Quiz",
            Status = AssignmentStatus.Published,
            Exercise = new AssignmentExercise
            {
                AssignmentId = 100,
                Status = "approved",
                DraftJson = draftJson
            }
        };

        // Student answered q1 correctly ("a"), q2 incorrectly ("opt1"), and wrote an essay for q3
        var studentAnswers = new List<ExerciseAnswerDto>
        {
            new("q1", "a"),
            new("q2", "opt1"),
            new("q3", "I want to be an engineer.")
        };

        _submission = new Submission
        {
            Id = 500,
            AssignmentId = 100,
            Assignment = _assignment,
            StudentId = 20,
            Student = _student,
            AttemptNumber = 1,
            SubmittedAt = DateTimeOffset.UtcNow,
            Status = SubmissionStatus.Submitted,
            ExerciseAnswersJson = JsonSerializer.Serialize(studentAnswers)
        };

        // Approved feedback for q2
        var q2Explanation = new QuestionExplanationDto(
            Explanation: "5 multiplied by 5 is 25.",
            IncorrectOptionExplanations: new Dictionary<string, string> { { "opt1", "20 is 5*4, not 5*5." } },
            RelatedKnowledge: "Multiplication tables",
            CommonMisconceptions: "Confusing 5*4 and 5*5",
            ScoringGuide: "Mentor only scoring rubric",
            KeyExpectedPoints: new List<string> { "Rubric point" }
        );

        _fbQ2 = new ExerciseQuestionFeedback
        {
            Id = 1,
            AssignmentId = 100,
            QuestionId = "q2",
            QuestionHash = QuestionHasher.ComputeHash(_q2),
            Status = QuestionFeedbackStatus.Approved,
            AiContentJson = JsonSerializer.Serialize(q2Explanation),
            MentorContentJson = null
        };

        _context.SetupGet(c => c.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> { _submission }).Object);
        _context.SetupGet(c => c.ExerciseQuestionFeedbacks).Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback> { _fbQ2 }).Object);
    }

    [Fact]
    public async Task Handle_StudentOwner_ReturnsReviewWithApprovedFeedbackForWrongAnswerOnly()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("20");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _student }).Object);

        var handler = new GetSubmissionExerciseReviewQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionExerciseReviewQuery(500), CancellationToken.None);

        Assert.Equal(500, result.SubmissionId);
        Assert.Equal(2m, result.EarnedPoints); // only q1 earned points
        Assert.Equal(10m, result.PossiblePoints);
        Assert.True(result.RequiresManualGrading);
        Assert.Equal(3, result.Questions.Count);

        // Q1: Correct -> feedback is null
        var q1Review = result.Questions.Single(q => q.QuestionId == "q1");
        Assert.True(q1Review.IsCorrect);
        Assert.Equal(2m, q1Review.EarnedPoints);
        Assert.Equal("Evaluated", q1Review.Status);
        Assert.Null(q1Review.Feedback);

        // Q2: Incorrect -> feedback is populated from approved mentor feedback without mentor-only rubric fields
        var q2Review = result.Questions.Single(q => q.QuestionId == "q2");
        Assert.False(q2Review.IsCorrect);
        Assert.Equal(0m, q2Review.EarnedPoints);
        Assert.Equal("Evaluated", q2Review.Status);
        Assert.NotNull(q2Review.Feedback);
        Assert.Equal("5 multiplied by 5 is 25.", q2Review.Feedback!.Explanation);
        Assert.Equal("20 is 5*4, not 5*5.", q2Review.Feedback!.SelectedOptionExplanation);
        Assert.Equal("Multiplication tables", q2Review.Feedback!.RelatedKnowledge);
        Assert.Equal("Confusing 5*4 and 5*5", q2Review.Feedback!.CommonMisconceptions);

        // Q3: Essay -> Status is PendingMentor, IsCorrect is null, Feedback is null
        var q3Review = result.Questions.Single(q => q.QuestionId == "q3");
        Assert.Null(q3Review.IsCorrect);
        Assert.Equal(0m, q3Review.EarnedPoints);
        Assert.Equal("PendingMentor", q3Review.Status);
        Assert.Null(q3Review.Feedback);
    }

    [Fact]
    public async Task Handle_OtherStudent_ThrowsForbiddenAccessException()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("21");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _otherStudent }).Object);

        var handler = new GetSubmissionExerciseReviewQueryHandler(_context.Object, _currentUser.Object);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            handler.Handle(new GetSubmissionExerciseReviewQuery(500), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_AssignedMentor_CanViewReview()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("5");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _mentor }).Object);

        var handler = new GetSubmissionExerciseReviewQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionExerciseReviewQuery(500), CancellationToken.None);

        Assert.NotNull(result);
        Assert.Equal(500, result.SubmissionId);
    }

    [Fact]
    public async Task Handle_StaleQuestionHash_SuppressesFeedback()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("20");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _student }).Object);

        // Change hash on feedback record to simulate stale question feedback
        _fbQ2.QuestionHash = "stale_hash_12345";

        var handler = new GetSubmissionExerciseReviewQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionExerciseReviewQuery(500), CancellationToken.None);

        var q2Review = result.Questions.Single(q => q.QuestionId == "q2");
        Assert.False(q2Review.IsCorrect);
        Assert.Null(q2Review.Feedback); // suppressed due to hash mismatch
    }

    [Fact]
    public async Task Handle_WithdrawnSubmission_ThrowsConflictException()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("20");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _student }).Object);

        _submission.Status = SubmissionStatus.NotSubmitted;

        var handler = new GetSubmissionExerciseReviewQueryHandler(_context.Object, _currentUser.Object);

        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new GetSubmissionExerciseReviewQuery(500), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_ShowScoreImmediatelyFalse_BeforeReturned_HidesScoresCorrectnessAndFeedback()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("20");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _student }).Object);

        _assignment.ShowScoreImmediately = false;
        _assignment.ShowFeedbackImmediately = true;

        var handler = new GetSubmissionExerciseReviewQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionExerciseReviewQuery(500), CancellationToken.None);

        Assert.False(result.ScoreVisible);
        Assert.False(result.FeedbackVisible);
        Assert.Null(result.EarnedPoints);
        Assert.All(result.Questions, q =>
        {
            Assert.Null(q.EarnedPoints);
            Assert.Null(q.IsCorrect);
            Assert.Equal("PendingMentor", q.Status);
            Assert.Null(q.Feedback);
        });
    }

    [Fact]
    public async Task Handle_ShowScoreTrue_ShowFeedbackFalse_BeforeReturned_ShowsScoreHidesFeedback()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("20");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _student }).Object);

        _assignment.ShowScoreImmediately = true;
        _assignment.ShowFeedbackImmediately = false;

        var handler = new GetSubmissionExerciseReviewQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionExerciseReviewQuery(500), CancellationToken.None);

        Assert.True(result.ScoreVisible);
        Assert.False(result.FeedbackVisible);
        Assert.Equal(2m, result.EarnedPoints);
        var q2Review = result.Questions.Single(q => q.QuestionId == "q2");
        Assert.False(q2Review.IsCorrect);
        Assert.Null(q2Review.Feedback);
    }

    [Fact]
    public async Task Handle_VisibilityDisabled_OnceReturned_ShowsScoresAndFeedback()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("20");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _student }).Object);

        _assignment.ShowScoreImmediately = false;
        _assignment.ShowFeedbackImmediately = false;
        _submission.Status = SubmissionStatus.Returned;

        var handler = new GetSubmissionExerciseReviewQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionExerciseReviewQuery(500), CancellationToken.None);

        Assert.True(result.ScoreVisible);
        Assert.True(result.FeedbackVisible);
        Assert.Equal(2m, result.EarnedPoints);
        var q2Review = result.Questions.Single(q => q.QuestionId == "q2");
        Assert.False(q2Review.IsCorrect);
        Assert.NotNull(q2Review.Feedback);
    }

    [Fact]
    public async Task Handle_ReturnedWithCurrentGrade_ExposesOfficialScoreAndMentorFeedback()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("20");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _student }).Object);

        _assignment.ShowScoreImmediately = false;
        _assignment.ShowFeedbackImmediately = false;
        _submission.Status = SubmissionStatus.Returned;
        _submission.Grades.Add(new Grade
        {
            Id = 900,
            SubmissionId = 500,
            Score = 8.5m,
            Feedback = "Well-written essay, review Q2 multiplication.",
            IsCurrent = true,
            GradedAt = DateTimeOffset.UtcNow
        });

        var handler = new GetSubmissionExerciseReviewQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionExerciseReviewQuery(500), CancellationToken.None);

        Assert.True(result.ScoreVisible);
        Assert.True(result.FeedbackVisible);
        Assert.Equal(8.5m, result.OfficialScore);
        Assert.Equal("Returned", result.SubmissionStatus);
        Assert.Equal("Well-written essay, review Q2 multiplication.", result.MentorFeedback);
    }

    [Fact]
    public async Task Handle_VisibilityDisabled_AssignedMentor_StillSeesFullReview()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("5");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _mentor }).Object);

        _assignment.ShowScoreImmediately = false;
        _assignment.ShowFeedbackImmediately = false;

        var handler = new GetSubmissionExerciseReviewQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionExerciseReviewQuery(500), CancellationToken.None);

        Assert.True(result.ScoreVisible);
        Assert.True(result.FeedbackVisible);
        Assert.Equal(2m, result.EarnedPoints);
        var q2Review = result.Questions.Single(q => q.QuestionId == "q2");
        Assert.NotNull(q2Review.Feedback);
    }
}

