using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

public sealed class GeminiCatalogQuestionGenerator(HttpClient client, IOptions<GeminiOptions> options) : ICatalogQuestionGenerator
{
    private const string Version = CatalogGeneratorContent.Version;
    internal static readonly JsonSerializerOptions Json = CatalogGeneratorContent.Json;

    // The limit counts thinking tokens too. A measured run spent 10.5k thinking + 5.4k answer tokens against the old
    // 16000 cap and came back incomplete, so the cap leaves room for a long reasoning phase.
    private const int MaxOutputTokens = 32000;

    // gemini-2.5-flash accepts 0 (thinking off) up to 24576; other models may not allow a budget, so none is sent.
    internal static int? ThinkingBudget(GeminiOptions config, string mode)
    {
        var budget = mode == "ExtractQuestions" ? config.ExtractThinkingBudget : config.GenerateThinkingBudget;
        if (budget < 0 || !config.Model.StartsWith("gemini-2.5-flash", StringComparison.OrdinalIgnoreCase)) return null;
        return Math.Min(budget, 24576);
    }

    private static object GenerationConfig(string mode, int? thinkingBudget)
    {
        var temperature = mode == "ExtractQuestions" ? 0.0 : 0.2;
        return thinkingBudget is int budget
            ? new { temperature, responseMimeType = "application/json", maxOutputTokens = MaxOutputTokens, thinkingConfig = new { thinkingBudget = budget } }
            : new { temperature, responseMimeType = "application/json", maxOutputTokens = MaxOutputTokens };
    }

    public async Task<CatalogGenerationResult> GenerateAsync(CatalogGenerationRequest r, CancellationToken ct)
    {
        var config = options.Value;
        CatalogGenerationResult Failed(string code) => new(config.Model, Version, [], true, code);
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return Failed("CATALOG_AI_NOT_CONFIGURED");
        var prompt = CatalogGeneratorContent.BuildPrompt(r);
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(config.Model)}:generateContent");
            request.Headers.Add("x-goog-api-key", config.ApiKey);
            request.Content = JsonContent.Create(new
            {
                contents = new[] { new { role = "user", parts = new[] { new { text = prompt } } } },
                generationConfig = GenerationConfig(r.Mode, ThinkingBudget(config, r.Mode))
            });
            using var response = await client.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode) return Failed(await GeminiProviderErrors.CodeAsync(response, ct));
            using var raw = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            var candidate = raw.RootElement.GetProperty("candidates")[0];
            if (candidate.TryGetProperty("finishReason", out var reason) && reason.GetString() != "STOP") return Failed("CATALOG_AI_INCOMPLETE_OUTPUT");
            var text = string.Concat(candidate.GetProperty("content").GetProperty("parts").EnumerateArray()
                .Where(p => p.TryGetProperty("text", out _)).Select(p => p.GetProperty("text").GetString()));
            var parsed = CatalogGeneratorContent.ParseProposals(text);
            if (parsed is null) return Failed("CATALOG_AI_INVALID_OUTPUT");
            return new(config.Model, Version, parsed.Proposals, parsed.Partial);
        }
        // A dedicated code: the generic timeout message describes the quality check and wrongly promises a saved draft.
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return Failed("CATALOG_AI_GENERATION_TIMEOUT"); }
        catch (HttpRequestException) { return Failed("CATALOG_AI_UNAVAILABLE"); }
        catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException or IndexOutOfRangeException)
        { return Failed("CATALOG_AI_INVALID_OUTPUT"); }
    }
}
