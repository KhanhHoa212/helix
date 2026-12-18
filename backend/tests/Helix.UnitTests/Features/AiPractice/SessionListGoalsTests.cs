using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiPracticeSessions;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>The history list shows "Turn 3 of 8" and "1 of 4 goals", so it must carry both.</summary>
public class SessionListGoalsTests
{
    [Fact]
    public async Task List_ActiveFreeChat_FiltersByStudentAndScenarioBeforePaging()
    {
        var sessions = new List<AiPracticeSession>
        {
            new() { Id = 1, StudentId = 10, ScenarioId = "free-chat", Status = "Active" },
            new() { Id = 2, StudentId = 10, ScenarioId = "free-chat", Status = "Completed" },
            new() { Id = 3, StudentId = 10, ScenarioId = "intro", Status = "Active" },
            new() { Id = 4, StudentId = 11, ScenarioId = "free-chat", Status = "Active" }
        };
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.AiPracticeSessions).Returns(sessions.BuildMockDbSet().Object);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("10");

        var result = await new GetStudentAiPracticeSessionsQueryHandler(context.Object, user.Object)
            .Handle(new GetStudentAiPracticeSessionsQuery(1, 1, "Active", "free-chat"), CancellationToken.None);

        Assert.Equal(1, result.TotalCount);
        Assert.Equal(1, Assert.Single(result.Items).Id);
    }

    [Fact]
    public async Task List_CarriesTurnBudgetAndGoalCounts()
    {
        var goals = AiCallPlan.CreateObjectives(["Say your name", "Say where you live", "Ask a question"], baseTurns: 8);
        AiCallPlan.MarkCompleted(goals, [1], atTurn: 1);
        var session = new AiPracticeSession
        {
            Id = 1, StudentId = 10, Status = "Active", ScenarioId = "intro", ScenarioTitle = "Intro",
            AiRole = "Teacher", CefrLevel = "A1", TargetSkillName = "Speaking",
            MaxUserTurns = 8, ObjectivesJson = AiCallPlan.SerializeObjectives(goals), Turns = []
        };
        var legacy = new AiPracticeSession
        {
            Id = 2, StudentId = 10, Status = "Completed", ScenarioId = "old", ScenarioTitle = "Old",
            AiRole = "Friend", CefrLevel = "A2", TargetSkillName = "Speaking", Turns = []
        };

        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.AiPracticeSessions).Returns(new List<AiPracticeSession> { session, legacy }.BuildMockDbSet().Object);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("10");

        var result = await new GetStudentAiPracticeSessionsQueryHandler(context.Object, user.Object)
            .Handle(new GetStudentAiPracticeSessionsQuery(), CancellationToken.None);

        var active = result.Items.Single(i => i.Id == 1);
        Assert.Equal(8, active.MaxUserTurns);
        Assert.Equal(1, active.GoalsDone);
        Assert.Equal(3, active.GoalsTotal);

        var old = result.Items.Single(i => i.Id == 2);
        Assert.Equal(0, old.MaxUserTurns);
        Assert.Equal(0, old.GoalsTotal);
    }
}
