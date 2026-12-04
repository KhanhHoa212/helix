using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

// Every text AI service runs on Gemini: there is no provider setting to choose from.
public sealed class AiProviderSelectionTests
{
    private static ServiceProvider Build()
    {
        var configuration = new ConfigurationBuilder().Build();
        var services = new ServiceCollection();
        services.AddLogging();
        services.Configure<GeminiOptions>(configuration.GetSection(GeminiOptions.SectionName));
        // The AI clients carry the usage handler, which needs the usage queue, the user and the clock.
        services.AddSingleton<Helix.Infrastructure.Services.AiUsage.AiUsageQueue>();
        services.AddSingleton(Mock.Of<ICurrentUserService>());
        services.AddSingleton(Mock.Of<IDateTimeService>());
        services.AddHttpClient<IAiPersonalizationService, GeminiPersonalizationService>();
        AiTextProviderRegistration.Add(services);
        AiTextProviderRegistration.AddPractice(services);
        AiTextProviderRegistration.AddListening(services);
        return services.BuildServiceProvider();
    }

    [Fact]
    public void EveryTextService_IsBackedByGemini()
    {
        using var provider = Build();

        Assert.IsType<GeminiExerciseQuestionExtractor>(provider.GetRequiredService<IExerciseQuestionExtractor>());
        Assert.IsType<GeminiCatalogQuestionGenerator>(provider.GetRequiredService<ICatalogQuestionGenerator>());
        Assert.IsType<GeminiCatalogQuestionCompleter>(provider.GetRequiredService<ICatalogQuestionCompleter>());
        Assert.IsType<GeminiCatalogReviewer>(provider.GetRequiredService<ICatalogAiReviewer>());
        Assert.IsType<GeminiPlacementFeedbackGenerator>(provider.GetRequiredService<IPlacementFeedbackGenerator>());
        Assert.IsType<GeminiPersonalizationService>(provider.GetRequiredService<IAiFeedbackService>());
        Assert.IsType<GeminiPersonalizationService>(provider.GetRequiredService<IPracticeQuestionGenerator>());
        Assert.IsType<GeminiListeningQuizWriter>(provider.GetRequiredService<IListeningQuizWriter>());
        Assert.IsType<GeminiProficiencySummaryGenerator>(provider.GetRequiredService<IProficiencySummaryGenerator>());
    }

    [Fact]
    public void TheProficiencyReview_HasItsOwnGeminiModelAndFallback_ByDefault()
    {
        using var provider = Build();
        var gemini = provider.GetRequiredService<Microsoft.Extensions.Options.IOptions<GeminiOptions>>().Value;

        Assert.Equal(("gemini-3.8-flash", "gemini-3.5-flash", "low"), (gemini.ProficiencyModel, gemini.ProficiencyFallbackModel, gemini.ProficiencyThinkingLevel));
    }

    [Fact]
    public void ListeningPrompts_AvoidNothingOnAFirstTry() =>
        Assert.Equal(string.Empty, ListeningQuizPrompts.AvoidSection([]));

    [Theory]
    [InlineData("A1", "beginner")]
    [InlineData("B1", "intermediate")]
    [InlineData("B2", "advanced")]
    [InlineData("C2", "advanced")]
    public void ListeningPrompts_ChangeWithTheLevel(string level, string expected) =>
        Assert.Contains(expected, ListeningQuizPrompts.LevelGuidance(level));
}
