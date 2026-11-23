using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.Commands.CreateBank;
using Helix.Application.Features.Assessments.Commands.DeactivateQuestion;
using Helix.Application.Features.Assessments.Commands.DeleteAssessment;
using Helix.Application.Features.Assessments.Commands.PublishAssessment;
using Helix.Application.Features.Assessments.Commands.ReorderAssessmentQuestions;
using Helix.Application.Features.Assessments.Commands.StartAttempt;
using Helix.Application.Features.Assessments.Commands.UpdateAssessment;
using Helix.Application.Features.Assessments.Commands.UpdateQuestion;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

// The older fixed-paper Placement test is retired: it cannot be created, edited, published, deleted or started,
// while its stored attempts and results are never touched. Adaptive Placement is the only placement flow.
public class LegacyPlacementRetirementTests
{
    private const string RetiredCode = "CATALOG_LEGACY_PLACEMENT_RETIRED";
    private static readonly DateTimeOffset Stamp = new(2026, 11, 10, 8, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task UpdateAssessment_OfThePlacementTest_IsRejected()
    {
        var (context, user) = Fixture(UserRole.Coordinator, assessment: Placement());

        var command = new UpdateAssessmentCommand(3, "Renamed", null, 30, 40, 70, false, 50, null, Stamp);

        await AssertRetired(context, () => new UpdateAssessmentCommandHandler(context.Object, user.Object).Handle(command, default));
    }

    [Fact]
    public async Task PublishAssessment_OfThePlacementTest_IsRejected()
    {
        var (context, user) = Fixture(UserRole.Coordinator, assessment: Placement());

        await AssertRetired(context, () => new PublishAssessmentCommandHandler(context.Object, user.Object)
            .Handle(new PublishAssessmentCommand(3, Stamp), default));
    }

    [Fact]
    public async Task ReorderQuestions_OfThePlacementTest_IsRejected()
    {
        var (context, user) = Fixture(UserRole.Coordinator, assessment: Placement());

        await AssertRetired(context, () => new ReorderAssessmentQuestionsCommandHandler(context.Object, user.Object)
            .Handle(new ReorderAssessmentQuestionsCommand(3, [1, 2], Stamp), default));
    }

    [Fact]
    public async Task DeleteAssessment_OfThePlacementTest_IsRejectedAndKeepsAttemptsAndResults()
    {
        var (context, user) = Fixture(UserRole.Coordinator, assessment: Placement());

        await AssertRetired(context, () => new DeleteAssessmentCommandHandler(context.Object, user.Object)
            .Handle(new DeleteAssessmentCommand(3), default));

        // Deleting used to remove the attempts, answers and results of every student who had taken the test.
        context.VerifyGet(c => c.AssessmentAttempts, Times.Never);
        context.VerifyGet(c => c.AssessmentResults, Times.Never);
        context.VerifyGet(c => c.AttemptAnswers, Times.Never);
    }

    [Fact]
    public async Task CreateBank_OfThePlacementType_IsRejected()
    {
        var (context, user) = Fixture(UserRole.Coordinator);

        await AssertRetired(context, () => new CreateBankCommandHandler(context.Object, user.Object)
            .Handle(new CreateBankCommand("Placement Bank", BankType.Placement, null, null), default));
    }

    [Fact]
    public async Task UpdateQuestion_InAPlacementBank_IsRejected()
    {
        var (context, user) = Fixture(UserRole.Coordinator, bank: PlacementBank(), question: new Question { Id = 7, BankId = 5, IsActive = true });
        var command = new UpdateQuestionCommand(7, "Changed", 1, QuestionType.SingleChoice, false, null, null, 0, [], Stamp);

        await AssertRetired(context, () => new UpdateQuestionCommandHandler(context.Object, user.Object).Handle(command, default));
    }

    [Fact]
    public async Task DeactivateQuestion_InAPlacementBank_IsRejected()
    {
        var (context, user) = Fixture(UserRole.Coordinator, bank: PlacementBank(), question: new Question { Id = 7, BankId = 5, IsActive = true });

        await AssertRetired(context, () => new DeactivateQuestionCommandHandler(context.Object, user.Object)
            .Handle(new DeactivateQuestionCommand(7, Stamp), default));
    }

    [Fact]
    public async Task StartAttempt_ForThePlacementTest_RejectsANewAttempt()
    {
        var (context, user) = Fixture(UserRole.Student, assessment: Placement(AssessmentStatus.Published));
        context.SetupGet(c => c.AssessmentAttempts).Returns(MockDbSetFactory.Create(new List<AssessmentAttempt>()).Object);

        await AssertRetired(context, () => new StartAttemptCommandHandler(context.Object, user.Object)
            .Handle(new StartAttemptCommand(3), default));
    }

    [Fact]
    public async Task StartAttempt_ForThePlacementTest_StillResumesAnAttemptThatWasAlreadyStarted()
    {
        var (context, user) = Fixture(UserRole.Student, assessment: Placement(AssessmentStatus.Published));
        context.SetupGet(c => c.AssessmentAttempts).Returns(MockDbSetFactory.Create(new List<AssessmentAttempt>
        {
            new() { Id = 41, AssessmentId = 3, StudentId = 1, AttemptNumber = 1, Status = AttemptStatus.InProgress, StartedAt = Stamp }
        }).Object);
        context.SetupGet(c => c.AssessmentQuestions).Returns(MockDbSetFactory.Create(new List<AssessmentQuestion>()).Object);
        context.SetupGet(c => c.Questions).Returns(MockDbSetFactory.Create(new List<Question>()).Object);

        var result = await new StartAttemptCommandHandler(context.Object, user.Object).Handle(new StartAttemptCommand(3), default);

        Assert.Equal(41, result.AttemptId);
    }

    private static async Task AssertRetired(Mock<IApplicationDbContext> context, Func<Task> act)
    {
        var error = await Assert.ThrowsAsync<ConflictException>(act);

        Assert.Equal(RetiredCode, error.Code);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private static Assessment Placement(AssessmentStatus status = AssessmentStatus.Draft) => new()
    {
        Id = 3, BankId = 5, Purpose = AssessmentPurpose.Placement, Status = status, TimeLimitMinutes = 30, UpdatedAt = Stamp
    };

    private static QuestionBank PlacementBank() => new() { Id = 5, Name = "Placement", Type = BankType.Placement };

    private static (Mock<IApplicationDbContext> Context, Mock<ICurrentUserService> User) Fixture(
        UserRole role, Assessment? assessment = null, QuestionBank? bank = null, Question? question = null)
    {
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User>
        {
            new() { Id = 1, Role = role, Status = UserStatus.Active }
        }).Object);
        context.SetupGet(c => c.Assessments).Returns(MockDbSetFactory.Create(assessment is null ? new List<Assessment>() : [assessment]).Object);
        context.SetupGet(c => c.QuestionBanks).Returns(MockDbSetFactory.Create(bank is null ? new List<QuestionBank>() : [bank]).Object);
        context.SetupGet(c => c.Questions).Returns(MockDbSetFactory.Create(question is null ? new List<Question>() : [question]).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("1");
        return (context, user);
    }
}
