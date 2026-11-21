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

    /// <summary>
    /// The service address as an absolute http(s) URI ending in "/", or <c>null</c> when it is missing or
    /// unusable. A value without a scheme ("127.0.0.1:5051") means http, so a typo in .env turns the service
    /// off instead of throwing on every request.
    /// </summary>
    public Uri? ResolveBaseAddress()
    {
        var value = BaseUrl?.Trim();
        if (string.IsNullOrEmpty(value))
            return null;
        if (!value.Contains("://", StringComparison.Ordinal))
            value = "http://" + value;

        return Uri.TryCreate(value.TrimEnd('/') + "/", UriKind.Absolute, out var uri)
            && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)
                ? uri
                : null;
    }
}
