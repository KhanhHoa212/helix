namespace Helix.Application.Contracts.Services;

/// <summary>
/// Neural text-to-speech for the AI Speaking voices, served by pronunciation-service (Edge TTS).
/// Best-effort: implementations return <c>null</c> / <c>false</c> when the service is disabled,
/// unreachable or fails, and the browser then speaks with its own voice.
/// </summary>
public interface ISpeechSynthesisService
{
    /// <summary>Starts synthesis and returns the MP3 as a stream that is still being received.</summary>
    Task<SpeechAudio?> SynthesizeAsync(SpeechSynthesisRequest request, CancellationToken cancellationToken = default);

    /// <summary>Asks the service to synthesize and cache a few phrases ahead of time.</summary>
    Task<bool> WarmupAsync(IReadOnlyList<SpeechSynthesisRequest> items, CancellationToken cancellationToken = default);
}

public sealed record SpeechSynthesisRequest(string Text, string? Voice = null, string? Rate = null, string? Pitch = null);

/// <summary>
/// Audio being streamed from the speech service. Dispose it after the stream has been copied:
/// that releases the upstream connection.
/// </summary>
public sealed class SpeechAudio : IAsyncDisposable
{
    private readonly IDisposable? _owner;

    public SpeechAudio(Stream content, string contentType, string? cacheControl, IDisposable? owner = null)
    {
        Content = content;
        ContentType = contentType;
        CacheControl = cacheControl;
        _owner = owner;
    }

    public Stream Content { get; }

    public string ContentType { get; }

    public string? CacheControl { get; }

    public async ValueTask DisposeAsync()
    {
        await Content.DisposeAsync();
        _owner?.Dispose();
    }
}
