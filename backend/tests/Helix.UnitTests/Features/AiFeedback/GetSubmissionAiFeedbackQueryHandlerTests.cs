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

    [Fact]
    public async Task Handle_StudentOwner_ReturnsAiFeedbackWithProvisionalFlag()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("30");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _student }).Object);

        var handler = new GetSubmissionAiFeedbackQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionAiFeedbackQuery(600), CancellationToken.None);

        Assert.NotNull(result);
        Assert.Equal(600, result.SubmissionId);
        Assert.Equal(AiFeedbackGenerationStatus.Generated, result.GenerationStatus);
        Assert.Equal(8.5m, result.SuggestedScore);
        Assert.True(result.IsAiProvisional);
        Assert.Null(result.MentorGrade);
        Assert.Equal("gemini-2.5-flash", result.AiModel);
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
    public async Task Handle_ShowScoreImmediatelyFalse_StudentOwner_MasksSuggestedScoreOnly()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("30");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _student }).Object);

        _submission.Assignment.ShowScoreImmediately = false;
        _submission.Assignment.ShowFeedbackImmediately = true;

        var handler = new GetSubmissionAiFeedbackQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionAiFeedbackQuery(600), CancellationToken.None);

        Assert.Null(result.SuggestedScore);
        Assert.NotNull(result.OverallFeedback);
        Assert.NotNull(result.PerQuestionJson);
        Assert.DoesNotContain("\"suggestedPoints\":8.5", result.PerQuestionJson);
    }

    [Fact]
    public async Task Handle_ShowFeedbackImmediatelyFalse_StudentOwner_MasksFeedbackAndKeepsScore()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("30");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _student }).Object);

        _submission.Assignment.ShowScoreImmediately = true;
        _submission.Assignment.ShowFeedbackImmediately = false;

        var handler = new GetSubmissionAiFeedbackQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionAiFeedbackQuery(600), CancellationToken.None);

        Assert.Equal(8.5m, result.SuggestedScore);
        Assert.Null(result.OverallFeedback);
        Assert.Null(result.PerQuestionJson);
    }

    [Fact]
    public async Task Handle_VisibilityDisabled_OnceReturned_RevealsScoreAndFeedback()
    {
        _currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(u => u.UserId).Returns("30");
        _context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { _student }).Object);

        _submission.Assignment.ShowScoreImmediately = false;
        _submission.Assignment.ShowFeedbackImmediately = false;
        _submission.Status = SubmissionStatus.Returned;

        var handler = new GetSubmissionAiFeedbackQueryHandler(_context.Object, _currentUser.Object);
        var result = await handler.Handle(new GetSubmissionAiFeedbackQuery(600), CancellationToken.None);

        Assert.Equal(8.5m, result.SuggestedScore);
        Assert.NotNull(result.OverallFeedback);
        Assert.NotNull(result.PerQuestionJson);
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

