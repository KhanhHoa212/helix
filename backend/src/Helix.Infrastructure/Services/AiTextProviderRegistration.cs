using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

internal enum TextAiProvider { DeepSeek, Gemini }

internal static class AiProviderSelection
{
    internal const string ConfigKey = "Ai:Provider";
    // The two AI practice question sets (a set about a skill, a set from the student's mistakes) have a setting of their own: the
    // rest of AI Practice sends recorded speech and stays on Gemini, so Ai:Provider cannot cover it.
    internal const string PracticeConfigKey = "Ai:PracticeProvider";

    // DeepSeek unless the setting says otherwise. A value that names no provider stops the application at startup:
    // quietly falling back would send questions to a provider the operator did not choose.
    internal static TextAiProvider ResolvePractice(IConfiguration configuration) => Resolve(configuration, PracticeConfigKey);

    internal static TextAiProvider Resolve(IConfiguration configuration, string key = ConfigKey)
    {
        var value = configuration[key];
        if (string.IsNullOrWhiteSpace(value)) return TextAiProvider.DeepSeek;
        // Letters only: Enum.TryParse would read "1" as the second provider.
        var name = value.Trim();
        if (name.All(char.IsLetter) && Enum.TryParse<TextAiProvider>(name, ignoreCase: true, out var provider) && Enum.IsDefined(provider)) return provider;
        throw new InvalidOperationException($"Unsupported {key} value '{value}'. Use DeepSeek or Gemini.");
    }
}

// The question catalog (extraction, generation, completion, quality review), the placement summary and the assignment
// AI feedback for Mentors (question explanations, essay evaluation) are text-in, JSON-out, so they run on the provider
// chosen by Ai:Provider. The rest of AI Practice is not registered here: it sends the student's recorded speech, which
// only the Gemini integration accepts. The two practice question sets are text in, JSON out as well, and run on the
// provider chosen by Ai:PracticeProvider (see AddPractice).
internal static class AiTextProviderRegistration
{
    internal static void Add(IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<DeepSeekOptions>(configuration.GetSection(DeepSeekOptions.SectionName));
        if (AiProviderSelection.Resolve(configuration) == TextAiProvider.Gemini) AddGemini(services);
        else AddDeepSeek(services);
    }

    /// <summary>
    /// The two practice question sets. DeepSeek by default; Gemini when Ai:PracticeProvider says so. The Gemini choice reuses the
    /// Gemini service the rest of AI Practice already uses, so it needs that service registered too (the application does).
    /// </summary>
    internal static void AddPractice(IServiceCollection services, IConfiguration configuration)
    {
        if (AiProviderSelection.ResolvePractice(configuration) == TextAiProvider.Gemini)
        {
            services.AddTransient<IPracticeQuestionGenerator>(sp => (GeminiPersonalizationService)sp.GetRequiredService<IAiPersonalizationService>());
            return;
        }
        services.Configure<DeepSeekOptions>(configuration.GetSection(DeepSeekOptions.SectionName));
        services.AddHttpClient<IPracticeQuestionGenerator, DeepSeekPracticeQuestionGenerator>((sp, client) =>
            client.Timeout = TimeSpan.FromSeconds(Math.Clamp(sp.GetRequiredService<IOptions<DeepSeekOptions>>().Value.TimeoutSeconds, 10, 180)));
    }

    private static void AddGemini(IServiceCollection services)
    {
        services.AddHttpClient<ICatalogQuestionGenerator, GeminiCatalogQuestionGenerator>((sp, client) =>
        {
            // Generating several questions takes longer than a quality check, so it has its own budget.
            var gemini = sp.GetRequiredService<IOptions<GeminiOptions>>().Value;
            client.Timeout = TimeSpan.FromSeconds(Math.Clamp(Math.Max(gemini.TimeoutSeconds, gemini.GenerationTimeoutSeconds), 30, 180));
        });
        services.AddHttpClient<ICatalogQuestionCompleter, GeminiCatalogQuestionCompleter>((sp, client) =>
        {
            // Completing missing answers and explanations shares the generation timeout budget.
            var gemini = sp.GetRequiredService<IOptions<GeminiOptions>>().Value;
            client.Timeout = TimeSpan.FromSeconds(Math.Clamp(Math.Max(gemini.TimeoutSeconds, gemini.GenerationTimeoutSeconds), 30, 180));
        });
        services.AddHttpClient<IPlacementFeedbackGenerator, GeminiPlacementFeedbackGenerator>((sp, client) =>
            client.Timeout = TimeSpan.FromSeconds(Math.Clamp(sp.GetRequiredService<IOptions<GeminiOptions>>().Value.TimeoutSeconds, 10, 180)));
        services.AddHttpClient<ICatalogAiReviewer, GeminiCatalogReviewer>((sp, client) =>
            client.Timeout = TimeSpan.FromSeconds(sp.GetRequiredService<IOptions<GeminiOptions>>().Value.TimeoutSeconds));
        // The Gemini AI Practice client also implements assignment feedback (FeedbackModel / FeedbackApiKey).
        services.AddTransient<IAiFeedbackService>(sp =>
            (GeminiPersonalizationService)sp.GetRequiredService<IAiPersonalizationService>());
    }

    private static void AddDeepSeek(IServiceCollection services)
    {
        services.AddHttpClient<ICatalogQuestionGenerator, DeepSeekCatalogQuestionGenerator>((sp, client) =>
            client.Timeout = GenerationTimeout(sp.GetRequiredService<IOptions<DeepSeekOptions>>().Value));
        services.AddHttpClient<ICatalogQuestionCompleter, DeepSeekCatalogQuestionCompleter>((sp, client) =>
            client.Timeout = GenerationTimeout(sp.GetRequiredService<IOptions<DeepSeekOptions>>().Value));
        services.AddHttpClient<IPlacementFeedbackGenerator, DeepSeekPlacementFeedbackGenerator>((sp, client) =>
            client.Timeout = TimeSpan.FromSeconds(Math.Clamp(sp.GetRequiredService<IOptions<DeepSeekOptions>>().Value.TimeoutSeconds, 10, 180)));
        services.AddHttpClient<ICatalogAiReviewer, DeepSeekCatalogReviewer>((sp, client) =>
            client.Timeout = TimeSpan.FromSeconds(Math.Clamp(sp.GetRequiredService<IOptions<DeepSeekOptions>>().Value.TimeoutSeconds, 10, 180)));
        services.AddHttpClient<IAiFeedbackService, DeepSeekAiFeedbackService>((sp, client) =>
            client.Timeout = TimeSpan.FromSeconds(Math.Clamp(sp.GetRequiredService<IOptions<DeepSeekOptions>>().Value.TimeoutSeconds, 10, 180)));
    }

    // One request may carry a long reasoning phase, so generation and completion use the larger of the two budgets.
    private static TimeSpan GenerationTimeout(DeepSeekOptions options) =>
        TimeSpan.FromSeconds(Math.Clamp(Math.Max(options.TimeoutSeconds, options.GenerationTimeoutSeconds), 30, 180));
}
