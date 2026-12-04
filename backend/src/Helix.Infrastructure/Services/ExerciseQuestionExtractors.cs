using System.Net.Http.Json;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

public sealed class GeminiExerciseQuestionExtractor(HttpClient client, IOptions<GeminiOptions> options,
    IAiUsageTracker? usageTracker = null) : IExerciseQuestionExtractor
{
    private readonly IAiUsageTracker _usage = usageTracker ?? NullAiUsageTracker.Instance;
    private const int MaxOutputTokens = 32000;

    public bool IsConfigured => !string.IsNullOrWhiteSpace(options.Value.ApiKey);

    /// <summary>
    /// Reads the batch in parts at the same time (see <see cref="ExerciseExtractionParts"/>) and joins the questions in
    /// reading order. One failing part fails the batch, so the mentor never gets a silently incomplete draft.
    /// </summary>
    public Task<ExerciseExtractionResult> ExtractAsync(ExerciseExtractionRequest r, CancellationToken ct) =>
        _usage.TrackAsync(AiFeature.ExerciseExtraction, ct, () => ExtractCoreAsync(r, ct),
            result => result.ErrorCode is not null, result => result.ErrorCode);

    private async Task<ExerciseExtractionResult> ExtractCoreAsync(ExerciseExtractionRequest r, CancellationToken ct)
    {
        var inventory = NumberedExerciseSource.Inventory(r);
        var exact = NumberedExerciseSource.Standalone(r) ? NumberedExerciseSource.ReadKeyedChoices(inventory) : null;
        if (exact is not null && exact.Count <= r.MaxQuestions)
            return new("document-verified", exact, false, ExpectedQuestionCount: exact.Count);
        var result = await ExtractWithAiAsync(r, ct);
        if (result.ErrorCode is not null) return result;
        var missing = NumberedExerciseSource.Missing(inventory, result.Questions);
        if (missing.Count > 0)
        {
            // Re-read only the missing items, retaining the full source for shared reading passages.
            var repairRequest = r with { AlreadyExtracted = r.AlreadyExtracted.Concat(result.Questions.Select(q =>
                    (q.Prompt ?? "")[..Math.Min(q.Prompt?.Length ?? 0, 90)])).TakeLast(200).ToArray(),
                MaxQuestions = Math.Max(1, r.MaxQuestions - result.Questions.Count) };
            var repair = await ExtractPartAsync(repairRequest, ct);
            if (repair.ErrorCode is not null) return repair;
            var recovered = repair.Questions.Where(q => missing.Any(item => NumberedExerciseSource.Normalize(item.Prompt)
                == NumberedExerciseSource.Normalize(q.Prompt ?? ""))).ToArray();
            var all = result.Questions.Concat(recovered).ToArray();
            result = result with { Questions = all, Partial = repair.Partial };
        }
        if (inventory.Count > 0 && (NumberedExerciseSource.Missing(inventory, result.Questions).Count > 0 || result.Questions.Count != inventory.Count)
            || result.Partial)
            return new(result.Model, [], true, "EXERCISE_AI_INVALID_OUTPUT", inventory.Count > 0 ? inventory.Count : null);
        if (inventory.Count > 0)
            result = result with { Questions = result.Questions.OrderBy(q => inventory.ToList().FindIndex(item =>
                NumberedExerciseSource.Normalize(item.Prompt) == NumberedExerciseSource.Normalize(q.Prompt ?? ""))).ToArray(),
                ExpectedQuestionCount = inventory.Count };
        return result;
    }

    private async Task<ExerciseExtractionResult> ExtractWithAiAsync(ExerciseExtractionRequest r, CancellationToken ct)
    {
        var parts = ExerciseExtractionParts.Split(r);
        if (parts.Count == 1) return await ExtractPartAsync(r, ct);
        var results = await Task.WhenAll(parts.Select(part => ExtractPartAsync(part.Request, ct)));
        var failed = results.FirstOrDefault(result => result.ErrorCode is not null);
        if (failed is not null) return failed;
        // A question whose prompt is not in its part's own text was invented (for example from answer-key lines).
        var questions = results
            .SelectMany((result, index) => result.Questions.Where(q => ExerciseExtractionGuard.ComesFrom(q, parts[index].Body)))
            .Take(Math.Max(1, r.MaxQuestions)).ToArray();
        return new(results[0].Model, questions, results.Any(result => result.Partial));
    }

    // A part is asked again after a short pause when the provider is overloaded (5xx) or the per-minute limit was hit,
    // within the batch's own time budget. A daily quota, denied access or an unreadable answer is not repeated.
    // After the retries, a model that is out of quota or overloaded hands the part to the next fallback model.
    private async Task<ExerciseExtractionResult> ExtractPartAsync(ExerciseExtractionRequest r, CancellationToken ct)
    {
        var config = options.Value;
        var retries = Math.Clamp(config.TransientRetryCount, 0, 3);
        ExerciseExtractionResult? last = null;
        foreach (var model in Models(config))
        {
            for (var attempt = 0; ; attempt++)
            {
                var (result, providerCode) = await SendOnceAsync(r, config, model, ct);
                if (providerCode is null) return result;
                last = result;
                // An unreadable answer is asked for once more on the same model.
                if (providerCode == "CATALOG_AI_INVALID_OUTPUT" && attempt == 0) continue;
                if (providerCode is not ("CATALOG_AI_QUOTA_EXHAUSTED" or "CATALOG_AI_RATE_LIMITED" or "CATALOG_AI_UNAVAILABLE"))
                    return result;
                if (attempt >= retries || providerCode == "CATALOG_AI_QUOTA_EXHAUSTED") break;
                var wait = Math.Max(0, config.TransientRetryDelayMilliseconds) * (attempt + 1) + Random.Shared.Next(0, 400);
                await Task.Delay(wait, ct);
            }
        }
        return last!;
    }

    internal static IReadOnlyList<string> Models(GeminiOptions config) =>
        new[] { string.IsNullOrWhiteSpace(config.ExtractModel) ? config.Model : config.ExtractModel.Trim() }
            .Concat((config.FallbackModels ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();

    private async Task<(ExerciseExtractionResult Result, string? ProviderCode)> SendOnceAsync(
        ExerciseExtractionRequest r, GeminiOptions config, string model, CancellationToken ct)
    {
        (ExerciseExtractionResult, string?) Failed(string code) => (new(model, [], true, ExerciseExtractionContent.Code(code)), code);
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return Failed("CATALOG_AI_NOT_CONFIGURED");
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent");
            request.Headers.Add("x-goog-api-key", config.ApiKey);
            // The thinking budget is a gemini-2.5-flash setting; other models choose their own.
            int? thinking = config.ExtractThinkingBudget >= 0 && model.StartsWith("gemini-2.5-flash", StringComparison.OrdinalIgnoreCase)
                ? Math.Min(config.ExtractThinkingBudget, 24576) : null;
            object generation = thinking is int budget
                ? new { temperature = 0.0, responseMimeType = "application/json", maxOutputTokens = MaxOutputTokens, thinkingConfig = new { thinkingBudget = budget } }
                : new { temperature = 0.0, responseMimeType = "application/json", maxOutputTokens = MaxOutputTokens };
            request.Content = JsonContent.Create(new
            {
                contents = new[] { new { role = "user", parts = new[] { new { text = ExerciseExtractionContent.BuildPrompt(r) } } } },
                generationConfig = generation
            });
            using var response = await client.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode) return Failed(await GeminiProviderErrors.CodeAsync(response, ct));
            using var raw = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            var candidate = raw.RootElement.GetProperty("candidates")[0];
            if (candidate.TryGetProperty("finishReason", out var reason) && reason.GetString() != "STOP") return Failed("CATALOG_AI_INCOMPLETE_OUTPUT");
            var text = string.Concat(candidate.GetProperty("content").GetProperty("parts").EnumerateArray()
                .Where(p => p.TryGetProperty("text", out _)).Select(p => p.GetProperty("text").GetString()));
            var parsed = ExerciseExtractionContent.Parse(text);
            return parsed is null ? Failed("CATALOG_AI_INVALID_OUTPUT") : (new(model, parsed.Value.Questions, parsed.Value.Partial), null);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return Failed("CATALOG_AI_GENERATION_TIMEOUT"); }
        catch (HttpRequestException) { return Failed("CATALOG_AI_UNAVAILABLE"); }
        catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException or IndexOutOfRangeException)
        { return Failed("CATALOG_AI_INVALID_OUTPUT"); }
    }
}
