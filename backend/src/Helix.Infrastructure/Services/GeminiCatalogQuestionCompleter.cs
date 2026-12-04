using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

public sealed class GeminiCatalogQuestionCompleter(HttpClient client, IOptions<GeminiOptions> options,
    IAiUsageTracker? usageTracker = null) : ICatalogQuestionCompleter
{
    private readonly IAiUsageTracker _usage = usageTracker ?? NullAiUsageTracker.Instance;
    public const string Version = CatalogCompleterContent.Version;
    private const int MaxOutputTokens = 32000;

    internal static int? ThinkingBudget(GeminiOptions config)
    {
        var budget = config.CompleteThinkingBudget;
        if (budget < 0 || !config.Model.StartsWith("gemini-2.5-flash", StringComparison.OrdinalIgnoreCase)) return null;
        return Math.Min(budget, 24576);
    }

    private static object GenerationConfig(int? thinkingBudget) =>
        thinkingBudget is int budget
            ? new { temperature = 0.1, responseMimeType = "application/json", maxOutputTokens = MaxOutputTokens, thinkingConfig = new { thinkingBudget = budget } }
            : new { temperature = 0.1, responseMimeType = "application/json", maxOutputTokens = MaxOutputTokens };

    public static string BuildPrompt(CatalogCompletionRequest request) => CatalogCompleterContent.BuildPrompt(request);

    internal static CatalogCompletionItemResult[]? ParseItems(string jsonText) => CatalogCompleterContent.ParseItems(jsonText);

    // One overloaded response must not leave part of a document uncompleted: a transient failure (HTTP 5xx, a per-minute
    // rate limit or a dropped connection) is repeated after a short, growing wait. The wait and the repeated calls stay
    // inside the caller's cancellation token, so they never extend the request's overall time budget.
    private async Task<(HttpResponseMessage? Response, string? ErrorCode)> SendWithRetriesAsync(
        string prompt, GeminiOptions config, string model, CancellationToken ct)
    {
        var retries = Math.Clamp(config.TransientRetryCount, 0, 3);
        for (var attempt = 0; ; attempt++)
        {
            string code;
            try
            {
                using var httpRequest = new HttpRequestMessage(HttpMethod.Post,
                    $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent");
                httpRequest.Headers.Add("x-goog-api-key", config.ApiKey);
                httpRequest.Content = JsonContent.Create(new
                {
                    contents = new[] { new { role = "user", parts = new[] { new { text = prompt } } } },
                    generationConfig = GenerationConfig(model.StartsWith("gemini-2.5-flash", StringComparison.OrdinalIgnoreCase) ? ThinkingBudget(config) : null)
                });

                var response = await client.SendAsync(httpRequest, ct);
                if (response.IsSuccessStatusCode) return (response, null);
                using (response) code = await GeminiProviderErrors.CodeAsync(response, ct);
            }
            catch (HttpRequestException) { code = "CATALOG_AI_UNAVAILABLE"; }

            if (attempt >= retries || !GeminiProviderErrors.IsTransient(code)) return (null, code);
            await Task.Delay(TimeSpan.FromMilliseconds(Math.Max(0, config.TransientRetryDelayMilliseconds) * (attempt + 1)), ct);
        }
    }

    /// <summary>
    /// An unreadable or cut-off answer is asked for once more on the same model; a model that is out of quota, unknown or
    /// still overloaded hands the batch to the next fallback model, so one bad answer does not fail the whole completion.
    /// </summary>
    public Task<CatalogCompletionResult> CompleteAsync(CatalogCompletionRequest request, CancellationToken ct) =>
        _usage.TrackAsync(AiFeature.CatalogCompletion, ct, () => CompleteCoreAsync(request, ct),
            result => result.ErrorCode is not null, result => result.ErrorCode);

    private async Task<CatalogCompletionResult> CompleteCoreAsync(CatalogCompletionRequest request, CancellationToken ct)
    {
        var config = options.Value;
        if (request.Items.Count == 0) return new(config.Model, Version, []);
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return new(config.Model, Version, [], "CATALOG_AI_NOT_CONFIGURED");
        var prompt = BuildPrompt(request);
        CatalogCompletionResult? last = null;
        foreach (var model in GeminiCatalogQuestionGenerator.GenerationModels(config))
        {
            for (var attempt = 0; attempt < 2; attempt++)
            {
                var result = await CompleteOnceAsync(prompt, config, model, ct);
                if (result.ErrorCode is null) return result;
                last = result;
                if (result.ErrorCode is "CATALOG_AI_INVALID_OUTPUT" or "CATALOG_AI_INCOMPLETE_OUTPUT" && attempt == 0) continue;
                if (result.ErrorCode is not ("CATALOG_AI_INVALID_OUTPUT" or "CATALOG_AI_INCOMPLETE_OUTPUT" or "CATALOG_AI_QUOTA_EXHAUSTED"
                    or "CATALOG_AI_RATE_LIMITED" or "CATALOG_AI_UNAVAILABLE" or "CATALOG_AI_MODEL_UNAVAILABLE")) return result;
                break;
            }
        }
        return last!;
    }

    private async Task<CatalogCompletionResult> CompleteOnceAsync(string prompt, GeminiOptions config, string model, CancellationToken ct)
    {
        CatalogCompletionResult Failed(string code) => new(model, Version, [], code);
        try
        {
            var (sent, errorCode) = await SendWithRetriesAsync(prompt, config, model, ct);
            if (sent is null) return Failed(errorCode!);
            using var response = sent;

            using var raw = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            if (!raw.RootElement.TryGetProperty("candidates", out var candidates) ||
                candidates.ValueKind != JsonValueKind.Array ||
                candidates.GetArrayLength() == 0)
            {
                return Failed("CATALOG_AI_INVALID_OUTPUT");
            }

            var candidate = candidates[0];
            if (candidate.TryGetProperty("finishReason", out var reason) && reason.GetString() != "STOP")
                return Failed("CATALOG_AI_INCOMPLETE_OUTPUT");

            var text = string.Concat(candidate.GetProperty("content").GetProperty("parts").EnumerateArray()
                .Where(p => p.TryGetProperty("text", out _)).Select(p => p.GetProperty("text").GetString()));
            var items = ParseItems(text);
            if (items is null) return Failed("CATALOG_AI_INVALID_OUTPUT");

            return new CatalogCompletionResult(model, Version, items);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return Failed("CATALOG_AI_GENERATION_TIMEOUT"); }
        catch (HttpRequestException) { return Failed("CATALOG_AI_UNAVAILABLE"); }
        catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException or IndexOutOfRangeException)
        {
            return Failed("CATALOG_AI_INVALID_OUTPUT");
        }
    }
}

