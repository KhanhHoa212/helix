using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.Commands.DeleteAssessment;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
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
    public async Task Handle_WhenAssessmentHasNoAttempts_DeletesAssessmentAndQuestions()
    {
        // Arrange
        var fixture = AssessmentFixture(attempts: []);
        var handler = new DeleteAssessmentCommandHandler(fixture.Context.Object, fixture.CurrentUser.Object);

        // Act
        var result = await handler.Handle(new DeleteAssessmentCommand(fixture.Assessment.Id), CancellationToken.None);

        // Assert
        Assert.False(result.Archived);
        fixture.Assessments.Verify(s => s.Remove(fixture.Assessment), Times.Once);
        fixture.Questions.Verify(s => s.RemoveRange(It.IsAny<IEnumerable<AssessmentQuestion>>()), Times.Once);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(AssessmentStatus.Draft)]
    [InlineData(AssessmentStatus.Published)]
    public async Task Handle_WhenAssessmentHasAttempts_ArchivesAndKeepsStudentWork(AssessmentStatus status)
    {
        // Arrange
        var fixture = AssessmentFixture(
            attempts: [new AssessmentAttempt { Id = 100, AssessmentId = 10 }, new AssessmentAttempt { Id = 101, AssessmentId = 10 }],
            status: status);
        var handler = new DeleteAssessmentCommandHandler(fixture.Context.Object, fixture.CurrentUser.Object);

        // Act
        var result = await handler.Handle(new DeleteAssessmentCommand(fixture.Assessment.Id), CancellationToken.None);

        // Assert
        Assert.True(result.Archived);
        Assert.Equal(AssessmentStatus.Archived, fixture.Assessment.Status);
        fixture.AssertNothingRemoved();
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenAssessmentWithAttemptsIsAlreadyArchived_StillReportsArchivedAndKeepsStudentWork()
    {
        // Arrange
        var fixture = AssessmentFixture(
            attempts: [new AssessmentAttempt { Id = 100, AssessmentId = 10 }],
            status: AssessmentStatus.Archived);
        var handler = new DeleteAssessmentCommandHandler(fixture.Context.Object, fixture.CurrentUser.Object);

        // Act
        var result = await handler.Handle(new DeleteAssessmentCommand(fixture.Assessment.Id), CancellationToken.None);

        // Assert
        Assert.True(result.Archived);
        Assert.Equal(AssessmentStatus.Archived, fixture.Assessment.Status);
        fixture.AssertNothingRemoved();
    }

    [Fact]
    public async Task Handle_WhenAssessmentWithAttemptsIsDeleted_EnrichesTheAuditWithTheAttemptCount()
    {
        // Arrange
        var fixture = AssessmentFixture(
            attempts: [new AssessmentAttempt { Id = 100, AssessmentId = 10 }, new AssessmentAttempt { Id = 101, AssessmentId = 10 }]);
        var audit = new AuditLog { Action = "Assessment.Deleted" };
        var auditScope = new Mock<IAuditScope>();
        auditScope.SetupGet(s => s.Current).Returns(audit);
        var handler = new DeleteAssessmentCommandHandler(fixture.Context.Object, fixture.CurrentUser.Object, auditScope.Object);

        // Act
        await handler.Handle(new DeleteAssessmentCommand(fixture.Assessment.Id), CancellationToken.None);

        // Assert
        Assert.Contains("2 attempt(s)", audit.Details);
        Assert.Contains("archived", audit.Details);
    }

    [Fact]
    public void AuditMetadata_DescribesAnAssessmentDeletion()
    {
        IAuditableCommand command = new DeleteAssessmentCommand(10);

        Assert.Equal("Assessment.Deleted", command.AuditAction);
        Assert.Equal("Assessment", command.AuditEntityType);
        Assert.Equal("10", command.AuditEntityId);
    }

    private sealed record AssessmentTestFixture(
        Mock<IApplicationDbContext> Context,
        Mock<ICurrentUserService> CurrentUser,
        Assessment Assessment,
        Mock<DbSet<Assessment>> Assessments,
        Mock<DbSet<AssessmentQuestion>> Questions,
        Mock<DbSet<AssessmentAttempt>> Attempts,
        Mock<DbSet<AttemptAnswer>> Answers,
        Mock<DbSet<AssessmentResult>> Results)
    {
        public void AssertNothingRemoved()
        {
            Assessments.Verify(s => s.Remove(It.IsAny<Assessment>()), Times.Never);
            Questions.Verify(s => s.RemoveRange(It.IsAny<IEnumerable<AssessmentQuestion>>()), Times.Never);
            Questions.Verify(s => s.Remove(It.IsAny<AssessmentQuestion>()), Times.Never);
            Attempts.Verify(s => s.RemoveRange(It.IsAny<IEnumerable<AssessmentAttempt>>()), Times.Never);
            Attempts.Verify(s => s.Remove(It.IsAny<AssessmentAttempt>()), Times.Never);
            Answers.Verify(s => s.RemoveRange(It.IsAny<IEnumerable<AttemptAnswer>>()), Times.Never);
            Answers.Verify(s => s.Remove(It.IsAny<AttemptAnswer>()), Times.Never);
            Results.Verify(s => s.RemoveRange(It.IsAny<IEnumerable<AssessmentResult>>()), Times.Never);
            Results.Verify(s => s.Remove(It.IsAny<AssessmentResult>()), Times.Never);
        }
    }

    private static AssessmentTestFixture AssessmentFixture(
        List<AssessmentAttempt> attempts,
        AssessmentStatus status = AssessmentStatus.Published)
    {
        const long actorId = 1;
        const long assessmentId = 10;
        var actor = new User { Id = actorId, Role = UserRole.Coordinator, Status = UserStatus.Active };
        var assessment = new Assessment
        {
            Id = assessmentId,
            Title = "Practice test",
            Purpose = AssessmentPurpose.Practice,
            Status = status,
            CreatedBy = actorId,
        };
        var answers = attempts
            .Select(a => new AttemptAnswer { Id = a.Id * 10, AttemptId = a.Id })
            .ToList();
        var results = attempts
            .Select(a => new AssessmentResult { Id = a.Id, AssessmentId = assessmentId, AttemptId = a.Id })
            .ToList();
        var questions = new List<AssessmentQuestion> { new() { AssessmentId = assessmentId, QuestionId = 1 } };

        var assessments = MockDbSetFactory.Create(new List<Assessment> { assessment });
        var questionSet = MockDbSetFactory.Create(questions);
        var attemptSet = MockDbSetFactory.Create(attempts);
        var answerSet = MockDbSetFactory.Create(answers);
        var resultSet = MockDbSetFactory.Create(results);

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(c => c.Assessments).Returns(assessments.Object);
        context.SetupGet(c => c.AssessmentQuestions).Returns(questionSet.Object);
        context.SetupGet(c => c.AssessmentAttempts).Returns(attemptSet.Object);
        context.SetupGet(c => c.AttemptAnswers).Returns(answerSet.Object);
        context.SetupGet(c => c.AssessmentResults).Returns(resultSet.Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns(actorId.ToString());

        return new AssessmentTestFixture(context, currentUser, assessment, assessments, questionSet, attemptSet, answerSet, resultSet);
    }
}
