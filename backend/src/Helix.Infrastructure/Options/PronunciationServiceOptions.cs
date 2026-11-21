namespace Helix.Infrastructure.Options;

public sealed class PronunciationServiceOptions
{
    public const string SectionName = "PronunciationService";

    public bool Enabled { get; set; } = true;

    public string BaseUrl { get; set; } = "http://127.0.0.1:5051";

    /// <summary>
    /// Shared secret sent as <c>X-Internal-Key</c>; the service checks it when its <c>INTERNAL_API_KEY</c> is set.
    /// Empty = no header (local development).
    /// </summary>
    public string? ApiKey { get; set; }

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
    /// <summary>Points a client at the service and adds the internal key, when one is configured.</summary>
    public void ConfigureClient(HttpClient client)
    {
        client.BaseAddress = ResolveBaseAddress();
        if (!string.IsNullOrWhiteSpace(ApiKey))
            client.DefaultRequestHeaders.Add("X-Internal-Key", ApiKey.Trim());
    }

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
