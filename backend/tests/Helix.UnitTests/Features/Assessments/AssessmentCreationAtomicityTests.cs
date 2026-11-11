using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.Commands.AddQuestion;
using Helix.Application.Features.Assessments.Commands.GeneratePractice;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

public class AssessmentCreationAtomicityTests
{
    [Theory]
    [InlineData(false, false)]
    [InlineData(true, false)]
    [InlineData(false, true)]
    [InlineData(true, true)]
    public async Task GeneratePractice_WithNewOrExistingBank_SavesCompleteGraphOnce(bool existingBank, bool failSave)
    {
        // Arrange
        var (context, user) = Context(UserRole.Student);
        var banks = new List<QuestionBank> { new() { Id = 9, OwnerId = 2, Type = BankType.Practice } };
        if (existingBank) banks.Add(new() { Id = 5, OwnerId = 1, Type = BankType.Practice });
        var assessments = new List<Assessment>();
        context.SetupGet(c => c.QuestionBanks).Returns(MockDbSetFactory.Create(banks).Object);
        context.SetupGet(c => c.Assessments).Returns(MockDbSetFactory.Create(assessments).Object);
        context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment>()).Object);
        context.SetupGet(c => c.Questions).Returns(MockDbSetFactory.Create(new List<Question>
        {
            new() { Id = 11, BankId = 9, SkillAreaId = 1, Level = CourseLevel.Beginner, Visibility = QuestionVisibility.Public, IsActive = true },
            new() { Id = 12, BankId = 9, SkillAreaId = 1, Level = CourseLevel.Beginner, Visibility = QuestionVisibility.Private, IsActive = true }
        }).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() =>
            {
                var assessment = Assert.Single(assessments);
                Assert.Same(Assert.Single(banks, b => b.OwnerId == 1), assessment.Bank);
                Assert.Same(assessment, Assert.Single(assessment.AssessmentQuestions).Assessment);
                Assert.Equal(11, Assert.Single(assessment.AssessmentQuestions).QuestionId);
            }).ReturnsAsync(1);
        if (failSave)
            context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
                .Callback(() => Assert.Single(Assert.Single(assessments).AssessmentQuestions))
                .ThrowsAsync(new DbUpdateException("Simulated link failure"));
        var handler = new GeneratePracticeCommandHandler(context.Object, user.Object);
        var command = new GeneratePracticeCommand(new[] { 1 }, CourseLevel.Beginner, 1, 30);

        // Act / Assert
        if (failSave)
            await Assert.ThrowsAsync<DbUpdateException>(() => handler.Handle(command, CancellationToken.None));
        else
        {
            var result = await handler.Handle(command, CancellationToken.None);
            Assert.Equal(1, result.QuestionCount);
            Assert.Equal(AssessmentStatus.Published, result.Status);
        }
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(BankType.Placement, UserRole.Coordinator, UserStatus.Active)]
    [InlineData(BankType.Class, UserRole.Mentor, UserStatus.Active)]
    [InlineData(BankType.Practice, UserRole.Student, UserStatus.Active)]
    [InlineData(BankType.Practice, UserRole.Coordinator, UserStatus.Inactive)]
    public async Task GeneratePractice_WithPublicContentOutsideCuratedPractice_RejectsWithoutSaving(BankType type, UserRole ownerRole, UserStatus ownerStatus)
    {
        // Arrange: Public must not make placement, class or student-owned content reusable.
        var (context, user) = Context(UserRole.Student);
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User>
        {
            new() { Id = 1, Role = UserRole.Student, Status = UserStatus.Active },
            new() { Id = 2, Role = ownerRole, Status = ownerStatus }
        }).Object);
        context.SetupGet(c => c.QuestionBanks).Returns(MockDbSetFactory.Create(new List<QuestionBank>
        { new() { Id = 9, OwnerId = 2, Type = type } }).Object);
        context.SetupGet(c => c.Assessments).Returns(MockDbSetFactory.Create(new List<Assessment>()).Object);
        context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment>()).Object);
        context.SetupGet(c => c.Questions).Returns(MockDbSetFactory.Create(new List<Question>
        { new() { Id = 11, BankId = 9, SkillAreaId = 1, Level = CourseLevel.Beginner, Visibility = QuestionVisibility.Public, IsActive = true } }).Object);
        var handler = new GeneratePracticeCommandHandler(context.Object, user.Object);

        // Act / Assert
        var error = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(
            new GeneratePracticeCommand(new[] { 1 }, CourseLevel.Beginner, 1, 30), CancellationToken.None));
        Assert.Contains("self-study content", error.Message);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task AddQuestion_WithOptions_SavesQuestionAndAssessmentLinkTogether(bool failSave)
    {
        var (context, user) = Context(UserRole.Student);
        context.SetupGet(c => c.Assessments).Returns(MockDbSetFactory.Create(new List<Assessment>
        {
            new() { Id = 3, BankId = 5, Purpose = AssessmentPurpose.Practice, Status = AssessmentStatus.Draft }
        }).Object);
        context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea> { new() { Id = 1 } }).Object);
        var links = new List<AssessmentQuestion>();
        context.SetupGet(c => c.AssessmentQuestions).Returns(MockDbSetFactory.Create(links).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() =>
            {
                var link = Assert.Single(links);
                Assert.Equal(3, link.AssessmentId);
                Assert.Equal(1, link.Stage);
                Assert.Equal(0, link.Order);
                Assert.Equal(2, link.Question.Options.Count);
                Assert.Equal(5, link.Question.BankId);
                Assert.Equal("New question", link.Question.Content);
            }).ReturnsAsync(1);
        if (failSave)
            context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
                .Callback(() => Assert.Equal(2, Assert.Single(links).Question.Options.Count))
                .ThrowsAsync(new DbUpdateException("Simulated link failure"));
        var handler = new AddQuestionCommandHandler(context.Object, user.Object);
        var command = new AddQuestionCommand(3, 1, CourseLevel.Beginner, QuestionType.SingleChoice,
            " New question ", 1, QuestionVisibility.Private, false, 1, null, null, 0,
            new[] { new QuestionOptionInput(" A ", true), new QuestionOptionInput(" B ", false) });

        if (failSave)
            await Assert.ThrowsAsync<DbUpdateException>(() => handler.Handle(command, CancellationToken.None));
        else
            await handler.Handle(command, CancellationToken.None);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task AddQuestion_ToTheRetiredPlacementTest_IsRejectedWithoutSaving()
    {
        var (context, user) = Context(UserRole.Coordinator);
        context.SetupGet(c => c.Assessments).Returns(MockDbSetFactory.Create(new List<Assessment>
        {
            new() { Id = 3, BankId = 5, Purpose = AssessmentPurpose.Placement, Status = AssessmentStatus.Draft }
        }).Object);
        var handler = new AddQuestionCommandHandler(context.Object, user.Object);
        var command = new AddQuestionCommand(3, 1, CourseLevel.Beginner, QuestionType.SingleChoice,
            "New question", 1, QuestionVisibility.PlacementOnly, false, 3, null, null, 0,
            new[] { new QuestionOptionInput("A", true), new QuestionOptionInput("B", false) });

        var error = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));

        Assert.Equal("CATALOG_LEGACY_PLACEMENT_RETIRED", error.Code);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private static (Mock<IApplicationDbContext> Context, Mock<ICurrentUserService> User) Context(UserRole role)
    {
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User>
        {
            new() { Id = 1, Role = role, Status = UserStatus.Active },
            new() { Id = 2, Role = UserRole.Coordinator, Status = UserStatus.Active }
        }).Object);
        context.SetupGet(c => c.AssessmentQuestions).Returns(MockDbSetFactory.Create(new List<AssessmentQuestion>()).Object);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("1");
        return (context, user);
    }
}
