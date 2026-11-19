using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.Commands.DeactivateQuestion;
using Helix.Application.Features.Assessments.Queries.GetAssessmentDetail;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

public class QuestionVersionTests
{
    private static readonly DateTimeOffset QuestionVersion = DateTimeOffset.Parse("2026-10-01T00:00:00Z");
    private static readonly DateTimeOffset AssessmentVersion = QuestionVersion.AddDays(1);

    [Fact]
    public async Task Handle_GetDetail_ReturnsQuestionVersionSeparatelyFromAssessmentVersion()
    {
        var (context, actor, _) = Arrange();
        var handler = new GetAssessmentDetailQueryHandler(context.Object, actor.Object);
        var detail = await handler.Handle(new GetAssessmentDetailQuery(10), CancellationToken.None);
        Assert.Equal(AssessmentVersion, detail.UpdatedAt);
        Assert.Equal(QuestionVersion, Assert.Single(detail.Questions).UpdatedAt);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Handle_Deactivate_RequiresQuestionVersionNotAssessmentVersion(bool stale)
    {
        var (context, actor, question) = Arrange();
        var handler = new DeactivateQuestionCommandHandler(context.Object, actor.Object);
        var command = new DeactivateQuestionCommand(5, stale ? AssessmentVersion : QuestionVersion);
        if (stale)
        {
            var error = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
            Assert.Equal("QUESTION_CHANGED", error.Code);
            Assert.True(question.IsActive);
            context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }
        else
        {
            await handler.Handle(command, CancellationToken.None);
            Assert.False(question.IsActive);
            context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }
    }

    [Fact]
    public async Task Handle_DeactivatePublishedQuestion_PreservesQuestionAndReturnsSpecificCode()
    {
        var (context, actor, question) = Arrange(AssessmentStatus.Published);
        var handler = new DeactivateQuestionCommandHandler(context.Object, actor.Object);
        var error = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(new(5, QuestionVersion), CancellationToken.None));
        Assert.Equal("QUESTION_PUBLISHED_DEACTIVATE", error.Code);
        Assert.True(question.IsActive);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private static (Mock<IApplicationDbContext>, Mock<ICurrentUserService>, Question) Arrange(AssessmentStatus status = AssessmentStatus.Draft)
    {
        var question = new Question {Id = 5, BankId = 3, IsActive = true, UpdatedAt = QuestionVersion};
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create<User>([new() {Id = 1, Role = UserRole.Mentor, Status = UserStatus.Active}]).Object);
        context.SetupGet(c => c.Classes).Returns(MockDbSetFactory.Create<Class>([new() {Id = 7, MentorId = 1}]).Object);
        context.SetupGet(c => c.Questions).Returns(MockDbSetFactory.Create<Question>([question]).Object);
        context.SetupGet(c => c.QuestionBanks).Returns(MockDbSetFactory.Create<QuestionBank>([new() {Id = 3, Type = BankType.Class, ClassId = 7}]).Object);
        context.SetupGet(c => c.Assessments).Returns(MockDbSetFactory.Create<Assessment>([new() {Id = 10, BankId = 3, Purpose = AssessmentPurpose.ClassTest, ClassId = 7, Status = status, UpdatedAt = AssessmentVersion}]).Object);
        context.SetupGet(c => c.AssessmentQuestions).Returns(MockDbSetFactory.Create<AssessmentQuestion>([new() {AssessmentId = 10, QuestionId = 5}]).Object);
        context.SetupGet(c => c.QuestionOptions).Returns(MockDbSetFactory.Create<QuestionOption>([]).Object);
        var actor = new Mock<ICurrentUserService>();
        actor.SetupGet(c => c.IsAuthenticated).Returns(true);
        actor.SetupGet(c => c.UserId).Returns("1");
        return (context, actor, question);
    }
}
