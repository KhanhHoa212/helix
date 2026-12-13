using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Helix.Infrastructure.Services.AiUsage;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

// Every text-in, JSON-out AI service runs on Gemini: the question catalog (extraction, generation, completion, quality
// review), the placement and proficiency summaries, assignment feedback for Mentors, the two practice question sets and listening questions.
// The rest of AI Practice (recorded speech) uses the same Gemini integration, registered in DependencyInjection.
internal static class AiTextProviderRegistration
{
    internal static void Add(IServiceCollection services)
    {
        services.AddHttpClient<IExerciseQuestionExtractor, GeminiExerciseQuestionExtractor>((sp, client) =>
            client.Timeout = GenerationTimeout(sp.GetRequiredService<IOptions<GeminiOptions>>().Value))
            .AddAiUsageHandler(AiFeature.ExerciseExtraction, readGeminiUsage: true);
        // The topic of each question of a published class exercise, chosen by a background job (learning-profile slice 4.3).
        services.AddHttpClient<IExerciseTopicTagger, GeminiExerciseTopicTagger>((sp, client) =>
            client.Timeout = RequestTimeout(sp.GetRequiredService<IOptions<GeminiOptions>>().Value))
            .AddAiUsageHandler(AiFeature.ExerciseTopicTagging, readGeminiUsage: true);
        services.AddHttpClient<ICatalogQuestionGenerator, GeminiCatalogQuestionGenerator>((sp, client) =>
            // Generating several questions takes longer than a quality check, so it has its own budget.
            client.Timeout = GenerationTimeout(sp.GetRequiredService<IOptions<GeminiOptions>>().Value))
            .AddAiUsageHandler(AiFeature.CatalogGeneration, readGeminiUsage: true);
        services.AddHttpClient<ICatalogQuestionCompleter, GeminiCatalogQuestionCompleter>((sp, client) =>
            // Completing missing answers and explanations shares the generation timeout budget.
            client.Timeout = GenerationTimeout(sp.GetRequiredService<IOptions<GeminiOptions>>().Value))
            .AddAiUsageHandler(AiFeature.CatalogCompletion, readGeminiUsage: true);
        services.AddHttpClient<IPlacementFeedbackGenerator, GeminiPlacementFeedbackGenerator>((sp, client) =>
            client.Timeout = RequestTimeout(sp.GetRequiredService<IOptions<GeminiOptions>>().Value))
            .AddAiUsageHandler(AiFeature.PlacementFeedback, readGeminiUsage: true);
        // The proficiency review limits each model attempt itself (GeminiOptions.ProficiencyTimeoutSeconds) and may ask a fallback
        // model after the first, so the client only bounds the two attempts together.
        services.AddHttpClient<IProficiencySummaryGenerator, GeminiProficiencySummaryGenerator>(client =>
            client.Timeout = TimeSpan.FromSeconds(180))
            .AddAiUsageHandler(AiFeature.ProficiencySummary, readGeminiUsage: true);
        services.AddHttpClient<ICatalogAiReviewer, GeminiCatalogReviewer>((sp, client) =>
            client.Timeout = TimeSpan.FromSeconds(sp.GetRequiredService<IOptions<GeminiOptions>>().Value.TimeoutSeconds))
            .AddAiUsageHandler(AiFeature.CatalogReview, readGeminiUsage: true);
        // The class creation assistant reads one chat message into draft fields; its attempts share one budget of its own.
        services.AddHttpClient<IClassAssistantInterpreter, GeminiClassAssistantInterpreter>((sp, client) =>
            client.Timeout = GeminiClassAssistantInterpreter.Budget(sp.GetRequiredService<IOptions<AssistantOptions>>().Value))
            .AddAiUsageHandler(AiFeature.AcademicAssistant, readGeminiUsage: true);
        services.AddHttpClient<IClassAssistantReplyWriter, GeminiClassAssistantReplyWriter>(client =>
            client.Timeout = GeminiClassAssistantReplyWriter.Timeout)
            .AddAiUsageHandler(AiFeature.AcademicAssistant, readGeminiUsage: true);
        services.AddHttpClient<IClassAssistantAgent, GeminiClassAssistantAgent>((sp, client) =>
            client.Timeout = GeminiClassAssistantAgent.Budget(sp.GetRequiredService<IOptions<AssistantOptions>>().Value))
            .AddAiUsageHandler(AiFeature.AcademicAssistant, readGeminiUsage: true);
        // The Gemini AI Practice client also implements assignment feedback (FeedbackModel / FeedbackApiKey).
        services.AddTransient<IAiFeedbackService>(sp =>
            (GeminiPersonalizationService)sp.GetRequiredService<IAiPersonalizationService>());
    }

    /// <summary>The two practice question sets reuse the Gemini service the rest of AI Practice uses.</summary>
    internal static void AddPractice(IServiceCollection services) =>
        services.AddTransient<IPracticeQuestionGenerator>(sp =>
            (GeminiPersonalizationService)sp.GetRequiredService<IAiPersonalizationService>());

    /// <summary>Listening practice: questions written from each curated video's transcript.</summary>
    internal static void AddListening(IServiceCollection services) =>
        services.AddHttpClient<IListeningQuizWriter, GeminiListeningQuizWriter>((sp, client) =>
            client.Timeout = RequestTimeout(sp.GetRequiredService<IOptions<GeminiOptions>>().Value))
            .AddAiUsageHandler(AiFeature.ListeningQuiz, readGeminiUsage: true);

    private static TimeSpan RequestTimeout(GeminiOptions options) =>
        TimeSpan.FromSeconds(Math.Clamp(options.TimeoutSeconds, 10, 180));

    // One request may carry a long thinking phase, so generation and completion use the larger of the two budgets.
    private static TimeSpan GenerationTimeout(GeminiOptions options) =>
        TimeSpan.FromSeconds(Math.Clamp(Math.Max(options.TimeoutSeconds, options.GenerationTimeoutSeconds), 30, 180));
}
