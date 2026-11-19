using System.Text.Json;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Infrastructure.Services;

namespace Helix.UnitTests.Features.Assessments;

public class PlacementFeedbackTests
{
    private static PlacementReviewItem Question(long id, decimal? earned) => new(id, 1, "Grammar", "Choose a verb.", "SingleChoice", "A1",
        [new("A", "is"), new("B", "are")], ["A"], ["A"], JsonSerializer.Deserialize<JsonElement>("{}"), earned, 1, null, false, null);

    [Fact]
    public void Feedback_RequiresReferencesToActuallyAnsweredQuestions()
    {
        PlacementReviewItem[] questions = [Question(1, 1), Question(2, null)];
        var content = new PlacementFeedbackContent("A useful starting point.", ["Correct verb agreement."],
            ["Practise plural subjects."], [new(1, "The selected verb agrees with the subject.")]);
        Assert.True(GeminiPlacementFeedbackGenerator.Valid(content, questions));
        Assert.False(GeminiPlacementFeedbackGenerator.Valid(content with { Evidence = [new(99, "Invented example.")] }, questions));
        Assert.False(GeminiPlacementFeedbackGenerator.Valid(content with { Evidence = [new(2, "No response to evaluate.")] }, questions));
        Assert.False(GeminiPlacementFeedbackGenerator.Valid(content with { PracticeSuggestions = [] }, questions));
        Assert.False(GeminiPlacementFeedbackGenerator.Valid(content with { Evidence = [] }, questions));
    }

    [Fact]
    public void NewPolicy_DeclaresPerItemDeliveryAndPostCompletionReview()
    {
        var policy = new PlacementPolicyInput("A1", ["A1", "A2"], 8, 16, 2, 30, 2, 2, 75, 50, 2);
        using var snapshot = JsonDocument.Parse(AdaptivePlacementPolicy.Snapshot(policy,
            AdaptivePlacementPolicy.Skills.Select((name, id) => (name, id)).ToDictionary(x => x.name, x => x.id)));
        Assert.Equal("SingleItem", snapshot.RootElement.GetProperty("delivery").GetProperty("mode").GetString());
        Assert.True(snapshot.RootElement.GetProperty("delivery").GetProperty("retakesAllowed").GetBoolean());
        Assert.True(snapshot.RootElement.GetProperty("release").GetProperty("showAnswersAfterCompletion").GetBoolean());
        Assert.Contains(AdaptivePlacementPolicy.PreviousAlgorithm, AdaptivePlacementPolicy.SupportedAlgorithms);
    }

    [Fact]
    public void Feedback_NeverShowsQuestionIdsInVisibleText()
    {
        Assert.Equal("Recognized everyday vocabulary.",
            PlacementFeedbackText.StripItemReferences("Recognized everyday vocabulary (itemId 101, itemId 103, itemId 112)."));
        Assert.Equal("Chọn đúng giới từ trong câu chỉ thời gian.",
            PlacementFeedbackText.StripItemReferences("Chọn đúng giới từ (itemId: 12) trong câu chỉ thời gian."));
        const string untouched = "Item 5 of the passage was hard, and the item list is long.";
        Assert.Equal(untouched, PlacementFeedbackText.StripItemReferences(untouched));

        var content = new PlacementFeedbackContent("Solid start (itemId 1).", ["Correct verb (itemIds 1, 2)."],
            ["Practise plurals (itemId 2)."], [new(1, "The verb agrees (itemId 1).")]);
        var cleaned = PlacementFeedbackText.Clean(content);
        Assert.Equal("Solid start.", cleaned.Summary);
        Assert.Equal(new[] { "Correct verb." }, cleaned.Strengths);
        Assert.Equal(new[] { "Practise plurals." }, cleaned.PracticeSuggestions);
        Assert.Equal("The verb agrees.", cleaned.Evidence[0].Observation);
        Assert.Equal(1, cleaned.Evidence[0].ItemId);
    }

    [Fact]
    public void Prompt_NamesTheTestedSkillsInsteadOfACountAndKeepsIdsOutOfProse()
    {
        var result = new AdaptivePlacementResult(1, 1, DateTimeOffset.UtcNow, "Completed", "ItemLimit", "InsufficientEvidence", null, 3, 13,
            "adaptive-placement-rule-v2",
            [new(1, "Grammar", 13, 3, 13, null, []), new(2, "Vocabulary", 13, 3, 13, null, []), new(3, "Reading", 14, 3, 14, null, [])]);
        var prompt = PlacementFeedbackPrompt.Build(result, [Question(1, 1)], "en");
        Assert.Contains("Grammar, Vocabulary, Reading", prompt);
        Assert.DoesNotContain("four", prompt, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("never write a question id", prompt);
    }

    private static AdaptivePlacementResult ResultWithScores(string reason = "MaximumItems") => new(1, 1, DateTimeOffset.UtcNow, "Completed", reason,
        "InsufficientEvidence", null, 6, 26, "adaptive-placement-rule-v2",
        [new(1, "Grammar", 13, 3, 13, null, [new("A1", 8, 3, 8), new("A2", 4, 0, 4)]), new(2, "Reading", 13, 3, 13, null, [])]);

    [Fact]
    public void Prompt_GivesThePlainFactsNotTheInternalCodes()
    {
        var prompt = PlacementFeedbackPrompt.Build(ResultWithScores(), [Question(1, 1)], "vi");
        Assert.DoesNotContain("InsufficientEvidence", prompt);
        Assert.DoesNotContain("MaximumItems", prompt);
        Assert.DoesNotContain("estimatedCefr", prompt, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("the largest number of questions the test allows", prompt);
        Assert.Contains("No level could be set", prompt);
        Assert.Contains("\"points\":\"3/13\"", prompt);
        Assert.Contains("OUTPUT_LANGUAGE=vi", prompt);
        Assert.Contains("time ran out", PlacementFeedbackPrompt.Build(ResultWithScores("TimeExpired"), [Question(1, 1)], "en"));
    }

    private static AdaptivePlacementResult V3Result(int? spread) => new(1, 1, DateTimeOffset.UtcNow, "Completed", "StableEvidence",
        "Provisional", "B2", 20, 30, AdaptivePlacementPolicy.AlgorithmV3,
        [new(1, "Grammar", 10, 10, 10, "C1", [new("C1", 10, 10, 10)], 5.1, 0.5),
         new(2, "Vocabulary", 9, 4, 9, "A2", [new("A2", 9, 4, 9)], 2.2, 1.1),
         new(3, "Reading", 5, 3, 5, null, [new("B1", 5, 3, 5)], 3.0, 1.4)], 0, null, spread);

    [Fact]
    public void Prompt_ForAV3Result_CallsTheOverallLevelAnAverage_AndSaysHowSureEachSkillIs()
    {
        var prompt = PlacementFeedbackPrompt.Build(V3Result(spread: 3), [Question(1, 1)], "en");

        Assert.Contains("the average of the levels estimated for each skill", prompt);
        Assert.Contains("The skills are far apart", prompt);
        Assert.Contains("\"estimatedLevel\":\"C1\"", prompt);
        Assert.Contains("\"howSure\":\"fairly sure\"", prompt);
        Assert.Contains("\"howSure\":\"not yet sure\"", prompt);
        Assert.Contains("\"estimatedLevel\":\"too few questions to say\"", prompt);
        Assert.DoesNotContain("highestLevelWithEnoughCorrectAnswers", prompt);
    }

    [Fact]
    public void Prompt_ForAV3Result_SaysNothingAboutFarApartSkillsWhenTheyAreClose()
    {
        var prompt = PlacementFeedbackPrompt.Build(V3Result(spread: 1), [Question(1, 1)], "en");

        Assert.Contains("the average of the levels estimated for each skill", prompt);
        Assert.DoesNotContain("The skills are far apart", prompt);
    }

    [Fact]
    public void Prompt_ForAV2Result_KeepsTheWordingItAlwaysHad()
    {
        var prompt = PlacementFeedbackPrompt.Build(ResultWithScores(), [Question(1, 1)], "en");

        Assert.Contains("highestLevelWithEnoughCorrectAnswers", prompt);
        Assert.DoesNotContain("howSure", prompt);
    }

    [Theory]
    [InlineData("Your result is InsufficientEvidence so no level was set.")]
    [InlineData("The estimatedCefr is null.")]
    [InlineData("You stopped at the MaximumItems limit.")]
    [InlineData("Your band A1 score is low.")]
    [InlineData("Based on the RESULT and EVIDENCE only.")]
    public void Feedback_RejectsInternalWordingInVisibleText(string leaked)
    {
        PlacementReviewItem[] questions = [Question(1, 1)];
        var content = new PlacementFeedbackContent("A useful starting point.", ["Correct verb agreement."],
            ["Practise plural subjects."], [new(1, "The selected verb agrees with the subject.")]);
        Assert.True(PlacementFeedbackPrompt.Valid(content, questions, ResultWithScores()));
        Assert.False(PlacementFeedbackPrompt.Valid(content with { Summary = leaked }, questions, ResultWithScores()));
        Assert.False(PlacementFeedbackPrompt.Valid(content with { PracticeSuggestions = [leaked] }, questions, ResultWithScores()));
    }

    [Fact]
    public void Feedback_OnlyQuotesScoresThatAreInTheResult()
    {
        PlacementReviewItem[] questions = [Question(1, 1)];
        var content = new PlacementFeedbackContent("Grammar 3/13, with 3/8 at A1 and 6/26 overall.", ["Correct verb agreement."],
            ["Practise plural subjects."], [new(1, "The selected verb agrees with the subject.")]);
        Assert.True(PlacementFeedbackPrompt.Valid(content, questions, ResultWithScores()));
        Assert.False(PlacementFeedbackPrompt.Valid(content with { Summary = "Grammar 9/13 is a strong result." }, questions, ResultWithScores()));
        Assert.False(PlacementFeedbackPrompt.Valid(content with { Strengths = ["You got 5/8 at A1."] }, questions, ResultWithScores()));
        // A fraction in ordinary text, such as "and/or" or a date, is not a score.
        Assert.True(PlacementFeedbackPrompt.Valid(content with { Summary = "Use and/or carefully." }, questions, ResultWithScores()));
    }

    [Fact]
    public void Feedback_ExamplesCarryTheGradedFactsNotTheModelsClaim()
    {
        var right = Question(1, 1) with { Prompt = "8. Choose a verb.", SelectedKeys = ["A"], CorrectKeys = ["A"] };
        var wrong = Question(2, 0) with { SelectedKeys = ["B"], CorrectKeys = ["A"] };
        var content = new PlacementFeedbackContent("Summary.", [], ["Practise."], [new(1, "Good."), new(2, "Try again."), new(99, "Unknown.")]);
        var enriched = PlacementFeedbackText.Enrich(content, [right, wrong]);
        Assert.True(enriched.Evidence[0].Correct);
        Assert.Equal("Choose a verb.", enriched.Evidence[0].Question);
        Assert.Equal("Grammar", enriched.Evidence[0].SkillCode);
        Assert.False(enriched.Evidence[1].Correct);
        Assert.Equal("are", enriched.Evidence[1].YourAnswer);
        Assert.Equal("is", enriched.Evidence[1].CorrectAnswer);
        Assert.Null(enriched.Evidence[2].Correct);
    }
}
