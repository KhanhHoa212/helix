using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Services.AiUsage;

public class AiFeatureCatalogTests
{
    private static AiFeatureCatalog Create(
        GeminiOptions? gemini = null, AssistantOptions? assistant = null, PronunciationServiceOptions? pronunciation = null) =>
        new(Options.Create(gemini ?? new GeminiOptions { ApiKey = "key" }),
            Options.Create(assistant ?? new AssistantOptions()),
            Options.Create(pronunciation ?? new PronunciationServiceOptions()));

    private static GeminiOptions Gemini(Action<GeminiOptions>? configure = null)
    {
        var options = new GeminiOptions { ApiKey = "key", Model = "base" };
        configure?.Invoke(options);
        return options;
    }

    [Fact]
    public void GetAll_ReturnsAll18InEnumOrder()
    {
        var all = Create().GetAll();

        Assert.Equal(18, all.Count);
        Assert.Equal(Enum.GetValues<AiFeature>(), all.Select(c => c.Feature));
    }

    [Fact]
    public void AcademicAssistant_UsesAssistantModelThenFallbacks()
    {
        var catalog = Create(Gemini(g => g.FallbackModels = "ignored"),
            new AssistantOptions { Model = "a-main", FallbackModels = "a-two, a-three" });

        Assert.Equal(["a-main", "a-two", "a-three"], catalog.Get(AiFeature.AcademicAssistant).Models);
    }

    [Fact]
    public void AcademicAssistant_BlankAssistantSettings_FallBackToGemini()
    {
        var catalog = Create(Gemini(g => g.FallbackModels = "g-two"));

        Assert.Equal(["base", "g-two"], catalog.Get(AiFeature.AcademicAssistant).Models);
    }

    [Fact]
    public void ExerciseExtraction_ExtractModelThenFallbacks() =>
        Assert.Equal(["ext", "f1", "f2"],
            Create(Gemini(g => { g.ExtractModel = "ext"; g.FallbackModels = "f1, f2"; })).Get(AiFeature.ExerciseExtraction).Models);

    [Fact]
    public void ExerciseExtraction_NoExtractModel_UsesModel() =>
        Assert.Equal(["base"], Create(Gemini()).Get(AiFeature.ExerciseExtraction).Models);

    [Theory]
    [InlineData(AiFeature.QuestionExplanation)]
    [InlineData(AiFeature.SubmissionFeedback)]
    public void FeedbackFeatures_UseFeedbackModel(AiFeature feature) =>
        Assert.Equal(["fb"], Create(Gemini(g => g.FeedbackModel = "fb")).Get(feature).Models);

    [Fact]
    public void SubmissionFeedback_NoFeedbackModel_UsesModel() =>
        Assert.Equal(["base"], Create(Gemini(g => g.FeedbackModel = null)).Get(AiFeature.SubmissionFeedback).Models);

    [Fact]
    public void CatalogGeneration_ModelThenFallbacks() =>
        Assert.Equal(["base", "f1"], Create(Gemini(g => g.FallbackModels = "f1")).Get(AiFeature.CatalogGeneration).Models);

    [Theory]
    [InlineData(AiFeature.CatalogCompletion)]
    [InlineData(AiFeature.CatalogReview)]
    [InlineData(AiFeature.PlacementFeedback)]
    [InlineData(AiFeature.ListeningQuiz)]
    [InlineData(AiFeature.ExerciseTopicTagging)]
    public void ModelOnlyFeatures_UseModelAndIgnoreFallbacks(AiFeature feature) =>
        Assert.Equal(["base"], Create(Gemini(g => g.FallbackModels = "f1")).Get(feature).Models);

    [Fact]
    public void ProficiencySummary_ProficiencyModelThenFallback() =>
        Assert.Equal(["p1", "p2"],
            Create(Gemini(g => { g.ProficiencyModel = "p1"; g.ProficiencyFallbackModel = "p2"; })).Get(AiFeature.ProficiencySummary).Models);

    [Fact]
    public void ProficiencySummary_NoFallback_OnlyPrimary() =>
        Assert.Equal(["p1"],
            Create(Gemini(g => { g.ProficiencyModel = "p1"; g.ProficiencyFallbackModel = null; })).Get(AiFeature.ProficiencySummary).Models);

    [Fact]
    public void PracticeConversation_FastModelThenTurnFallback() =>
        Assert.Equal(["f", "g"],
            Create(Gemini(g => { g.FastModel = "f"; g.TurnFallbackModel = "g"; })).Get(AiFeature.PracticeConversation).Models);

    [Theory]
    [InlineData(AiFeature.PracticeSummary)]
    [InlineData(AiFeature.SkillWorkout)]
    [InlineData(AiFeature.MistakeWorkout)]
    [InlineData(AiFeature.DictationDeck)]
    public void AnalysisFeatures_UseAnalysisModel(AiFeature feature) =>
        Assert.Equal(["an"], Create(Gemini(g => g.AnalysisModel = "an")).Get(feature).Models);

    [Fact]
    public void DuplicateFallback_IsRemovedCaseInsensitively() =>
        Assert.Equal(["Base", "other"],
            Create(Gemini(g => { g.Model = "Base"; g.FallbackModels = "base, other, OTHER"; })).Get(AiFeature.CatalogGeneration).Models);

    [Fact]
    public void SubmissionFeedback_OnlyFeedbackApiKey_IsConfigured()
    {
        var catalog = Create(new GeminiOptions { ApiKey = "", FeedbackApiKey = "fk" });

        Assert.True(catalog.Get(AiFeature.SubmissionFeedback).Configured);
        Assert.True(catalog.Get(AiFeature.QuestionExplanation).Configured);
        Assert.False(catalog.Get(AiFeature.CatalogReview).Configured);
    }

    [Fact]
    public void Gemini_NoApiKey_NotConfigured()
    {
        var all = Create(new GeminiOptions { ApiKey = " " }).GetAll();

        Assert.All(all.Where(c => c.Provider == AiProviderKind.Gemini), c => Assert.False(c.Configured));
    }

    [Fact]
    public void Pronunciation_Disabled_NotConfigured()
    {
        var catalog = Create(pronunciation: new PronunciationServiceOptions { Enabled = false });

        Assert.All([AiFeature.PronunciationScoring, AiFeature.SpeechSynthesis], f =>
        {
            var c = catalog.Get(f);
            Assert.Equal(AiProviderKind.SelfHosted, c.Provider);
            Assert.False(c.Configured);
            Assert.Empty(c.Models);
        });
    }

    [Fact]
    public void Pronunciation_EnabledWithBaseUrl_IsConfigured_AndBlankBaseUrlIsNot()
    {
        Assert.True(Create().Get(AiFeature.PronunciationScoring).Configured);
        Assert.False(Create(pronunciation: new PronunciationServiceOptions { BaseUrl = "" }).Get(AiFeature.SpeechSynthesis).Configured);
    }
}
