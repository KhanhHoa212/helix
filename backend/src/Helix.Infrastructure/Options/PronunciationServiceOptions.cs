namespace Helix.Infrastructure.Options;

public sealed class PronunciationServiceOptions
{
    public const string SectionName = "PronunciationService";

    public bool Enabled { get; set; } = true;

    public string BaseUrl { get; set; } = "http://127.0.0.1:5051";

    public int TimeoutSeconds { get; set; } = 20;

    public int ConnectTimeoutSeconds { get; set; } = 3;

    public int MaxConcurrentScoring { get; set; } = 2;

    public int CircuitBreakSeconds { get; set; } = 60;

    public int MaxCircuitBreakSeconds { get; set; } = 300;
}
