namespace Helix.Infrastructure.Options;

public sealed class GeminiOptions
{
    public const string SectionName = "Gemini";

    public string ApiKey { get; set; } = string.Empty;
    public string AnalysisModel { get; set; } = "gemini-3.5-flash";
    public string FastModel { get; set; } = "gemini-3.5-flash";
    public string FallbackModel { get; set; } = "gemini-3.5-flash-lite";
    public int TimeoutSeconds { get; set; } = 60;
    public string ThinkingLevel { get; set; } = "minimal";
    public int ThinkingBudget { get; set; } = 0;
}
