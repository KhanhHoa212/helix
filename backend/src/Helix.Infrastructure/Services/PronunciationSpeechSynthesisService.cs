using System.Net.Http.Json;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Calls the Edge TTS endpoints of pronunciation-service (<c>/api/v1/tts/*</c>), so the browser can reach
/// them through the backend's own origin. The audio is passed on while it is synthesized: the response is
/// read headers-first and its body is never buffered here.
/// </summary>
public sealed class PronunciationSpeechSynthesisService : ISpeechSynthesisService
{
    private const string SynthesizePath = "api/v1/tts/synthesize";
    private const string WarmupPath = "api/v1/tts/warmup";

    private readonly HttpClient _httpClient;
    private readonly PronunciationServiceOptions _options;
    private readonly ILogger<PronunciationSpeechSynthesisService> _logger;
    private readonly IAiUsageTracker _usage;

    public PronunciationSpeechSynthesisService(
        HttpClient httpClient,
        IOptions<PronunciationServiceOptions> options,
        ILogger<PronunciationSpeechSynthesisService> logger,
        IAiUsageTracker? usageTracker = null)
    {
        _usage = usageTracker ?? NullAiUsageTracker.Instance;
        _httpClient = httpClient;
        _options = options.Value;
        _logger = logger;
    }

    private bool Available => _options.Enabled && _httpClient.BaseAddress is not null;

    public Task<SpeechAudio?> SynthesizeAsync(
        SpeechSynthesisRequest request,
        CancellationToken cancellationToken = default) =>
        // Service off or nothing to say: not an AI operation, so nothing is tracked.
        !Available || string.IsNullOrWhiteSpace(request.Text)
            ? Task.FromResult<SpeechAudio?>(null)
            : _usage.TrackAsync(AiFeature.SpeechSynthesis, cancellationToken,
                () => SynthesizeCoreAsync(request, cancellationToken),
                result => result is null);

    private async Task<SpeechAudio?> SynthesizeCoreAsync(
        SpeechSynthesisRequest request,
        CancellationToken cancellationToken)
    {
        if (!Available || string.IsNullOrWhiteSpace(request.Text))
            return null;

        var query = new List<string> { "text=" + Uri.EscapeDataString(request.Text.Trim()) };
        if (!string.IsNullOrWhiteSpace(request.Voice)) query.Add("voice=" + Uri.EscapeDataString(request.Voice));
        if (!string.IsNullOrWhiteSpace(request.Rate)) query.Add("rate=" + Uri.EscapeDataString(request.Rate));
        if (!string.IsNullOrWhiteSpace(request.Pitch)) query.Add("pitch=" + Uri.EscapeDataString(request.Pitch));

        HttpResponseMessage? response = null;
        try
        {
            response = await _httpClient.GetAsync(
                SynthesizePath + "?" + string.Join('&', query),
                HttpCompletionOption.ResponseHeadersRead,
                cancellationToken);

            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("Speech synthesis returned HTTP {StatusCode}.", (int)response.StatusCode);
                response.Dispose();
                return null;
            }

            var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            return new SpeechAudio(
                stream,
                response.Content.Headers.ContentType?.ToString() ?? "audio/mpeg",
                response.Headers.CacheControl?.ToString(),
                response);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "Speech synthesis is unavailable.");
            response?.Dispose();
            return null;
        }
    }

    public Task<bool> WarmupAsync(
        IReadOnlyList<SpeechSynthesisRequest> items,
        CancellationToken cancellationToken = default) =>
        !Available || items.Count == 0
            ? Task.FromResult(false)
            : _usage.TrackAsync(AiFeature.SpeechSynthesis, cancellationToken,
                () => WarmupCoreAsync(items, cancellationToken),
                result => !result);

    private async Task<bool> WarmupCoreAsync(
        IReadOnlyList<SpeechSynthesisRequest> items,
        CancellationToken cancellationToken)
    {
        if (!Available || items.Count == 0)
            return false;

        var payload = new
        {
            items = items.Select(i => new { text = i.Text, voice = i.Voice, rate = i.Rate, pitch = i.Pitch })
        };
        try
        {
            using var response = await _httpClient.PostAsJsonAsync(WarmupPath, payload, cancellationToken);
            if (!response.IsSuccessStatusCode)
                _logger.LogWarning("Speech warmup returned HTTP {StatusCode}.", (int)response.StatusCode);
            return response.IsSuccessStatusCode;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "Speech warmup is unavailable.");
            return false;
        }
    }
}
