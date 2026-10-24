namespace Helix.Infrastructure.Options;

public sealed class GeminiOptions
{
    public const string SectionName = "Gemini";

    public string ApiKey { get; set; } = string.Empty;
    public string Model { get; set; } = "gemini-2.5-flash";
    public int TimeoutSeconds { get; set; } = 60;

    /// <summary>
    /// Backward-compatibility alias for AnalysisModel in existing environment configs.
    /// </summary>
    public string AnalysisModel
    {
        get => Model;
        set
        {
            if (!string.IsNullOrWhiteSpace(value))
            {
                Model = value;
            }
        }
    }

    /// <summary>
    /// Backward-compatibility alias for FastModel in existing environment configs.
    /// </summary>
    public string FastModel
    {
        get => Model;
        set
        {
            if (!string.IsNullOrWhiteSpace(value))
            {
                Model = value;
            }
        }
    }
}
