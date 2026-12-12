using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.CompleteAiPracticeSession;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Domain.Entities;
using Helix.Infrastructure.Services;
using MediatR;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>
/// Free chat: the learner talks about anything. No goals, no turn limit, no score and no change to the speaking level;
/// the partner is a friend who never ends the chat.
/// </summary>
[Collection(Helix.UnitTests.TestSupport.AiCallCompletionCollection.Name)]
public class FreeChatTests
{
    private static AiRoleplayPromptContext Context(bool freeChat) => new(
        CefrLevel: "A2",
        ScenarioTitle: "Free Chat",
        AiRole: "Friendly Chat Partner",
        WeakSkillName: "Speaking",
        LearningGoals: [],
        ActiveWeaknesses: [],
        RecentTurns: [],
        IsFreeChat: freeChat);

    [Theory]
    [InlineData("free-chat", true)]
    [InlineData(" FREE-CHAT ", true)]
    [InlineData("cafe-order", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void Is_RecognisesOnlyTheFreeChatScenario(string? id, bool expected) =>
        Assert.Equal(expected, FreeChat.Is(id));

    [Fact]
    public void ThePartner_IsAFriendWhoFollowsTheLearner_NotARoleplayCharacter()
    {
        var text = GeminiPersonalizationService.DescribeCharacter(Context(freeChat: true));

        Assert.Contains(FreeChat.PartnerName, text);
        Assert.Contains("no goal", text, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("never say goodbye unless the student says goodbye first", text, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("Roleplay character", text);
    }

    [Fact]
    public void ACallThatIsNotAFreeChat_KeepsItsRoleplayCharacter() =>
        Assert.StartsWith("Roleplay character (you):", GeminiPersonalizationService.DescribeCharacter(Context(freeChat: false)));

    [Fact]
    public void AFreeChat_HasNoCallPlan_SoNothingSteersOrEndsIt() =>
        Assert.Null(GeminiPersonalizationService.BuildCallPlanInstructions(Context(freeChat: true)));

    [Fact]
    public void AFreeChatKeepsMoreOfTheConversationThanATopicCall() =>
        Assert.True(FreeChat.MaxHistoryMessages > AiCallPlan.MaxHistoryMessages);

    [Fact]
    public async Task EndingAFreeChat_GivesFeedbackButNoScoreAndNoLevelChange()
    {
        var session = FreeChatSession();
        var ai = new Mock<IAiPersonalizationService>();
        AiRoleplayPromptContext? sent = null;
        ai.Setup(a => a.AnalyzeSessionSummaryAsync(
                It.IsAny<AiRoleplayPromptContext>(),
                It.IsAny<IReadOnlyList<(string Role, string Content, AiTurnFeedbackDto? Feedback)>>(),
                It.IsAny<CancellationToken>()))
            .Callback<AiRoleplayPromptContext, IReadOnlyList<(string Role, string Content, AiTurnFeedbackDto? Feedback)>, CancellationToken>((c, _, _) => sent = c)
            .ReturnsAsync(new GeminiSessionSummaryResult(99, 99, 99, "Thanks for sharing, that sounded like a hard day.",
            [
                new GeminiExtractedMistake("Grammar", "I am feel tired", "I feel tired", "Không dùng 'am' với 'feel'.", "linking-verb")
            ]));

        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.AiPracticeSessions).Returns(new List<AiPracticeSession> { session }.BuildMockDbSet().Object);
        context.Setup(c => c.StudentAiMemories).Returns(new List<StudentAiMemory>().BuildMockDbSet().Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns("10");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 12, 4, 12, 0, 0, DateTimeKind.Utc));
        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new StudentAiContextSummaryDto("B1", "Intermediate", [], [], null, null, [], null));

        var handler = new CompleteAiPracticeSessionCommandHandler(
            context.Object, currentUser.Object, clock.Object, ai.Object, sender.Object, new Mock<IPronunciationScoringQueue>().Object);

        var summary = await handler.Handle(new CompleteAiPracticeSessionCommand(session.Id), CancellationToken.None);

        // Feedback and the mistakes are kept, so they can be practised later.
        Assert.False(summary.IsAbandoned);
        Assert.Equal("Thanks for sharing, that sounded like a hard day.", summary.EncouragingFeedback);
        Assert.Equal(["linking-verb"], summary.NewMistakes.Select(m => m.GrammarRuleTag));
        Assert.Equal("Completed", session.Status);

        // No score anywhere (Gemini's 99 is never used), so no pond coins either, and no level movement.
        Assert.Null(session.OverallScore);
        Assert.Equal(0, summary.OverallScore);
        Assert.Null(summary.FluencyScore);
        Assert.Null(summary.AccuracyScore);
        Assert.Null(summary.GoalsScore);
        Assert.Null(summary.LevelProgress);
        context.Verify(c => c.LearningEvidenceLedger, Times.Never);

        // The summary is written for a free chat, with no measured scores to quote.
        Assert.True(sent!.IsFreeChat);
        Assert.Null(sent.MeasuredScores);
    }

    private static AiPracticeSession FreeChatSession() => new()
    {
        Id = 21,
        StudentId = 10,
        Status = "Active",
        ScenarioId = FreeChat.ScenarioId,
        ScenarioTitle = "Free Chat",
        AiRole = "Friendly Chat Partner",
        CefrLevel = "A2",
        TargetSkillName = "Speaking",
        MaxUserTurns = 0,
        Turns =
        [
            new AiPracticeTurn { Id = 1, Role = "assistant", Content = "Hi, I'm Maya! What's on your mind?", CreatedAt = DateTimeOffset.UnixEpoch },
            new AiPracticeTurn
            {
                Id = 2, Role = "user", Content = "I am feel tired today", CreatedAt = DateTimeOffset.UnixEpoch.AddSeconds(1),
                FeedbackJson = JsonSerializer.Serialize(new AiTurnFeedbackDto(0, "Không dùng 'am'.", "I feel tired today", null, "en"))
            }
        ]
    };
}
