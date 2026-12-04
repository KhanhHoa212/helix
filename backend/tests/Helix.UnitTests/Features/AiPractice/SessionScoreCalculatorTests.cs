using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.UnitTests.Features.AiPractice;

public class SessionScoreCalculatorTests
{
    private static (string, AiTurnFeedbackDto?) Turn(string said, string? corrected = null, string language = "en", string? unclear = null) =>
        (said, new AiTurnFeedbackDto(0, null, corrected, DetectedLanguage: language, UnclearPhrase: unclear));

    private static List<AiCallPlan.ObjectiveState> Goals(params bool[] done) =>
        done.Select((d, i) => new AiCallPlan.ObjectiveState { Text = $"goal {i}", Completed = d }).ToList();

    [Fact]
    public void Grammar_IsTheShareOfEnglishSentencesThatNeededNoCorrection()
    {
        var scores = SessionScoreCalculator.Compute(
            null,
            [
                Turn("I would like a latte please"),
                Turn("I want go to the restaurant", "I want to go to the restaurant"),
                Turn("Can I pay by card"),
                Turn("She live in Hanoi", "She lives in Hanoi")
            ],
            []);

        Assert.Equal(4, scores.GrammarCheckedTurns);
        Assert.Equal(2, scores.GrammarCleanTurns);
        Assert.Equal(50, scores.Grammar);
    }

    [Fact]
    public void Grammar_LeavesOutTurnsSaidWithAHintOnScreen_ButKeepsThemForTheRest()
    {
        var hinted = ("I would like a latte please", new AiTurnFeedbackDto(0, null, null, UsedHint: true));

        var scores = SessionScoreCalculator.Compute(null, [Turn("Can I pay by card"), hinted], Goals(true));

        Assert.Equal(1, scores.GrammarCheckedTurns);
        Assert.Equal(100, scores.Goals);
    }

    [Fact]
    public void Grammar_LeavesOutTurnsFlaggedAsInappropriate()
    {
        var flagged = ("You are a stupid robot", new AiTurnFeedbackDto(0, null, "You are a nice robot", Inappropriate: true));

        var scores = SessionScoreCalculator.Compute(null, [Turn("I would like a latte please"), flagged], []);

        Assert.Equal(1, scores.GrammarCheckedTurns);
    }

    [Fact]
    public void Grammar_LeavesOutShortUnclearVietnameseAndUnheardTurns()
    {
        var scores = SessionScoreCalculator.Compute(
            null,
            [
                Turn("Yes please"),                                   // too short to show grammar
                Turn("Cho tôi một ly cà phê", "Can I have a coffee", "vi"),
                Turn("I want a y place now", unclear: "a y place"),
                (AiCallPlan.NoSpeechTranscript, new AiTurnFeedbackDto(0, null, null)),
                Turn("I went to the market yesterday")
            ],
            []);

        Assert.Equal(1, scores.GrammarCheckedTurns);
        Assert.Equal(100, scores.Grammar);
    }

    [Fact]
    public void Grammar_ACorrectionThatOnlyChangesPunctuationIsNoCorrection()
    {
        var scores = SessionScoreCalculator.Compute(null, [Turn("i like this song", "I like this song.")], []);

        Assert.Equal(100, scores.Grammar);
    }

    [Fact]
    public void Overall_IsTheWeightedMeanOfTheMeasuredParts()
    {
        var pronunciation = new AiSessionPronunciationDto(AverageScore: 70, AverageFluency: 60, ScoredTurns: 4, WeakSounds: []);

        var scores = SessionScoreCalculator.Compute(
            pronunciation,
            [Turn("I would like a latte please"), Turn("She live in Hanoi", "She lives in Hanoi")],
            Goals(true, true, false, false));

        Assert.Equal(70, scores.Pronunciation);
        Assert.Equal(60, scores.Fluency);
        Assert.Equal(50, scores.Grammar);
        Assert.Equal(50, scores.Goals);
        Assert.Equal(58, scores.Overall); // 70 x 0.3 + 60 x 0.2 + 50 x 0.3 + 50 x 0.2 = 58
    }

    [Fact]
    public void Overall_LeavesOutPartsThatWereNotMeasured()
    {
        // No acoustic scores (pronunciation-service down) and no goals: overall is the grammar part alone.
        var scores = SessionScoreCalculator.Compute(null, [Turn("I would like a latte please")], []);

        Assert.Null(scores.Pronunciation);
        Assert.Null(scores.Fluency);
        Assert.Null(scores.Goals);
        Assert.Equal(100, scores.Overall);
    }

    [Fact]
    public void SummaryPrompt_GetsTheMeasuredNumbers_AndSaysWhatWasNotMeasured()
    {
        var scores = new SessionScores(Overall: 72, Pronunciation: 70, Fluency: null, Grammar: 75, Goals: null,
            GrammarCheckedTurns: 4, GrammarCleanTurns: 3);

        var text = Helix.Infrastructure.Services.GeminiPersonalizationService.DescribeMeasuredScores(scores);

        Assert.Contains("Overall: 72/100", text);
        Assert.Contains("Clear pronunciation: 70/100", text);
        Assert.Contains("Speaking fluency: not measured", text);
        Assert.Contains("3 of 4 English sentences needed no correction", text);
        Assert.Contains("Goals reached: not measured", text);
    }

    [Fact]
    public void SummaryWithoutScoreFields_FromGemini_StillReads()
    {
        // The summary schema no longer asks Gemini for scores; the stored record fills them in later.
        var result = System.Text.Json.JsonSerializer.Deserialize<GeminiSessionSummaryResult>(
            """{"encouragingFeedback":"Bạn nói rất tự tin!","extractedMistakes":[]}""",
            new System.Text.Json.JsonSerializerOptions { PropertyNameCaseInsensitive = true })!;

        Assert.Equal("Bạn nói rất tự tin!", result.EncouragingFeedback);
        Assert.Equal(0, result.OverallScore);
        Assert.Null(result.FluencyScore);
        Assert.False(result.ScoresMeasured);
    }

    [Fact]
    public void Overall_IsZeroWhenNothingCouldBeMeasured()
    {
        var scores = SessionScoreCalculator.Compute(null, [Turn("Cho tôi một ly cà phê", null, "vi")], []);

        Assert.Equal(0, scores.Overall);
        Assert.Null(scores.Grammar);
    }
}
