using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services.AiUsage;

/// <summary>
/// Reads the model each service actually tries (primary, then fallbacks) from the options. The expressions below mirror
/// the ones in the services; <c>AiFeatureCatalogTests</c> pins each mapping. Options are read on every call so a
/// reloaded configuration shows up without a restart.
/// </summary>
public sealed class AiFeatureCatalog(
    IOptions<GeminiOptions> gemini,
    IOptions<AssistantOptions> assistant,
    IOptions<PronunciationServiceOptions> pronunciation) : IAiFeatureCatalog
{
    private static readonly AiFeature[] Features = Enum.GetValues<AiFeature>();

    public IReadOnlyList<AiFeatureConfiguration> GetAll() => Features.Select(Get).ToArray();

    public AiFeatureConfiguration Get(AiFeature feature)
    {
        var g = gemini.Value;
        if (feature is AiFeature.PronunciationScoring or AiFeature.SpeechSynthesis)
        {
            var p = pronunciation.Value;
            return new(feature, AiProviderKind.SelfHosted, p.Enabled && !string.IsNullOrWhiteSpace(p.BaseUrl), []);
        }

        var mainKey = !string.IsNullOrWhiteSpace(g.ApiKey);
        // Assignment feedback and question explanations use their own key when one is set, else the main key.
        var feedbackKey = !string.IsNullOrWhiteSpace(g.FeedbackApiKey) || mainKey;

        return feature switch
        {
            AiFeature.AcademicAssistant => Gemini(feature, mainKey,
                GeminiClassAssistantInterpreter.Models(g, assistant.Value), requireModel: true),
            AiFeature.ExerciseExtraction => Gemini(feature, mainKey,
                Clean([Or(g.ExtractModel, g.Model), .. Split(g.FallbackModels)])),
            AiFeature.QuestionExplanation or AiFeature.SubmissionFeedback => Gemini(feature, feedbackKey,
                Clean([Or(g.FeedbackModel, g.Model)])),
            AiFeature.CatalogGeneration => Gemini(feature, mainKey, Clean([g.Model, .. Split(g.FallbackModels)])),
            AiFeature.CatalogCompletion or AiFeature.CatalogReview or AiFeature.PlacementFeedback or AiFeature.ListeningQuiz
                or AiFeature.ExerciseTopicTagging =>
                Gemini(feature, mainKey, Clean([g.Model])),
            AiFeature.ProficiencySummary => Gemini(feature, mainKey, Clean([g.ProficiencyModel, g.ProficiencyFallbackModel])),
            AiFeature.PracticeConversation => Gemini(feature, mainKey, Clean([g.FastModel, g.TurnFallbackModel])),
            AiFeature.PracticeSummary or AiFeature.SkillWorkout or AiFeature.MistakeWorkout or AiFeature.DictationDeck =>
                Gemini(feature, mainKey, Clean([g.AnalysisModel])),
            _ => throw new ArgumentOutOfRangeException(nameof(feature), feature, "Unknown AI feature.")
        };
    }

    private static AiFeatureConfiguration Gemini(
        AiFeature feature, bool keyPresent, IReadOnlyList<string> models, bool requireModel = false) =>
        new(feature, AiProviderKind.Gemini, keyPresent && (!requireModel || models.Count > 0), models);

    private static string? Or(string? value, string? fallback) => string.IsNullOrWhiteSpace(value) ? fallback : value;

    private static IEnumerable<string?> Split(string? list) =>
        (list ?? string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private static string[] Clean(IEnumerable<string?> models) =>
        models.Where(m => !string.IsNullOrWhiteSpace(m))
            .Select(m => m!.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();
}
