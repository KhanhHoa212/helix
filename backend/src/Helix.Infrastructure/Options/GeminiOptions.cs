namespace Helix.Infrastructure.Options;

public sealed class GeminiOptions
{
    public const string SectionName = "Gemini";

    private string? _fastModel;
    private string? _analysisModel;

    public string ApiKey { get; set; } = string.Empty;

    /// <summary>Default model, used for any role that has no model of its own.</summary>
    public string Model { get; set; } = "gemini-3.1-flash-lite";

    /// <summary>
    /// Upper bound for every Gemini request (HttpClient timeout). Session reports and workouts
    /// are generated in one larger call and may use most of it.
    /// </summary>
    public int TimeoutSeconds { get; set; } = 60;

    /// <summary>
    /// Timeout for one roleplay turn attempt. A turn that hangs is cut here and retried once,
    /// so the learner is never left waiting for the full <see cref="TimeoutSeconds"/>.
    /// </summary>
    public int TurnTimeoutSeconds { get; set; } = 20;

    /// <summary>Model for live roleplay turns (latency sensitive). Falls back to <see cref="Model"/>.</summary>
    public string FastModel
    {
        get => string.IsNullOrWhiteSpace(_fastModel) ? Model : _fastModel;
        set => _fastModel = value;
    }

    /// <summary>Model for session reports and workouts. Falls back to <see cref="Model"/>.</summary>
    public string AnalysisModel
    {
        get => string.IsNullOrWhiteSpace(_analysisModel) ? Model : _analysisModel;
        set => _analysisModel = value;
    }
}
