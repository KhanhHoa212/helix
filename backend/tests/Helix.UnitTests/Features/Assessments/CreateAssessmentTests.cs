using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.Commands.CreateAssessment;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

public class CreateAssessmentTests
{
    private static CreateAssessmentCommand ValidCommand(int? questionCount = null) => new(
        Title: "Practice Test",
        Description: "Description",
        Purpose: AssessmentPurpose.Practice,
        BankId: 5,
        ClassId: null,
        ProgramId: null,
        TimeLimitMinutes: 30,
        MaxAttempts: 1,
        ElementaryThreshold: 40,
        IntermediateThreshold: 70,
        IsStaged: false,
        BranchThreshold: 50,
        Deadline: null,
        QuestionCount: questionCount);

    [Fact]
    public void Validate_WhenQuestionCountExceedsLimit_IsInvalid()
    {
        var validator = new CreateAssessmentCommandValidator();
        var command = ValidCommand(501);

        var result = validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateAssessmentCommand.QuestionCount));
    }

    [Fact]
    public void Validate_WhenQuestionCountIsZero_IsInvalid()
    {
        var validator = new CreateAssessmentCommandValidator();
        var command = ValidCommand(0);

        var result = validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateAssessmentCommand.QuestionCount));
    }

    [Fact]
    public void Validate_WhenQuestionCountIsValid_IsValid()
    {
        var validator = new CreateAssessmentCommandValidator();
        var command = ValidCommand(25);

        var result = validator.Validate(command);

        Assert.True(result.IsValid);
    }

    [Fact]
    public async Task Handle_WithQuestionCountAndBank_RandomlyPicksQuestions()
    {
        // Arrange
        const long bankId = 5;
        const long actorId = 1;
        var actor = new User { Id = actorId, Role = UserRole.Student, Status = UserStatus.Active };
        var bank = new QuestionBank
        {
            Id = bankId,
            Name = "Bank 1",
            Type = BankType.Practice,
            OwnerId = actorId,
            IsLocked = false
        };

        var questions = new List<Question>
        {
            new() { Id = 1, BankId = bankId, Content = "Q1", IsActive = true, SkillAreaId = 1, Level = CourseLevel.Beginner, Type = QuestionType.SingleChoice, Points = 1 },
            new() { Id = 2, BankId = bankId, Content = "Q2", IsActive = true, SkillAreaId = 1, Level = CourseLevel.Beginner, Type = QuestionType.SingleChoice, Points = 1 },
            new() { Id = 3, BankId = bankId, Content = "Q3", IsActive = true, SkillAreaId = 1, Level = CourseLevel.Beginner, Type = QuestionType.SingleChoice, Points = 1 },
            new() { Id = 4, BankId = bankId, Content = "Q4", IsActive = false, SkillAreaId = 1, Level = CourseLevel.Beginner, Type = QuestionType.SingleChoice, Points = 1 } // inactive
        };

        var assessments = new List<Assessment>();

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(c => c.QuestionBanks).Returns(MockDbSetFactory.Create(new List<QuestionBank> { bank }).Object);
        context.SetupGet(c => c.Questions).Returns(MockDbSetFactory.Create(questions).Object);
        context.SetupGet(c => c.Assessments).Returns(MockDbSetFactory.Create(assessments).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns(actorId.ToString());

        var handler = new CreateAssessmentCommandHandler(context.Object, currentUser.Object);
        var command = ValidCommand(2);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal("Practice Test", result.Title);
        Assert.Single(assessments);
        var saved = Assert.Single(assessments);
        Assert.Equal(2, saved.AssessmentQuestions.Count);
        Assert.Equal(2, result.QuestionCount);
        Assert.All(saved.AssessmentQuestions, aq => Assert.NotEqual(4, aq.QuestionId)); // Inactive excluded
        Assert.Equal(2, saved.AssessmentQuestions.Select(aq => aq.QuestionId).Distinct().Count());
        Assert.Equal(new[] { 0, 1 }, saved.AssessmentQuestions.Select(aq => aq.Order));
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(0, 1)]
    [InlineData(10, 20)]
    public async Task Handle_WhenBankHasTooFewActiveQuestions_RejectsBeforeAddingOrSaving(int activeCount, int requested)
    {
        var (context, handler, assessments) = CreateHandler(activeCount);

        await Assert.ThrowsAsync<ValidationException>(() => handler.Handle(ValidCommand(requested), CancellationToken.None));

        Assert.Empty(assessments);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenSaveFails_DoesNotCommitAnEarlierPartialDraft()
    {
        var (context, handler, assessments) = CreateHandler(10);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() => Assert.Equal(5, Assert.Single(assessments).AssessmentQuestions.Count))
            .ThrowsAsync(new DbUpdateException("Simulated persistence failure"));

        await Assert.ThrowsAsync<DbUpdateException>(() => handler.Handle(ValidCommand(5), CancellationToken.None));

        // The complete graph reaches the same EF SaveChanges transaction; there is no earlier commit.
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WithoutAutoSelection_CreatesOneEmptyDraft()
    {
        var (context, handler, assessments) = CreateHandler(0);

        var result = await handler.Handle(ValidCommand(), CancellationToken.None);

        Assert.Empty(Assert.Single(assessments).AssessmentQuestions);
        Assert.Equal(AssessmentStatus.Draft, result.Status);
        Assert.Equal(0, result.QuestionCount);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_ForTheRetiredPlacementTest_IsRejectedWithoutWriting()
    {
        var (context, handler, assessments) = CreateHandler(10);
        var command = ValidCommand(5) with { Purpose = AssessmentPurpose.Placement };

        var error = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));

        Assert.Equal("CATALOG_LEGACY_PLACEMENT_RETIRED", error.Code);
        Assert.Empty(assessments);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private static (Mock<IApplicationDbContext> Context, CreateAssessmentCommandHandler Handler, List<Assessment> Assessments)
        CreateHandler(int activeCount)
    {
        var actor = new User { Id = 1, Role = UserRole.Student, Status = UserStatus.Active };
        var assessments = new List<Assessment>();
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(c => c.QuestionBanks).Returns(MockDbSetFactory.Create(new List<QuestionBank>
        {
            new() { Id = 5, Name = "Practice", Type = BankType.Practice, OwnerId = 1 }
        }).Object);
        context.SetupGet(c => c.Questions).Returns(MockDbSetFactory.Create(
            Enumerable.Range(1, activeCount).Select(i => new Question { Id = i, BankId = 5, IsActive = true }).ToList()).Object);
        context.SetupGet(c => c.Assessments).Returns(MockDbSetFactory.Create(assessments).Object);
        context.SetupGet(c => c.AssessmentQuestions).Returns(MockDbSetFactory.Create(new List<AssessmentQuestion>()).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("1");
        return (context, new CreateAssessmentCommandHandler(context.Object, user.Object), assessments);
    }
}
