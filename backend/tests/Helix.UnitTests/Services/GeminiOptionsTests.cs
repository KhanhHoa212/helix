using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Infrastructure.Options;
using Xunit;

namespace Helix.UnitTests.Services;

public class GeminiOptionsTests
{
    [Fact]
    public void GeminiOptions_DefaultValues_AreCorrect()
    {
        // Arrange & Act
        var options = new GeminiOptions();

        // Assert
        Assert.Equal(string.Empty, options.ApiKey);
        Assert.Equal("gemini-2.5-flash", options.Model);
        Assert.Equal(60, options.TimeoutSeconds);
        Assert.Null(options.FeedbackApiKey);
        Assert.Null(options.FeedbackModel);
    }

    [Fact]
    public void GeminiOptions_FeedbackOverrides_CanBeConfigured()
    {
        // Arrange & Act
        var options = new GeminiOptions
        {
            ApiKey = "default-key",
            Model = "gemini-2.5-flash",
            FeedbackApiKey = "feedback-specific-key",
            FeedbackModel = "gemini-2.5-pro"
        };

        // Assert
        Assert.Equal("default-key", options.ApiKey);
        Assert.Equal("gemini-2.5-flash", options.Model);
        Assert.Equal("feedback-specific-key", options.FeedbackApiKey);
        Assert.Equal("gemini-2.5-pro", options.FeedbackModel);
    }

    [Fact]
    public void QuestionExplanationDto_CanBeInstantiated_WithMcqDetails()
    {
        // Arrange & Act
        var incorrectExplanations = new Dictionary<string, string>
        {
            { "opt_b", "Option B uses wrong tense." }
        };

        var dto = new QuestionExplanationDto(
            Explanation: "Option A is correct because...",
            IncorrectOptionExplanations: incorrectExplanations,
            RelatedKnowledge: "Past simple vs present perfect",
            CommonMisconceptions: "Confusing since/for"
        );

        // Assert
        Assert.Equal("Option A is correct because...", dto.Explanation);
        Assert.NotNull(dto.IncorrectOptionExplanations);
        Assert.Equal("Option B uses wrong tense.", dto.IncorrectOptionExplanations["opt_b"]);
        Assert.Equal("Past simple vs present perfect", dto.RelatedKnowledge);
        Assert.Equal("Confusing since/for", dto.CommonMisconceptions);
        Assert.Null(dto.ScoringGuide);
    }

    [Fact]
    public void EssaySubmissionFeedbackDto_CanBeInstantiated_WithFullEvaluation()
    {
        // Arrange & Act
        var grammarIssues = new List<string> { "Subject-verb agreement in paragraph 1" };
        var vocabularyNotes = new List<string> { "Good use of academic vocabulary" };
        var strengths = new List<string> { "Clear thesis statement" };
        var improvements = new List<string> { "Elaborate more on supporting examples" };

        var dto = new EssaySubmissionFeedbackDto(
            SuggestedPoints: 8.5m,
            EvaluationSummary: "Well-structured essay with minor grammar errors.",
            GrammarIssues: grammarIssues,
            VocabularyNotes: vocabularyNotes,
            Strengths: strengths,
            Improvements: improvements,
            ContentAnalysis: "Addresses all prompt requirements."
        );

        // Assert
        Assert.Equal(8.5m, dto.SuggestedPoints);
        Assert.Equal("Well-structured essay with minor grammar errors.", dto.EvaluationSummary);
        Assert.Single(dto.GrammarIssues);
        Assert.Single(dto.VocabularyNotes);
        Assert.Single(dto.Strengths);
        Assert.Single(dto.Improvements);
        Assert.Equal("Addresses all prompt requirements.", dto.ContentAnalysis);
    }
}

