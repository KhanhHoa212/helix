using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.Queries.GetSubmissionAiFeedback;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.AiFeedback;

public class GetSubmissionAiFeedbackQueryHandlerTests
{
    private readonly User _student = new() { Id = 30, Role = UserRole.Student, FullName = "Student A" };
    private readonly User _otherStudent = new() { Id = 31, Role = UserRole.Student, FullName = "Student B" };
    private readonly User _mentor = new() { Id = 10, Role = UserRole.Mentor, FullName = "Mentor M" };

    private readonly Submission _submission;
    private readonly SubmissionAiFeedback _aiFeedback;
    private readonly Mock<ICurrentUserService> _currentUser = new();
    private readonly Mock<IApplicationDbContext> _context = new();

    public GetSubmissionAiFeedbackQueryHandlerTests()
    {
        var @class = new Class { Id = 1, MentorId = 10 };
        var assignment = new Assignment { Id = 100, ClassId = 1, Class = @class, Title = "Essay Assignment" };

        _aiFeedback = new SubmissionAiFeedback
        {
            Id = 1,
            SubmissionId = 600,
            GenerationStatus = AiFeedbackGenerationStatus.Generated,
            SuggestedScore = 8.5m,
            OverallFeedback = "Great essay structure and vocabulary.",
            PerQuestionJson = "[{\"questionId\":\"q1\",\"suggestedPoints\":8.5}]",
            AiModel = "gemini-2.5-flash",
            GeneratedAt = DateTimeOffset.UtcNow
        };

        _submission = new Submission
        {
            Id = 600,
            AssignmentId = 100,
            Assignment = assignment,
            StudentId = 30,
            Student = _student,
            Status = SubmissionStatus.Submitted,
            AiFeedback = _aiFeedback
        };

        _context.SetupGet(c => c.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> { _submission }).Object);
    }

    private void ActAsStudent()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("30");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _student }).Object);
    }

    private void ApproveByMentor()
    {
        _aiFeedback.ReviewStatus = AiFeedbackReviewStatus.Approved;
        _aiFeedback.ReviewedBy = 10;
        _aiFeedback.Reviewer = _mentor;
        _aiFeedback.ReviewedAt = DateTimeOffset.UtcNow;
        _aiFeedback.ReleasedOverallFeedback = "Mentor-reviewed overall feedback.";
        _aiFeedback.ReleasedPerQuestionJson = "[{\"questionId\":\"q1\",\"maxPoints\":10,\"evaluationSummary\":\"Reviewed\"}]";
    }

    [Fact]
    public async Task Handle_StudentOwner_PendingReview_HidesAllAiContentAndScore()
    {
        ActAsStudent();
        _submission.Assignment.ShowScoreImmediately = true;
        _submission.Assignment.ShowFeedbackImmediately = true;

        var handler = new GetSubmissionAiFeedbackQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionAiFeedbackQuery(600), CancellationToken.None);

        Assert.Equal(AiFeedbackGenerationStatus.Generated, result.GenerationStatus);
        Assert.Equal(AiFeedbackReviewStatus.Pending, result.ReviewStatus);
        Assert.Null(result.SuggestedScore);
        Assert.Null(result.OverallFeedback);
        Assert.Null(result.PerQuestionJson);
        Assert.Null(result.AiModel);
        Assert.True(result.IsAiProvisional);
    }

    [Fact]
    public async Task Handle_StudentOwner_Approved_SeesOnlyReleasedContentNeverAiScore()
    {
        ActAsStudent();
        ApproveByMentor();
        _submission.Assignment.ShowScoreImmediately = true;
        _submission.Assignment.ShowFeedbackImmediately = true;

        var handler = new GetSubmissionAiFeedbackQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionAiFeedbackQuery(600), CancellationToken.None);

        Assert.Equal(AiFeedbackReviewStatus.Approved, result.ReviewStatus);
        Assert.Equal("Mentor-reviewed overall feedback.", result.OverallFeedback);
        Assert.Equal(_aiFeedback.ReleasedPerQuestionJson, result.PerQuestionJson);
        Assert.Null(result.SuggestedScore);
        Assert.Null(result.ReleasedOverallFeedback);
        Assert.Null(result.ReleasedPerQuestionJson);
    }

    [Fact]
    public async Task Handle_StudentOwner_ApprovedButScoreHidden_HidesFeedback()
    {
        // Same rule as the exercise review: feedback never shows while the score is hidden.
        ActAsStudent();
        ApproveByMentor();
        _submission.Assignment.ShowScoreImmediately = false;
        _submission.Assignment.ShowFeedbackImmediately = true;

        var handler = new GetSubmissionAiFeedbackQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionAiFeedbackQuery(600), CancellationToken.None);

        Assert.Equal(AiFeedbackReviewStatus.Pending, result.ReviewStatus);
        Assert.Null(result.OverallFeedback);
        Assert.Null(result.PerQuestionJson);
    }

    [Fact]
    public async Task Handle_StudentOwner_ApprovedAndReturned_RevealsReleasedFeedbackDespiteSettings()
    {
        ActAsStudent();
        ApproveByMentor();
        _submission.Assignment.ShowScoreImmediately = false;
        _submission.Assignment.ShowFeedbackImmediately = false;
        _submission.Status = SubmissionStatus.Returned;

        var handler = new GetSubmissionAiFeedbackQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionAiFeedbackQuery(600), CancellationToken.None);

        Assert.Equal("Mentor-reviewed overall feedback.", result.OverallFeedback);
        Assert.False(result.IsAiProvisional);
        Assert.Null(result.SuggestedScore);
    }

    [Fact]
    public async Task Handle_StudentOwner_ReturnedButNotApproved_StillHidesAiContent()
    {
        ActAsStudent();
        _submission.Status = SubmissionStatus.Returned;

        var handler = new GetSubmissionAiFeedbackQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionAiFeedbackQuery(600), CancellationToken.None);

        Assert.Null(result.OverallFeedback);
        Assert.Null(result.PerQuestionJson);
    }

    [Fact]
    public async Task Handle_AssignedMentor_GetsRawAiAndReleasedContentInCamelCase()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("10");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _mentor }).Object);
        ApproveByMentor();
        // Rows written before the casing fix used PascalCase.
        _aiFeedback.PerQuestionJson = "[{\"QuestionId\":\"q1\",\"SuggestedPoints\":8.5,\"MaxPoints\":10,\"EvaluationSummary\":\"Raw\",\"GrammarIssues\":[],\"VocabularyNotes\":[],\"Strengths\":[],\"Improvements\":[]}]";

        var handler = new GetSubmissionAiFeedbackQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionAiFeedbackQuery(600), CancellationToken.None);

        Assert.Equal(8.5m, result.SuggestedScore);
        Assert.Contains("\"questionId\":\"q1\"", result.PerQuestionJson);
        Assert.Contains("\"suggestedPoints\":8.5", result.PerQuestionJson);
        Assert.Equal("Mentor-reviewed overall feedback.", result.ReleasedOverallFeedback);
        Assert.Equal("Mentor M", result.ReviewedByName);
        Assert.Equal(_aiFeedback.UpdatedAt, result.UpdatedAt);
    }

    [Fact]
    public async Task Handle_OtherStudent_ThrowsForbiddenAccessException()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("31");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _otherStudent }).Object);

        var handler = new GetSubmissionAiFeedbackQueryHandler(_context.Object, _currentUser.Object);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            handler.Handle(new GetSubmissionAiFeedbackQuery(600), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_ReturnedSubmission_PopulatesMentorGradeAndSetsProvisionalFalse()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("30");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _student }).Object);

        _submission.Status = SubmissionStatus.Returned;
        _submission.Grades.Add(new Grade
        {
            Id = 50,
            SubmissionId = 600,
            Score = 9.0m,
            IsCurrent = true,
            Feedback = "Well done!"
        });

        var handler = new GetSubmissionAiFeedbackQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionAiFeedbackQuery(600), CancellationToken.None);

        Assert.False(result.IsAiProvisional);
        Assert.Equal(9.0m, result.MentorGrade);
    }

    [Fact]
    public async Task Handle_SubmissionWithoutAiFeedback_ThrowsNotFoundException()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("30");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _student }).Object);

        _submission.AiFeedback = null;

        var handler = new GetSubmissionAiFeedbackQueryHandler(_context.Object, _currentUser.Object);

        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(new GetSubmissionAiFeedbackQuery(600), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_VisibilityDisabled_AssignedMentor_StillSeesFullAiFeedback()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("10");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _mentor }).Object);

        _submission.Assignment.ShowScoreImmediately = false;
        _submission.Assignment.ShowFeedbackImmediately = false;

        var handler = new GetSubmissionAiFeedbackQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionAiFeedbackQuery(600), CancellationToken.None);

        Assert.Equal(8.5m, result.SuggestedScore);
        Assert.NotNull(result.OverallFeedback);
        Assert.NotNull(result.PerQuestionJson);
    }
}

