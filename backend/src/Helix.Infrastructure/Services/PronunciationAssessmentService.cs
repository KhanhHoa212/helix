using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Calls pronunciation-service <c>POST /api/v1/pronunciation/assess</c>.
/// Every failure is logged and swallowed (returns null): GOP scoring enriches a turn,
/// it must never block the roleplay conversation.
/// </summary>
public sealed class PronunciationAssessmentService : IPronunciationAssessmentService
{
    private const string AssessPath = "api/v1/pronunciation/assess";

    private static readonly JsonSerializerOptions WireJsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        PropertyNameCaseInsensitive = true
    };

    private readonly HttpClient _httpClient;
    private readonly PronunciationServiceOptions _options;
    private readonly PronunciationServiceCircuit _circuit;
    private readonly ILogger<PronunciationAssessmentService> _logger;
    private readonly IAiUsageTracker _usage;

    public PronunciationAssessmentService(
        HttpClient httpClient,
        IOptions<PronunciationServiceOptions> options,
        PronunciationServiceCircuit circuit,
        ILogger<PronunciationAssessmentService> logger,
        IAiUsageTracker? usageTracker = null)
    {
        _usage = usageTracker ?? NullAiUsageTracker.Instance;
        _httpClient = httpClient;
        _options = options.Value;
        _circuit = circuit;
        _logger = logger;
    }

    public Task<PronunciationAssessmentResult?> AssessAsync(
        byte[] audioBytes,
        string fileName,
        string contentType,
        string targetText,
        CancellationToken cancellationToken = default,
        bool referenceIsTranscript = false) =>
        // Service off or nothing to assess: not an AI operation, so nothing is tracked. An open circuit is an outage
        // and stays tracked (as a failed AI_NOT_SENT row) inside AssessCoreAsync.
        !_options.Enabled || _httpClient.BaseAddress is null || audioBytes.Length == 0 || string.IsNullOrWhiteSpace(targetText)
            ? Task.FromResult<PronunciationAssessmentResult?>(null)
            : _usage.TrackAsync(AiFeature.PronunciationScoring, cancellationToken,
                () => AssessCoreAsync(audioBytes, fileName, contentType, targetText, cancellationToken, referenceIsTranscript),
                result => result is null);

    private async Task<PronunciationAssessmentResult?> AssessCoreAsync(
        byte[] audioBytes,
        string fileName,
        string contentType,
        string targetText,
        CancellationToken cancellationToken,
        bool referenceIsTranscript)
    {
        if (!_options.Enabled || _httpClient.BaseAddress is null || audioBytes.Length == 0 || string.IsNullOrWhiteSpace(targetText))
            return null;

        // Service recently failed: skip quickly instead of waiting on connect/timeouts again.
        if (!_circuit.TryAcquire())
            return null;

        try
        {
            using var form = new MultipartFormDataContent();
            var audioContent = new ByteArrayContent(audioBytes);
            audioContent.Headers.ContentType = MediaTypeHeaderValue.TryParse(contentType, out var mediaType)
                ? mediaType
                : new MediaTypeHeaderValue("audio/webm");
            form.Add(audioContent, "audio", string.IsNullOrWhiteSpace(fileName) ? "speech.webm" : fileName);
            form.Add(new StringContent(targetText.Trim()), "target_text");
            // Gemini already writes the Vietnamese coaching notes for the turn; skip the second LLM call.
            form.Add(new StringContent("false"), "include_feedback");
            if (referenceIsTranscript)
                form.Add(new StringContent("true"), "check_reference");

            using var response = await _httpClient.PostAsync(AssessPath, form, cancellationToken);

            // 5xx = the service is unhealthy. Any other answer (incl. 4xx for unusable audio)
            // proves it is up.
            if ((int)response.StatusCode >= 500)
                _circuit.RecordFailure($"HTTP {(int)response.StatusCode}");
            else
                _circuit.RecordSuccess();

            if (!response.IsSuccessStatusCode)
            {
                var body = await response.Content.ReadAsStringAsync(cancellationToken);
                _logger.LogWarning(
                    "Pronunciation service returned {StatusCode}: {Body}",
                    (int)response.StatusCode,
                    body.Length > 500 ? body[..500] : body);
                return null;
            }

            var wire = await response.Content.ReadFromJsonAsync<AssessWireResponse>(WireJsonOptions, cancellationToken);
            if (wire is null)
                return null;

            return new PronunciationAssessmentResult(
                wire.TargetText ?? targetText,
                wire.OverallScore,
                wire.FluencyScore,
                wire.CompletenessScore,
                wire.SpeechRateSps,
                wire.DurationSeconds,
                (wire.Words ?? [])
                    .Select(w => new PronunciationWordResult(
                        w.Word ?? string.Empty,
                        w.Score,
                        w.Status ?? string.Empty,
                        (w.Phones ?? [])
                            .Select(p => new PronunciationPhoneResult(p.Phone ?? string.Empty, p.AccuracyScore, p.Status ?? string.Empty))
                            .ToList()))
                    .ToList(),
                // An older service, or a call that did not ask for the check, sends no verdict: the result stays unverified.
                string.IsNullOrWhiteSpace(wire.Quality?.Reliability) ? PronunciationReliability.Unverified : wire.Quality.Reliability,
                wire.Quality?.Verdict);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            // Either the connect timeout (service not listening; on Windows a refused localhost
            // connection surfaces this way) or the whole-request timeout (service hung).
            _circuit.RecordFailure(
                $"no response (connect timeout {_options.ConnectTimeoutSeconds}s / request timeout {_options.TimeoutSeconds}s)");
            return null;
        }
        catch (OperationCanceledException)
        {
            // Caller gave up (shutdown): says nothing about the service.
            _circuit.RecordNeutral();
            throw;
        }
        catch (HttpRequestException ex)
        {
            _circuit.RecordFailure(ex.HttpRequestError.ToString());
            _logger.LogDebug(ex, "Pronunciation service unavailable at {BaseUrl}.", _options.BaseUrl);
            return null;
        }
        catch (Exception ex) when (ex is JsonException or NotSupportedException)
        {
            // The service answered (already recorded) but with a body we cannot read.
            _logger.LogWarning(ex, "Pronunciation service returned an unreadable response.");
            return null;
        }
    }

    private sealed class AssessWireResponse
    {
        public string? TargetText { get; set; }
        public double OverallScore { get; set; }
        public double FluencyScore { get; set; }
        public double CompletenessScore { get; set; }
        public double SpeechRateSps { get; set; }
        public double DurationSeconds { get; set; }
        public List<WordWire>? Words { get; set; }
        public QualityWire? Quality { get; set; }
    }

    private sealed class QualityWire
    {
        public string? Reliability { get; set; }
        public string? Verdict { get; set; }
    }

    private sealed class WordWire
    {
        public string? Word { get; set; }
        public double Score { get; set; }
        public string? Status { get; set; }
        public List<PhoneWire>? Phones { get; set; }
    }

    private sealed class PhoneWire
    {
        public string? Phone { get; set; }
        public double AccuracyScore { get; set; }
        public string? Status { get; set; }
    }
}
