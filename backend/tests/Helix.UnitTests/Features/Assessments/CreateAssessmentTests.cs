using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.Commands.CreateAssessment;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

public class CreateAssessmentTests
{
    private static CreateAssessmentCommand ValidCommand(int? questionCount = null) => new(
        Title: "Placement Test",
        Description: "Description",
        Purpose: AssessmentPurpose.Placement,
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
        var actor = new User { Id = actorId, Role = UserRole.Coordinator, Status = UserStatus.Active };
        var bank = new QuestionBank
        {
            Id = bankId,
            Name = "Bank 1",
            Type = BankType.Placement,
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
        var assessmentQuestions = new List<AssessmentQuestion>();

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(c => c.QuestionBanks).Returns(MockDbSetFactory.Create(new List<QuestionBank> { bank }).Object);
        context.SetupGet(c => c.Questions).Returns(MockDbSetFactory.Create(questions).Object);
        context.SetupGet(c => c.Assessments).Returns(MockDbSetFactory.Create(assessments).Object);
        context.SetupGet(c => c.AssessmentQuestions).Returns(MockDbSetFactory.Create(assessmentQuestions).Object);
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
        Assert.Equal("Placement Test", result.Title);
        Assert.Single(assessments);
        Assert.Equal(2, assessmentQuestions.Count);
        Assert.All(assessmentQuestions, aq => Assert.NotEqual(4, aq.QuestionId)); // Inactive excluded
    }
}
