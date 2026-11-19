using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

public sealed class GeminiCatalogQuestionCompleter(HttpClient client, IOptions<GeminiOptions> options) : ICatalogQuestionCompleter
{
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
        string prompt, GeminiOptions config, CancellationToken ct)
    {
        var retries = Math.Clamp(config.TransientRetryCount, 0, 3);
        for (var attempt = 0; ; attempt++)
        {
            string code;
            try
            {
                using var httpRequest = new HttpRequestMessage(HttpMethod.Post,
                    $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(config.Model)}:generateContent");
                httpRequest.Headers.Add("x-goog-api-key", config.ApiKey);
                httpRequest.Content = JsonContent.Create(new
                {
                    contents = new[] { new { role = "user", parts = new[] { new { text = prompt } } } },
                    generationConfig = GenerationConfig(ThinkingBudget(config))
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

    public async Task<CatalogCompletionResult> CompleteAsync(CatalogCompletionRequest request, CancellationToken ct)
    {
        var config = options.Value;
        CatalogCompletionResult Failed(string code) => new(config.Model, Version, [], code);
        if (request.Items.Count == 0) return new(config.Model, Version, []);
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return Failed("CATALOG_AI_NOT_CONFIGURED");

        var prompt = BuildPrompt(request);
        try
        {
            var (sent, errorCode) = await SendWithRetriesAsync(prompt, config, ct);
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

            return new CatalogCompletionResult(config.Model, Version, items);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return Failed("CATALOG_AI_GENERATION_TIMEOUT"); }
        catch (HttpRequestException) { return Failed("CATALOG_AI_UNAVAILABLE"); }
        catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException or IndexOutOfRangeException)
        {
            return Failed("CATALOG_AI_INVALID_OUTPUT");
        }
    }
}

