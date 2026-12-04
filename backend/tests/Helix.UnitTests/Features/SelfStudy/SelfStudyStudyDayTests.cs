using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.SelfStudy;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.SelfStudy;

/// <summary>A finished self-study session is a study day, like a speaking session or a listening quiz.</summary>
public class SelfStudyStudyDayTests
{
    [Fact]
    public async Task FinishedSessions_CountForTheStreak_OpenAndLeftOnesDoNot()
    {
        var now = new DateTimeOffset(2026, 11, 27, 5, 0, 0, TimeSpan.Zero);
        SelfStudySession Session(string status, int daysAgo) => new()
        {
            StudentId = 10, Status = status, EndedAt = status == SelfStudyStatuses.InProgress ? null : now.AddDays(-daysAgo),
        };
        var context = MockDbSetFactory.CreateContext();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User>
            { new() { Id = 10, FullName = "Student", Email = "s@example.invalid", Role = UserRole.Student, Status = UserStatus.Active } }).Object);
        context.SetupGet(c => c.StudentAiMemories).Returns(MockDbSetFactory.Create(new List<StudentAiMemory>()).Object);
        context.SetupGet(c => c.AiPracticeSessions).Returns(MockDbSetFactory.Create(new List<AiPracticeSession>()).Object);
        context.SetupGet(c => c.Grades).Returns(MockDbSetFactory.Create(new List<Grade>()).Object);
        // The profile and the skill areas are read with the account in one statement.
        context.SetupGet(c => c.LearningProfiles).Returns(MockDbSetFactory.Create(new List<LearningProfile>()).Object);
        context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea>()).Object);
        context.Setup(c => c.HasSelfStudySchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        context.SetupGet(c => c.SelfStudySessions).Returns(MockDbSetFactory.Create(new List<SelfStudySession>
        {
            Session(SelfStudyStatuses.Completed, 0),
            Session(SelfStudyStatuses.Completed, 1),
            Session(SelfStudyStatuses.Abandoned, 2),
            Session(SelfStudyStatuses.InProgress, 0),
        }).Object);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("10");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(now.UtcDateTime);

        var result = await new GetStudentAiContextQueryHandler(context.Object, user.Object, clock.Object)
            .Handle(new GetStudentAiContextQuery(), CancellationToken.None);

        Assert.Equal(2, result.StreakDays);
    }
}
