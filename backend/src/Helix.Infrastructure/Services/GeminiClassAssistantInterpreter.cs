using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Prompts;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// One Gemini call per chat turn (plus fallback models after a failure), all sharing one time budget.
/// JSON response schema, temperature 0, no function calling. Failures are returned as codes, never thrown.
/// </summary>
public sealed class GeminiClassAssistantInterpreter(
    HttpClient client, IOptions<GeminiOptions> gemini, IOptions<AssistantOptions> assistant,
    ILogger<GeminiClassAssistantInterpreter>? logger = null,
    IAiUsageTracker? usageTracker = null) : IClassAssistantInterpreter
{
    private readonly IAiUsageTracker _usage = usageTracker ?? NullAiUsageTracker.Instance;

    public bool IsConfigured => !string.IsNullOrWhiteSpace(gemini.Value.ApiKey) && Models(gemini.Value, assistant.Value).Count > 0;

    public static TimeSpan Budget(AssistantOptions options) => TimeSpan.FromSeconds(Math.Clamp(options.TimeoutSeconds, 5, 60));

    public Task<AssistantInterpretationResult> InterpretAsync(AssistantInterpretationRequest request, CancellationToken ct) =>
        _usage.TrackAsync(AiFeature.AcademicAssistant, ct, () => InterpretCoreAsync(request, ct),
            result => result.Interpretation is null, result => result.ErrorCode);

    private async Task<AssistantInterpretationResult> InterpretCoreAsync(AssistantInterpretationRequest request, CancellationToken ct)
    {
        var config = gemini.Value;
        var settings = assistant.Value;
        var models = Models(config, settings);
        if (string.IsNullOrWhiteSpace(config.ApiKey) || models.Count == 0) return new(null, models.FirstOrDefault() ?? string.Empty, null, null, 0, AssistantErrorCodes.NotConfigured);

        var prompt = ClassAssistantPrompt.Build(request);
        var allowedCourseIds = request.Courses.Select(c => c.Id).ToList();
        var allowedProgramIds = (request.Programs ?? []).Select(p => p.Id).ToList();
        var clock = Stopwatch.StartNew();
        using var budget = CancellationTokenSource.CreateLinkedTokenSource(ct);
        budget.CancelAfter(Budget(settings));
        var last = new AssistantInterpretationResult(null, models[0], null, null, 0, AssistantErrorCodes.Failed);

        for (var index = 0; index < models.Count; index++)
        {
            var model = models[index];
            // One budget for every attempt: the first model may use all of it, and a fallback only gets what is left.
            if (budget.IsCancellationRequested) break;
            try
            {
                var (result, tryNext) = await SendOnceAsync(request, prompt, allowedCourseIds, allowedProgramIds, config, settings, model, budget.Token);
                last = result with { LatencyMs = (int)clock.ElapsedMilliseconds };
                if (!tryNext) return last;
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                logger?.LogWarning("Class assistant call to model {Model} timed out.", model);
                last = new(null, model, null, null, (int)clock.ElapsedMilliseconds, AssistantErrorCodes.Timeout);
            }
            catch (HttpRequestException exception)
            {
                logger?.LogWarning("Class assistant call to model {Model} failed: {ExceptionType}.", model, exception.GetType().Name);
                last = new(null, model, null, null, (int)clock.ElapsedMilliseconds, AssistantErrorCodes.Failed);
            }
        }
        return last with { LatencyMs = (int)clock.ElapsedMilliseconds };
    }

    private async Task<(AssistantInterpretationResult Result, bool TryNext)> SendOnceAsync(
        AssistantInterpretationRequest request, string prompt, IReadOnlyCollection<long> allowedCourseIds,
        IReadOnlyCollection<long> allowedProgramIds, GeminiOptions config, AssistantOptions settings, string model, CancellationToken ct)
    {
        AssistantInterpretationResult Failed(string code, int? input = null, int? output = null) => new(null, model, input, output, 0, code);
        AssistantInterpretationResult InvalidResult(int? input, int? output)
        {
            logger?.LogWarning("Class assistant call to model {Model} returned an unreadable result.", model);
            return Failed(AssistantErrorCodes.InvalidResult, input, output);
        }
        using var message = new HttpRequestMessage(HttpMethod.Post,
            $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent");
        message.Headers.Add("x-goog-api-key", config.ApiKey);
        // The thinking budget is a gemini-2.5-flash setting; other models choose their own.
        int? thinking = settings.ThinkingBudget >= 0 && model.StartsWith("gemini-2.5-flash", StringComparison.OrdinalIgnoreCase)
            ? Math.Min(settings.ThinkingBudget, 24576) : null;
        object generation = thinking is int budget
            ? new { temperature = 0.0, responseMimeType = "application/json", responseSchema = ClassAssistantPrompt.ResponseSchema, thinkingConfig = new { thinkingBudget = budget } }
            : new { temperature = 0.0, responseMimeType = "application/json", responseSchema = ClassAssistantPrompt.ResponseSchema };
        message.Content = JsonContent.Create(new
        {
            contents = new[] { new { role = "user", parts = new[] { new { text = prompt } } } },
            generationConfig = generation
        });

        using var response = await client.SendAsync(message, ct);
        if (!response.IsSuccessStatusCode)
        {
            var status = response.StatusCode;
            logger?.LogWarning("Class assistant call to model {Model} was rejected: HTTP {StatusCode}, provider status {ProviderStatus}.",
                model, (int)status, await ReadProviderStatusAsync(response, ct));
            // Overload, quota or an unknown model: the next model may still answer. Anything else would fail again.
            var transient = status is HttpStatusCode.TooManyRequests or HttpStatusCode.NotFound || (int)status >= 500;
            return (Failed(AssistantErrorCodes.Failed), transient);
        }

        try
        {
            using var raw = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            int? input = null, output = null;
            if (raw.RootElement.TryGetProperty("usageMetadata", out var usage))
            {
                if (usage.TryGetProperty("promptTokenCount", out var p) && p.TryGetInt32(out var pt)) input = pt;
                if (usage.TryGetProperty("candidatesTokenCount", out var c) && c.TryGetInt32(out var ct2)) output = ct2;
            }
            var candidate = raw.RootElement.GetProperty("candidates")[0];
            if (candidate.TryGetProperty("finishReason", out var reason) && reason.GetString() != "STOP")
                return (InvalidResult(input, output), false);
            var text = string.Concat(candidate.GetProperty("content").GetProperty("parts").EnumerateArray()
                .Where(part => part.TryGetProperty("text", out _)).Select(part => part.GetProperty("text").GetString()));
            var interpretation = ClassAssistantPrompt.Parse(text, allowedCourseIds, allowedProgramIds);
            return interpretation is null
                ? (InvalidResult(input, output), false)
                : (new AssistantInterpretationResult(interpretation, model, input, output, 0, null), false);
        }
        catch (Exception exception) when (exception is JsonException or KeyNotFoundException or InvalidOperationException or IndexOutOfRangeException)
        {
            return (InvalidResult(null, null), false);
        }

    }

    /// <summary>The provider's own status word (for example RESOURCE_EXHAUSTED), never the message or any content.</summary>
    private static async Task<string> ReadProviderStatusAsync(HttpResponseMessage response, CancellationToken ct)
    {
        try
        {
            using var raw = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            return raw.RootElement.GetProperty("error").GetProperty("status").GetString() ?? "unknown";
        }
        catch (Exception exception) when (exception is JsonException or KeyNotFoundException or InvalidOperationException)
        {
            return "unknown";
        }
    }

    /// <summary>The assistant's own model, then its fallbacks. Never <see cref="GeminiOptions.FastModel"/>.</summary>
    internal static IReadOnlyList<string> Models(GeminiOptions config, AssistantOptions settings)
    {
        var primary = string.IsNullOrWhiteSpace(settings.Model) ? config.Model : settings.Model.Trim();
        var fallbacks = string.IsNullOrWhiteSpace(settings.FallbackModels) ? config.FallbackModels : settings.FallbackModels;
        return new[] { primary }
            .Concat((fallbacks ?? string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            // Model IDs become part of the URL and HTTP logs. Reject credentials before constructing a request.
            .Where(model => !string.IsNullOrWhiteSpace(model) && model != config.ApiKey &&
                !model.StartsWith("AIza", StringComparison.OrdinalIgnoreCase) &&
                model.All(c => char.IsAsciiLetterLower(c) || char.IsAsciiDigit(c) || c is '-' or '_' or '.'))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();
    }
}
