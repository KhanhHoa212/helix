using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Infrastructure.Services;

namespace Helix.UnitTests.Features.AiPractice;

public class ReplyStyleRulesTests
{
    private static List<(string Role, string Content)> Turns(params string[] lines) =>
        lines.Select((l, i) => (i % 2 == 0 ? "assistant" : "user", l)).ToList();

    [Fact]
    public void AfterAQuestion_TheNextReplyIsAskedNotToEndWithOne()
    {
        var style = ReplyStyleRules.Build(Turns("Hi! How was your weekend?", "It was great, I went hiking with my brother."), isGuided: false);

        Assert.NotNull(style);
        Assert.Contains("do NOT end this reply with a question", style);
        Assert.Contains("About you", style);
    }

    [Fact]
    public void Beginners_GetTwoQuestionsInARowBeforeTheRuleApplies()
    {
        var oneQuestion = ReplyStyleRules.Build(Turns("Hi! Hot or iced?", "Iced."), isGuided: true);
        var twoQuestions = ReplyStyleRules.Build(Turns("Hi! Hot or iced?", "Iced.", "Nice! Small or large?", "Large."), isGuided: true);

        Assert.DoesNotContain("do NOT end", oneQuestion ?? string.Empty);
        Assert.Contains("Your last 2 replies ended with a question", twoQuestions);
    }

    [Fact]
    public void AfterAStatement_NoQuestionRuleIsAdded()
    {
        var style = ReplyStyleRules.Build(Turns("Hi! Nice to meet you.", "Nice to meet you too."), isGuided: false);

        Assert.DoesNotContain("do NOT end", style ?? string.Empty);
    }

    [Fact]
    public void RecentOpenings_AreListedSoTheNextReplyStartsDifferently()
    {
        var style = ReplyStyleRules.Build(Turns(
            "That sounds delicious! Hot or iced?", "Iced.",
            "Great choice! Any syrup?", "No, thanks.",
            "That sounds good. Anything else?", "No."), isGuided: false);

        // Each opening once, even when two replies share it.
        Assert.Contains("started with: \"That sounds\", \"Great choice\".", style);
    }

    [Fact]
    public void QuestionsAlreadyAsked_AreListedOnceSoTheyAreNotAskedAgain()
    {
        var style = ReplyStyleRules.Build(Turns(
            "Nice to meet you! Do you prefer front-end or back-end?", "I like teamwork.",
            "Great! Do you prefer front-end or back-end?", "I set time limits.",
            "Smart. I do that too."), isGuided: false);

        Assert.Contains("never ask any of them again", style);
        Assert.Contains("Do you prefer front-end or back-end?", style);
        Assert.Single(style!.Split("Do you prefer front-end or back-end?").Skip(1));
    }

    [Fact]
    public void NoPartnerReplyYet_NoStyle()
    {
        Assert.Null(ReplyStyleRules.Build([], isGuided: false));
        Assert.Null(ReplyStyleRules.Build([("user", "Hello")], isGuided: false));
    }

    [Theory]
    [InlineData("That sounds delicious! Hot or iced?", "That sounds")]
    [InlineData("Sure! One latte.", "Sure")]
    [InlineData("Oh, nice!", "Oh")]
    [InlineData("I'm so happy you came.", "I'm so")]
    public void Opening_IsTheFirstWordsOfTheFirstClause(string reply, string expected) =>
        Assert.Equal(expected, ReplyStyleRules.Opening(reply));

    [Fact]
    public void BuiltInScenario_GivesTheCharacterItsNameAndFacts()
    {
        var context = Context("cafe-order", "Friendly Barista");

        var text = GeminiPersonalizationService.DescribeCharacter(context);

        Assert.StartsWith("Roleplay character (you): Emma, Friendly Barista", text);
        Assert.Contains("- Your own favourite drink is an iced caramel latte.", text);
    }

    [Fact]
    public void OtherScenario_KeepsTheRoleOnly()
    {
        var context = Context("eval-transcription", "Friendly classmate");

        Assert.Equal("Roleplay character (you): Friendly classmate", GeminiPersonalizationService.DescribeCharacter(context));
    }

    [Fact]
    public void EveryPersona_HasANameAndAFewFacts()
    {
        Assert.Equal(20, ScenarioPersonas.ScenarioIds.Count);
        foreach (var id in ScenarioPersonas.ScenarioIds)
        {
            var persona = ScenarioPersonas.Find(id)!;
            Assert.False(string.IsNullOrWhiteSpace(persona.Name));
            Assert.InRange(persona.Facts.Count, 2, 4);
        }
        Assert.Null(ScenarioPersonas.Find(null));
        Assert.Equal("Emma", ScenarioPersonas.Find(" CAFE-ORDER ")!.Name);
    }

    private static AiRoleplayPromptContext Context(string scenarioId, string role) => new(
        CefrLevel: "A2",
        ScenarioTitle: "Scenario",
        AiRole: role,
        WeakSkillName: "Speaking",
        LearningGoals: [],
        ActiveWeaknesses: [],
        RecentTurns: [],
        Persona: ScenarioPersonas.Find(scenarioId));
}
