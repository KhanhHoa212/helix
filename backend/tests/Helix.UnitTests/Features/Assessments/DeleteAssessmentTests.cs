using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.Commands.DeleteAssessment;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

public class DeleteAssessmentTests
{
    [Fact]
    public void Validate_WhenIdIsZeroOrNegative_IsInvalid()
    {
        var validator = new DeleteAssessmentCommandValidator();
        var resultZero = validator.Validate(new DeleteAssessmentCommand(0));
        var resultNegative = validator.Validate(new DeleteAssessmentCommand(-5));

        Assert.False(resultZero.IsValid);
        Assert.False(resultNegative.IsValid);
    }

    [Fact]
    public void Validate_WhenIdIsPositive_IsValid()
    {
        var validator = new DeleteAssessmentCommandValidator();
        var result = validator.Validate(new DeleteAssessmentCommand(10));

        Assert.True(result.IsValid);
    }

    [Fact]
    public async Task Handle_WhenAssessmentNotFound_ThrowsNotFoundException()
    {
        const long actorId = 1;
        var actor = new User { Id = actorId, Role = UserRole.Coordinator, Status = UserStatus.Active };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(c => c.Assessments).Returns(MockDbSetFactory.Create(new List<Assessment>()).Object);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns(actorId.ToString());

        var handler = new DeleteAssessmentCommandHandler(context.Object, currentUser.Object);

        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(new DeleteAssessmentCommand(999), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenUserIsStudent_ThrowsForbiddenAccessException()
    {
        const long actorId = 2;
        var actor = new User { Id = actorId, Role = UserRole.Student, Status = UserStatus.Active };
        var assessment = new Assessment { Id = 1, Title = "Test", Purpose = AssessmentPurpose.Practice, CreatedBy = 99 };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(c => c.Assessments).Returns(MockDbSetFactory.Create(new List<Assessment> { assessment }).Object);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns(actorId.ToString());

        var handler = new DeleteAssessmentCommandHandler(context.Object, currentUser.Object);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            handler.Handle(new DeleteAssessmentCommand(1), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenAssessmentExists_RemovesAssessmentAndRelatedRecords()
    {
        // Arrange
        const long actorId = 1;
        var actor = new User { Id = actorId, Role = UserRole.Coordinator, Status = UserStatus.Active };
        const long assessmentId = 10;
        var assessment = new Assessment { Id = assessmentId, Title = "Test to Delete", Purpose = AssessmentPurpose.Practice, CreatedBy = actorId };
        var assessments = new List<Assessment> { assessment };

        var attempt = new AssessmentAttempt { Id = 100, AssessmentId = assessmentId };
        var attempts = new List<AssessmentAttempt> { attempt };

        var answer = new AttemptAnswer { Id = 1000, AttemptId = 100 };
        var answers = new List<AttemptAnswer> { answer };

        var result = new AssessmentResult { Id = 50, AssessmentId = assessmentId };
        var results = new List<AssessmentResult> { result };

        var aq = new AssessmentQuestion { AssessmentId = assessmentId, QuestionId = 1 };
        var questions = new List<AssessmentQuestion> { aq };

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(c => c.Assessments).Returns(MockDbSetFactory.Create(assessments).Object);
        context.SetupGet(c => c.AssessmentAttempts).Returns(MockDbSetFactory.Create(attempts).Object);
        context.SetupGet(c => c.AttemptAnswers).Returns(MockDbSetFactory.Create(answers).Object);
        context.SetupGet(c => c.AssessmentResults).Returns(MockDbSetFactory.Create(results).Object);
        context.SetupGet(c => c.AssessmentQuestions).Returns(MockDbSetFactory.Create(questions).Object);

        context.Setup(c => c.AssessmentAttempts.RemoveRange(It.IsAny<IEnumerable<AssessmentAttempt>>()))
            .Callback<IEnumerable<AssessmentAttempt>>(items =>
            {
                foreach (var item in items.ToList()) attempts.Remove(item);
            });

        context.Setup(c => c.AttemptAnswers.RemoveRange(It.IsAny<IEnumerable<AttemptAnswer>>()))
            .Callback<IEnumerable<AttemptAnswer>>(items =>
            {
                foreach (var item in items.ToList()) answers.Remove(item);
            });

        context.Setup(c => c.AssessmentResults.RemoveRange(It.IsAny<IEnumerable<AssessmentResult>>()))
            .Callback<IEnumerable<AssessmentResult>>(items =>
            {
                foreach (var item in items.ToList()) results.Remove(item);
            });

        context.Setup(c => c.AssessmentQuestions.RemoveRange(It.IsAny<IEnumerable<AssessmentQuestion>>()))
            .Callback<IEnumerable<AssessmentQuestion>>(items =>
            {
                foreach (var item in items.ToList()) questions.Remove(item);
            });

        context.Setup(c => c.Assessments.Remove(It.IsAny<Assessment>()))
            .Callback<Assessment>(item => assessments.Remove(item));

        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns(actorId.ToString());

        var handler = new DeleteAssessmentCommandHandler(context.Object, currentUser.Object);

        // Act
        await handler.Handle(new DeleteAssessmentCommand(assessmentId), CancellationToken.None);

        // Assert
        Assert.Empty(assessments);
        Assert.Empty(attempts);
        Assert.Empty(answers);
        Assert.Empty(results);
        Assert.Empty(questions);
    }
}
