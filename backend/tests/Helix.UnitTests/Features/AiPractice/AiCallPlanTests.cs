using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.ExtendAiPracticeSession;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;
using Helix.Infrastructure.Services;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class AiCallPlanTests
{
    private static AiPracticeSession Session(int maxTurns, bool extended = false, params string[] goals) => new()
    {
        Id = 1,
        StudentId = 10,
        Status = "Active",
        CefrLevel = "A2",
        MaxUserTurns = maxTurns,
        IsExtended = extended,
        ObjectivesJson = AiCallPlan.SerializeObjectives(AiCallPlan.CreateObjectives(goals))
    };

    [Theory]
    [InlineData("A1", 8)]
    [InlineData("a2", 10)]
    [InlineData("B1", 14)]
    [InlineData("B2", 16)]
    [InlineData(null, 10)]
    public void BaseTurnsForLevel_GrowsWithLevel(string? level, int expected) =>
        Assert.Equal(expected, AiCallPlan.BaseTurnsForLevel(level));

    [Fact]
    public void CreateObjectives_TrimsDropsBlanksAndDuplicates_AndCapsAtFive()
    {
        var goals = AiCallPlan.CreateObjectives([" Greet ", "", "greet", "Order", "Ask price", "Pay", "Say bye", "Extra"]);
        Assert.Equal(["Greet", "Order", "Ask price", "Pay", "Say bye"], goals.Select(g => g.Text));
    }

    [Fact]
    public void MarkCompleted_IgnoresUnknownAndAlreadyDoneGoals()
    {
        var goals = AiCallPlan.CreateObjectives(["A", "B", "C"]);
        Assert.Equal(1, AiCallPlan.MarkCompleted(goals, [2, 9, 0, -1], atTurn: 3));
        Assert.Equal(0, AiCallPlan.MarkCompleted(goals, [2], atTurn: 4));
        Assert.True(goals[1].Completed);
        Assert.Equal(3, goals[1].CompletedAtTurn);
    }

    [Fact]
    public void HasEnded_WhenAllGoalsDone_UnlessExtended()
    {
        var session = Session(10, false, "A", "B");
        var goals = AiCallPlan.ParseObjectives(session.ObjectivesJson);
        AiCallPlan.MarkCompleted(goals, [1, 2], 3);

        Assert.True(AiCallPlan.HasEnded(session, goals, 3));
        session.IsExtended = true;
        Assert.False(AiCallPlan.HasEnded(session, goals, 3));
        Assert.True(AiCallPlan.HasEnded(session, goals, 10)); // the limit still ends it
    }

    [Fact]
    public void HasEnded_FreeChatEndsOnlyAtLimit_AndLegacySessionsNever()
    {
        var free = Session(8);
        Assert.False(AiCallPlan.HasEnded(free, [], 7));
        Assert.True(AiCallPlan.HasEnded(free, [], 8));
        Assert.False(AiCallPlan.HasEnded(Session(0), [], 100));
    }

    [Theory]
    [InlineData("A1", 3, new[] { 1, 3, 6 })]
    [InlineData("A2", 4, new[] { 1, 3, 5, 7 })]
    [InlineData("B1", 4, new[] { 1, 4, 7, 10 })]
    [InlineData("B2", 5, new[] { 1, 3, 6, 9, 11 })]
    public void CreateObjectives_SpreadsGoalsOverTheCall(string level, int goalCount, int[] expectedUnlockTurns)
    {
        var texts = Enumerable.Range(1, goalCount).Select(i => $"Goal {i}");
        var goals = AiCallPlan.CreateObjectives(texts, AiCallPlan.BaseTurnsForLevel(level));

        Assert.Equal(expectedUnlockTurns, goals.Select(g => g.UnlockTurn));
        Assert.True(goals[^1].UnlockTurn < AiCallPlan.BaseTurnsForLevel(level));
    }

    [Fact]
    public void CreateObjectives_WithoutTurnBudgetOrWithOneGoal_OpensEverythingAtTurnOne()
    {
        Assert.All(AiCallPlan.CreateObjectives(["A", "B", "C"]), g => Assert.Equal(1, g.UnlockTurn));
        Assert.Equal(1, AiCallPlan.CreateObjectives(["Only"], 16)[0].UnlockTurn);
    }

    [Fact]
    public void ParseObjectives_OlderSessionsWithoutUnlockTurn_OpenAtTurnOne()
    {
        var goals = AiCallPlan.ParseObjectives("[{\"Text\":\"Old goal\",\"Completed\":false}]");
        Assert.Equal(1, goals[0].UnlockTurn);
    }

    [Fact]
    public void MarkCompleted_IgnoresGoalsThatHaveNotOpenedYet()
    {
        var goals = AiCallPlan.CreateObjectives(["A", "B", "C"], 16); // opens at turns 1, 6, 11
        Assert.Equal(1, AiCallPlan.MarkCompleted(goals, [1, 2, 3], atTurn: 3));
        Assert.True(goals[0].Completed);
        Assert.False(goals[1].Completed);
        Assert.False(goals[2].Completed);

        Assert.Equal(1, AiCallPlan.MarkCompleted(goals, [2], atTurn: 6));
        Assert.True(goals[1].Completed);
    }

    [Fact]
    public void HasEnded_OnGoals_NeedsTheLastGoalToHaveOpened()
    {
        var session = Session(16, false);
        var goals = AiCallPlan.CreateObjectives(["A", "B", "C"], 16); // opens at turns 1, 6, 11
        session.ObjectivesJson = AiCallPlan.SerializeObjectives(goals);

        // The learner is quick, but the later goals cannot be credited early.
        AiCallPlan.MarkCompleted(goals, [1, 2, 3], atTurn: 4);
        Assert.False(AiCallPlan.HasEnded(session, goals, 4));

        AiCallPlan.MarkCompleted(goals, [2], atTurn: 6);
        AiCallPlan.MarkCompleted(goals, [3], atTurn: 11);
        Assert.True(AiCallPlan.HasEnded(session, goals, 11));
    }

    [Fact]
    public void StuckTurns_CountsTheLatestSilentOrVietnameseTurnsInARow()
    {
        AiPracticeTurn User(string content, string language = "en") => new()
        {
            Role = "user",
            Content = content,
            FeedbackJson = System.Text.Json.JsonSerializer.Serialize(new AiTurnFeedbackDto(0, null, null, DetectedLanguage: language)),
        };
        var turns = new List<AiPracticeTurn>
        {
            User("I like tea"),
            new() { Role = "assistant", Content = "Nice!" },
            User("Tôi không biết nói", "vi"),
            new() { Role = "assistant", Content = "Try: I like coffee." },
            User(AiCallPlan.NoSpeechTranscript),
        };

        Assert.Equal(2, AiCallPlan.StuckTurns(turns));
        Assert.Equal(0, AiCallPlan.StuckTurns([.. turns, User("I like coffee")]));
    }

    [Fact]
    public void CountUserTurns_SkipsUnheardTurns()
    {
        var turns = new List<AiPracticeTurn>
        {
            new() { Role = "assistant", Content = "Hi" },
            new() { Role = "user", Content = "Hello" },
            new() { Role = "user", Content = AiCallPlan.NoSpeechTranscript },
            new() { Role = "user", Content = "I like tea" }
        };
        Assert.Equal(2, AiCallPlan.CountUserTurns(turns));
    }
}

public class CallPlanPromptTests
{
    private static AiRoleplayPromptContext Context(IReadOnlyList<AiObjectiveDto>? goals, int? left, bool closeWhenDone = true) => new(
        "A2", "Cafe", "Barista", "Speaking", ["Fluency"], [], [],
        Objectives: goals, TurnsLeftAfterThis: left, CloseWhenGoalsDone: closeWhenDone);

    [Fact]
    public void NoGoalsAndNoLimit_AddsNothing() =>
        Assert.Null(GeminiPersonalizationService.BuildCallPlanInstructions(Context(null, null)));

    [Fact]
    public void ListsGoalsWithStatus_AndAsksToCloseOnLastGoal()
    {
        var text = GeminiPersonalizationService.BuildCallPlanInstructions(
            Context([new("Greet the barista", true), new("Order a drink", false)], left: 5))!;

        Assert.Contains("1. [done] Greet the barista", text);
        Assert.Contains("2. [todo] Order a drink", text);
        Assert.Contains("completedObjectives", text);
        Assert.Contains("Only ONE goal is left", text);
        Assert.DoesNotContain("LAST turn", text);
    }

    [Fact]
    public void Goals_AskAiToCreateProblems_AndCountQuotedStructuresOnlyWhenUsed()
    {
        var text = GeminiPersonalizationService.BuildCallPlanInstructions(
            Context([new("Decide what to do when your bag is too heavy", false)], left: 5))!;

        Assert.Contains("YOU create that situation", text);
        Assert.Contains("actually uses that structure", text);
    }

    private static AiRoleplayPromptContext AtTurn(int turn, params AiObjectiveDto[] goals) => new(
        "B2", "Rent", "Landlord", "Speaking", ["Fluency"], [], [],
        Objectives: goals, TurnsLeftAfterThis: 10, CloseWhenGoalsDone: true, CurrentTurn: turn);

    [Fact]
    public void GoalsThatHaveNotOpened_AreHiddenFromThePrompt_AndNumberingIsKept()
    {
        var text = GeminiPersonalizationService.BuildCallPlanInstructions(AtTurn(3,
            new("Ask about the costs", false, 1),
            new("Point out a problem", false, 6),
            new("Agree on a deal", false, 11)))!;

        Assert.Contains("1. [todo] Ask about the costs", text);
        Assert.DoesNotContain("Point out a problem", text);
        Assert.DoesNotContain("Agree on a deal", text);
        Assert.Contains("do not wrap up or say goodbye yet", text);
        Assert.DoesNotContain("conversation is OVER", text);
    }

    [Fact]
    public void GoalOpeningNow_IsBroughtUpNaturally_WithItsOriginalNumber()
    {
        var text = GeminiPersonalizationService.BuildCallPlanInstructions(AtTurn(6,
            new("Ask about the costs", true, 1),
            new("Point out a problem", false, 6),
            new("Agree on a deal", false, 11)))!;

        Assert.Contains("2. [todo] Point out a problem", text);
        Assert.Contains("Goal 2 opens now", text);
        Assert.DoesNotContain("Agree on a deal", text);
    }

    [Fact]
    public void GoalDoneBeforeItOpened_StillCounts_AndIsNotBroughtUpAgain()
    {
        var text = GeminiPersonalizationService.BuildCallPlanInstructions(AtTurn(6,
            new("Ask about the costs", true, 1),
            new("Point out a problem", false, 6)))!;

        Assert.Contains("or in an earlier English message of the conversation", text);
        Assert.Contains("If an earlier student message clearly did exactly this already, it is achieved", text);
        Assert.Contains("not just something on the same topic", text);
        Assert.Contains("If it is now achieved (in this message or earlier), the conversation is OVER", text);
        Assert.DoesNotContain("achieved in THIS message", text);
    }

    [Fact]
    public void AllOpenedGoalsDone_ButMoreComeLater_KeepsChattingWithoutGoodbye()
    {
        var text = GeminiPersonalizationService.BuildCallPlanInstructions(AtTurn(4,
            new("Ask about the costs", true, 1),
            new("Agree on a deal", false, 11)))!;

        Assert.Contains("a new topic will come up soon", text);
        Assert.Contains("Do NOT say goodbye", text);
        Assert.DoesNotContain("conversation is OVER", text);
    }

    [Fact]
    public void LastGoalOpened_StillClosesTheCallWhenItIsDone()
    {
        var text = GeminiPersonalizationService.BuildCallPlanInstructions(AtTurn(11,
            new("Ask about the costs", true, 1),
            new("Agree on a deal", false, 11)))!;

        Assert.Contains("Only ONE goal is left", text);
        Assert.Contains("conversation is OVER", text);
    }

    [Fact]
    public void WithoutACurrentTurn_AllGoalsAreListed()
    {
        var text = GeminiPersonalizationService.BuildCallPlanInstructions(Context(
            [new("First", false, 1), new("Second", false, 11)], left: 5))!;

        Assert.Contains("2. [todo] Second", text);
    }

    [Fact]
    public void ExtendedCall_DoesNotCloseOnGoals()
    {
        var text = GeminiPersonalizationService.BuildCallPlanInstructions(
            Context([new("Order a drink", false)], left: 4, closeWhenDone: false))!;
        Assert.DoesNotContain("conversation is OVER", text);
    }

    [Fact]
    public void FinalTurn_AsksForGoodbyeWithoutQuestion()
    {
        var text = GeminiPersonalizationService.BuildCallPlanInstructions(Context(null, left: 0))!;
        Assert.Contains("LAST turn", text);
        Assert.Contains("NO question", text);
    }

    [Fact]
    public void HistoryText_LabelsSpeakersInOrder()
    {
        var text = GeminiPersonalizationService.BuildHistoryText(
        [
            ("assistant", "Who is in your family?"),
            ("user", "I have two brothers and me."),
            ("assistant", " Oh nice! How old are they? ")
        ]);

        Assert.NotNull(text);
        var student = text!.IndexOf("Student: I have two brothers and me.", StringComparison.Ordinal);
        Assert.True(text.IndexOf("You: Who is in your family?", StringComparison.Ordinal) is >= 0 and var first && first < student);
        Assert.Contains("You: Oh nice! How old are they?", text);
        Assert.DoesNotContain("assistant:", text);
        Assert.DoesNotContain("user:", text);
    }

    [Fact]
    public void HistoryText_IsNullWhenNothingWasSaid() =>
        Assert.Null(GeminiPersonalizationService.BuildHistoryText([("assistant", " ")]));

    [Fact]
    public void TurnPrompt_ForbidsAskingAgain()
    {
        Assert.Contains("MEMORY", GeminiPersonalizationService.TurnSystemPrompt);
        Assert.Contains("check that its answer is not already in the conversation", GeminiPersonalizationService.TurnSystemPrompt);
        Assert.Contains("Never ask a question you already asked", GeminiPersonalizationService.TurnSystemPrompt);
    }

    [Fact]
    public void CallPlan_SteeringNeverAsksAgain()
    {
        var text = GeminiPersonalizationService.BuildCallPlanInstructions(
            Context([new("Talk about your family", false)], left: 5));

        Assert.Contains("Steering never means asking again", text);
    }
}

public class ExtendAiPracticeSessionCommandHandlerTests
{
    private static (ExtendAiPracticeSessionCommandHandler Handler, Mock<IApplicationDbContext> Context) Create(AiPracticeSession session)
    {
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.AiPracticeSessions).Returns(new List<AiPracticeSession> { session }.BuildMockDbSet().Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("10");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 14, 12, 0, 0, DateTimeKind.Utc));
        return (new ExtendAiPracticeSessionCommandHandler(context.Object, user.Object, clock.Object), context);
    }

    private static AiPracticeSession EndedByGoals()
    {
        var session = new AiPracticeSession
        {
            Id = 1,
            StudentId = 10,
            Status = "Active",
            CefrLevel = "A2",
            MaxUserTurns = 10,
            Turns = Enumerable.Range(0, 4).Select(i => new AiPracticeTurn { Role = "user", Content = $"turn {i}" }).ToList()
        };
        var goals = AiCallPlan.CreateObjectives(["A"]);
        AiCallPlan.MarkCompleted(goals, [1], 4);
        session.ObjectivesJson = AiCallPlan.SerializeObjectives(goals);
        return session;
    }

    [Fact]
    public async Task Extend_ReopensCallWithHalfTheBaseTurns()
    {
        var session = EndedByGoals();
        var (handler, context) = Create(session);

        var state = await handler.Handle(new ExtendAiPracticeSessionCommand(1), CancellationToken.None);

        Assert.False(state.HasEnded);
        Assert.False(state.CanExtend);
        Assert.Equal(15, session.MaxUserTurns); // max(10, 4) + 5 for A2
        Assert.True(session.IsExtended);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Extend_Twice_IsRejected()
    {
        var session = EndedByGoals();
        session.IsExtended = true;
        var (handler, _) = Create(session);

        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(new ExtendAiPracticeSessionCommand(1), CancellationToken.None));
        Assert.Equal("AI_CALL_ALREADY_EXTENDED", ex.Code);
    }

}
