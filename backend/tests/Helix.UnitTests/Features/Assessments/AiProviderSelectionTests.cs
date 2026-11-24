using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Helix.UnitTests.Features.Assessments;

// Catalog and placement run on the provider named by Ai:Provider (DeepSeek by default). The rest of AI Practice is registered
// elsewhere and always uses Gemini, because it sends the student's recorded speech. The two practice question sets have their own
// setting, Ai:PracticeProvider (DeepSeek by default).
public sealed class AiProviderSelectionTests
{
    private static IConfiguration Config(params (string Key, string? Value)[] values) =>
        new ConfigurationBuilder().AddInMemoryCollection(values.Select(v => new KeyValuePair<string, string?>(v.Key, v.Value))).Build();

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("DeepSeek")]
    [InlineData("deepseek")]
    [InlineData(" DEEPSEEK ")]
    public void NoSettingOrDeepSeek_SelectsDeepSeek(string? value)
    {
        Assert.Equal(TextAiProvider.DeepSeek, AiProviderSelection.Resolve(Config(("Ai:Provider", value))));
        Assert.Equal(TextAiProvider.DeepSeek, AiProviderSelection.Resolve(Config()));
    }

    [Theory]
    [InlineData("Gemini")]
    [InlineData("gemini")]
    [InlineData(" GEMINI ")]
    public void Gemini_CanStillBeSelected(string value) =>
        Assert.Equal(TextAiProvider.Gemini, AiProviderSelection.Resolve(Config(("Ai:Provider", value))));

    [Theory]
    [InlineData("OpenAI")]
    [InlineData("Deep Seek")]
    [InlineData("1")]
    [InlineData("7")]
    public void AnUnknownProvider_StopsStartupInsteadOfFallingBack(string value)
    {
        var error = Assert.Throws<InvalidOperationException>(() => AiProviderSelection.Resolve(Config(("Ai:Provider", value))));
        Assert.Contains("Ai:Provider", error.Message);
        Assert.Contains("DeepSeek or Gemini", error.Message);
    }

    private static ServiceProvider Build(IConfiguration configuration)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.Configure<GeminiOptions>(configuration.GetSection(GeminiOptions.SectionName));
        AiTextProviderRegistration.Add(services, configuration);
        return services.BuildServiceProvider();
    }

    [Fact]
    public void ByDefault_AllFourServicesAreBackedByDeepSeek()
    {
        using var provider = Build(Config());

        Assert.IsType<DeepSeekCatalogQuestionGenerator>(provider.GetRequiredService<ICatalogQuestionGenerator>());
        Assert.IsType<DeepSeekCatalogQuestionCompleter>(provider.GetRequiredService<ICatalogQuestionCompleter>());
        Assert.IsType<DeepSeekCatalogReviewer>(provider.GetRequiredService<ICatalogAiReviewer>());
        Assert.IsType<DeepSeekPlacementFeedbackGenerator>(provider.GetRequiredService<IPlacementFeedbackGenerator>());
    }

    [Fact]
    public void Gemini_RestoresTheFormerRegistrations()
    {
        using var provider = Build(Config(("Ai:Provider", "Gemini")));

        Assert.IsType<GeminiCatalogQuestionGenerator>(provider.GetRequiredService<ICatalogQuestionGenerator>());
        Assert.IsType<GeminiCatalogQuestionCompleter>(provider.GetRequiredService<ICatalogQuestionCompleter>());
        Assert.IsType<GeminiCatalogReviewer>(provider.GetRequiredService<ICatalogAiReviewer>());
        Assert.IsType<GeminiPlacementFeedbackGenerator>(provider.GetRequiredService<IPlacementFeedbackGenerator>());
    }

    [Fact]
    public void TheDeepSeekSection_IsBoundFromConfiguration_WithDocumentedDefaults()
    {
        using var defaults = Build(Config());
        var unset = defaults.GetRequiredService<Microsoft.Extensions.Options.IOptions<DeepSeekOptions>>().Value;
        Assert.Equal("deepseek-flash", unset.Model);
        Assert.Equal("https://api.deepseek.com", unset.BaseUrl);
        Assert.Equal("", unset.ApiKey);
        Assert.True(unset.GenerateThinking);
        Assert.False(unset.ExtractThinking);

        using var configured = Build(Config(("DeepSeek:ApiKey", "k"), ("DeepSeek:Model", "other-model"),
            ("DeepSeek:BaseUrl", "https://gateway.example.com/v1"), ("DeepSeek:ExtractThinking", "true")));
        var bound = configured.GetRequiredService<Microsoft.Extensions.Options.IOptions<DeepSeekOptions>>().Value;
        Assert.Equal("k", bound.ApiKey);
        Assert.Equal("other-model", bound.Model);
        Assert.Equal("https://gateway.example.com/v1", bound.BaseUrl);
        Assert.True(bound.ExtractThinking);
    }

    [Fact]
    public void ADoubleUnderscoreEnvironmentName_MapsToTheDeepSeekSection()
    {
        // .env files and the process environment use "DeepSeek__ApiKey"; configuration reads that as "DeepSeek:ApiKey".
        var variables = new Dictionary<string, string?>
        {
            ["TEST_DS_PROBE__DeepSeek__ApiKey"] = "from-env",
            ["TEST_DS_PROBE__Ai__Provider"] = "Gemini"
        };
        foreach (var (key, value) in variables) Environment.SetEnvironmentVariable(key, value);
        try
        {
            var configuration = new ConfigurationBuilder().AddEnvironmentVariables("TEST_DS_PROBE__").Build();
            Assert.Equal("from-env", configuration["DeepSeek:ApiKey"]);
            Assert.Equal(TextAiProvider.Gemini, AiProviderSelection.Resolve(configuration));
        }
        finally
        {
            foreach (var key in variables.Keys) Environment.SetEnvironmentVariable(key, null);
        }
    }

    // ---- the proficiency review: its own setting, Gemini unless set otherwise

    [Theory]
    [InlineData(null, typeof(GeminiProficiencySummaryGenerator))]
    [InlineData("", typeof(GeminiProficiencySummaryGenerator))]
    [InlineData("Gemini", typeof(GeminiProficiencySummaryGenerator))]
    [InlineData(" deepseek ", typeof(DeepSeekProficiencySummaryGenerator))]
    public void TheProficiencyReview_UsesItsOwnSetting_AndGeminiByDefault(string? value, Type expected)
    {
        // The catalog stays on DeepSeek either way: the two settings never move each other.
        using var provider = Build(value is null ? Config() : Config(("Ai:ProficiencyProvider", value)));

        Assert.IsType(expected, provider.GetRequiredService<IProficiencySummaryGenerator>());
        Assert.IsType<DeepSeekCatalogQuestionGenerator>(provider.GetRequiredService<ICatalogQuestionGenerator>());
    }

    [Fact]
    public void TheProficiencyReview_HasItsOwnGeminiModelAndFallback_ByDefault()
    {
        using var provider = Build(Config(("Gemini:Model", "gemini-3.1-flash-lite")));
        var gemini = provider.GetRequiredService<Microsoft.Extensions.Options.IOptions<GeminiOptions>>().Value;

        Assert.Equal(("gemini-3.8-flash", "gemini-3.5-flash", "low"), (gemini.ProficiencyModel, gemini.ProficiencyFallbackModel, gemini.ProficiencyThinkingLevel));
        Assert.Throws<InvalidOperationException>(() => Build(Config(("Ai:ProficiencyProvider", "Claude"))));
    }

    // ---- the two practice question sets: their own setting

    private static ServiceProvider BuildPractice(IConfiguration configuration)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.Configure<GeminiOptions>(configuration.GetSection(GeminiOptions.SectionName));
        services.AddHttpClient<IAiPersonalizationService, GeminiPersonalizationService>();
        AiTextProviderRegistration.Add(services, configuration);
        AiTextProviderRegistration.AddPractice(services, configuration);
        return services.BuildServiceProvider();
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("  ")]
    [InlineData("DeepSeek")]
    [InlineData(" deepseek ")]
    public void ThePracticeSets_DefaultToDeepSeek(string? value)
    {
        Assert.Equal(TextAiProvider.DeepSeek, AiProviderSelection.ResolvePractice(Config(("Ai:PracticeProvider", value))));

        using var provider = BuildPractice(Config(("Ai:PracticeProvider", value)));
        Assert.IsType<DeepSeekPracticeQuestionGenerator>(provider.GetRequiredService<IPracticeQuestionGenerator>());
    }

    [Theory]
    [InlineData("Gemini")]
    [InlineData("gemini")]
    [InlineData(" GEMINI ")]
    public void ThePracticeSets_CanGoBackToGemini_WhichIsTheServiceTheRestOfAiPracticeUses(string value)
    {
        using var provider = BuildPractice(Config(("Ai:PracticeProvider", value)));

        Assert.IsType<GeminiPersonalizationService>(provider.GetRequiredService<IPracticeQuestionGenerator>());
        Assert.IsType<GeminiPersonalizationService>(provider.GetRequiredService<IAiPersonalizationService>());
    }

    [Theory]
    [InlineData("OpenAI")]
    [InlineData("Deep Seek")]
    [InlineData("1")]
    public void AnUnknownPracticeProvider_StopsStartupNamingTheRightSetting(string value)
    {
        var error = Assert.Throws<InvalidOperationException>(() => BuildPractice(Config(("Ai:PracticeProvider", value))));

        Assert.Contains("Ai:PracticeProvider", error.Message);
        Assert.Contains("DeepSeek or Gemini", error.Message);
    }

    [Fact]
    public void TheTwoSettings_AreIndependent()
    {
        using var practiceOnGemini = BuildPractice(Config(("Ai:PracticeProvider", "Gemini")));
        Assert.IsType<DeepSeekCatalogReviewer>(practiceOnGemini.GetRequiredService<ICatalogAiReviewer>());
        Assert.IsType<GeminiPersonalizationService>(practiceOnGemini.GetRequiredService<IPracticeQuestionGenerator>());

        using var catalogOnGemini = BuildPractice(Config(("Ai:Provider", "Gemini")));
        Assert.IsType<GeminiCatalogReviewer>(catalogOnGemini.GetRequiredService<ICatalogAiReviewer>());
        Assert.IsType<DeepSeekPracticeQuestionGenerator>(catalogOnGemini.GetRequiredService<IPracticeQuestionGenerator>());
    }

    [Fact]
    public void ThePracticeSets_ShareTheDeepSeekSection_AndThinkingIsOffByDefault()
    {
        using var provider = BuildPractice(Config(("DeepSeek:TimeoutSeconds", "45")));

        // Resolving the generator builds its typed HttpClient, so a bad timeout setting would throw here.
        Assert.IsType<DeepSeekPracticeQuestionGenerator>(provider.GetRequiredService<IPracticeQuestionGenerator>());
        var bound = provider.GetRequiredService<Microsoft.Extensions.Options.IOptions<DeepSeekOptions>>().Value;
        Assert.Equal(45, bound.TimeoutSeconds);
        Assert.False(bound.PracticeThinking);
    }
}
