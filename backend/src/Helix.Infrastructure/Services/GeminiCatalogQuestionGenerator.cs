using Helix.Application.Features.QuestionCatalog;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

public sealed class GeminiCatalogQuestionGenerator(HttpClient client, IOptions<GeminiOptions> options,
    IAiUsageTracker? usageTracker = null) : ICatalogQuestionGenerator
{
    private readonly IAiUsageTracker _usage = usageTracker ?? NullAiUsageTracker.Instance;
    private const string Version = CatalogGeneratorContent.Version;
    internal static readonly JsonSerializerOptions Json = CatalogGeneratorContent.Json;

    // The limit counts thinking tokens too. A measured run spent 10.5k thinking + 5.4k answer tokens against the old
    // 16000 cap and came back incomplete, so the cap leaves room for a long reasoning phase.
    private const int MaxOutputTokens = 32000;

    // gemini-2.5-flash accepts 0 (thinking off) up to 24576; other models may not allow a budget, so none is sent.
    internal static int? ThinkingBudget(GeminiOptions config, string mode, string? model = null)
    {
        var budget = mode == "ExtractQuestions" ? config.ExtractThinkingBudget : config.GenerateThinkingBudget;
        if (budget < 0 || !(model ?? config.Model).StartsWith("gemini-2.5-flash", StringComparison.OrdinalIgnoreCase)) return null;
        return Math.Min(budget, 24576);
    }

    private static object GenerationConfig(string mode, int? thinkingBudget)
    {
        var temperature = mode == "ExtractQuestions" ? 0.0 : 0.2;
        return thinkingBudget is int budget
            ? new { temperature, responseMimeType = "application/json", maxOutputTokens = MaxOutputTokens, thinkingConfig = new { thinkingBudget = budget } }
            : new { temperature, responseMimeType = "application/json", maxOutputTokens = MaxOutputTokens };
    }

    /// <summary>
    /// Extraction reads the document in parts at the same time (split at section headings, each part carrying the answer-key
    /// lines for its own items) on the fast extraction model, so a long test is neither slow nor cut short by a model that
    /// stops after a few questions. Generation sends one request. Both move to the fallback models when a model is out of
    /// quota or overloaded. One part that still fails fails the run, so the Coordinator never gets a silently partial list.
    /// </summary>
    public Task<CatalogGenerationResult> GenerateAsync(CatalogGenerationRequest r, CancellationToken ct) =>
        _usage.TrackAsync(AiFeature.CatalogGeneration, ct, () => GenerateCoreAsync(r, ct),
            result => result.ErrorCode is not null, result => result.ErrorCode);

    private async Task<CatalogGenerationResult> GenerateCoreAsync(CatalogGenerationRequest r, CancellationToken ct)
    {
        var config = options.Value;
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return new(config.Model, Version, [], true, "CATALOG_AI_NOT_CONFIGURED");
        if (r.Mode != "ExtractQuestions") return await SendWithFallbackAsync(r, GenerationModels(config), ct);
        var models = GeminiExerciseQuestionExtractor.Models(config);
        var parts = Split(r);
        var results = parts.Count == 1
            ? [await SendWithFallbackAsync(r, models, ct)]
            : await Task.WhenAll(parts.Select(part => SendWithFallbackAsync(part, models, ct)));
        var failed = results.FirstOrDefault(result => result.ErrorCode is not null);
        if (failed is not null) return failed;
        // Proposal ids only have to be unique within one answer, so each part's ids get the part number.
        var proposals = WithoutRepeats(results.SelectMany((result, index) => result.Proposals.Select(p => p with { Id = $"part{index + 1}-{p.Id}" })).ToArray());
        var partial = results.Any(result => Truncated(result, r.Count));
        // A numbered choice question of the source that no proposal holds is asked for once more, on its own.
        var missing = MissingBlocks(r, proposals);
        if (missing is not null && proposals.Count + missing.Value.Count <= r.Count)
        {
            var retry = await SendWithFallbackAsync(missing.Value.Request, models, ct);
            if (retry.ErrorCode is null)
                proposals = WithoutRepeats(proposals.Concat(retry.Proposals.Select(p => p with { Id = $"missing-{p.Id}" })).ToArray());
        }
        return new(results[0].Model, Version, proposals, partial);
    }

    /// <summary>
    /// The numbered choice questions of the source that none of the proposals holds, as a request that carries only those
    /// questions (and their answer-key lines). Null when nothing is missing.
    /// </summary>
    internal static (CatalogGenerationRequest Request, int Count)? MissingBlocks(CatalogGenerationRequest r, IReadOnlyList<CatalogGeneratedProposal> proposals)
    {
        var lines = r.Sources.SelectMany(source => source.Text.Replace("\r\n", "\n").Split('\n').Select(text => (source, text))).ToArray();
        var texts = lines.Select(l => l.text).ToArray();
        var have = proposals.SelectMany(p => p.Question is not null ? [p.Question] : p.Set?.Questions ?? [])
            .Select(q => CatalogEvidenceText.PromptKey(q.Prompt)).Where(k => k.Length > 0).ToArray();
        var missing = CatalogSourceRepair.ChoiceBlocks(texts).Where(block =>
        {
            var key = CatalogEvidenceText.PromptKey(block.Stem);
            if (key.Length < 8) return false;
            var probe = key[..Math.Min(30, key.Length)];
            return !have.Any(k => k.Contains(probe, StringComparison.Ordinal) || probe.Contains(k[..Math.Min(30, k.Length)], StringComparison.Ordinal));
        }).ToArray();
        if (missing.Length == 0) return null;
        var sources = new List<CatalogGenerationSource>();
        foreach (var block in missing)
        {
            var blockLines = Enumerable.Range(block.Start, block.End - block.Start).Select(i => texts[i]).ToList();
            if (CatalogSourceRepair.KeyLineFor(texts, block) is { } keyLine) blockLines.AddRange(["ANSWER KEY", keyLine]);
            sources.Add(lines[block.Start].source with { Text = string.Join("\n", blockLines) });
        }
        return (r with { Sources = sources, Count = Math.Min(r.Count, missing.Length) }, missing.Length);
    }

    // A model may call an extraction "partial" because it skipped items that cannot be choice questions (writing, ordering).
    // Only an answer that reached the requested count can really have more to give; otherwise asking again only returns
    // the same questions in other words, as duplicates.
    private static bool Truncated(CatalogGenerationResult result, int count) =>
        result.Partial && result.Proposals.Sum(p => p.Question is not null ? 1 : p.Set?.Questions.Length ?? 0) >= count;

    /// <summary>
    /// The same source question returned twice (with or without its number, as a single question and inside a set, or once
    /// with its options written as the letters A-D and once with their words) is kept once, in its first position. When
    /// two copies hold exactly the same questions, the copy with the most option text is kept.
    /// </summary>
    internal static IReadOnlyList<CatalogGeneratedProposal> WithoutRepeats(IReadOnlyList<CatalogGeneratedProposal> proposals)
    {
        static IEnumerable<CatalogQuestionInput> Questions(CatalogGeneratedProposal p) =>
            p.Question is not null ? [p.Question] : p.Set?.Questions ?? [];
        static string QuestionKey(CatalogQuestionInput q) => CatalogEvidenceText.PromptKey(q.Prompt);
        static int Richness(CatalogGeneratedProposal p) => Questions(p).Sum(q => q.Options.Sum(o => (o.Content ?? "").Trim().Length));
        var kept = new List<CatalogGeneratedProposal>();
        var exact = new Dictionary<string, int>(StringComparer.Ordinal);
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var proposal in proposals)
        {
            var keys = Questions(proposal).Select(QuestionKey).ToArray();
            if (keys.Length == 0 || keys.Any(k => k.Length == 0)) { kept.Add(proposal); continue; }
            var key = string.Join("|", keys);
            if (exact.TryGetValue(key, out var at))
            {
                if (Richness(proposal) > Richness(kept[at])) kept[at] = proposal;
                continue;
            }
            if (keys.All(seen.Contains)) continue;
            exact[key] = kept.Count;
            kept.Add(proposal);
            seen.UnionWith(keys);
        }
        return kept;
    }

    internal static IReadOnlyList<string> GenerationModels(GeminiOptions config) =>
        new[] { config.Model }.Concat((config.FallbackModels ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            .Distinct(StringComparer.OrdinalIgnoreCase).ToArray();

    /// <summary>The section splitter of exercise import, applied to catalog segments: each part keeps its segment ids.</summary>
    internal static IReadOnlyList<CatalogGenerationRequest> Split(CatalogGenerationRequest r)
    {
        var request = new ExerciseExtractionRequest(r.Sources.Select((source, index) => new ExerciseExtractionSource(index, source.Text)).ToArray(), [], r.Count);
        var parts = ExerciseExtractionParts.Split(request);
        if (parts.Count <= 1) return [r];
        return parts.Select(part => r with
        {
            Sources = part.Request.Sources.Select(s => r.Sources[s.Page] with { Text = s.Text }).ToArray()
        }).ToArray();
    }

    // Asked again after a short pause when the provider is overloaded or the per-minute limit was hit; an unreadable answer
    // is asked for once more on the same model; a model out of quota or still overloaded hands over to the next one.
    private async Task<CatalogGenerationResult> SendWithFallbackAsync(CatalogGenerationRequest r, IReadOnlyList<string> models, CancellationToken ct)
    {
        var config = options.Value;
        var retries = Math.Clamp(config.TransientRetryCount, 0, 3);
        CatalogGenerationResult? last = null;
        foreach (var model in models)
        {
            for (var attempt = 0; ; attempt++)
            {
                var result = await SendOnceAsync(r, config, model, ct);
                if (result.ErrorCode is null) return result;
                last = result;
                if (result.ErrorCode is "CATALOG_AI_INVALID_OUTPUT" or "CATALOG_AI_INCOMPLETE_OUTPUT" && attempt == 0) continue;
                if (result.ErrorCode is not ("CATALOG_AI_QUOTA_EXHAUSTED" or "CATALOG_AI_RATE_LIMITED" or "CATALOG_AI_UNAVAILABLE"
                    or "CATALOG_AI_MODEL_UNAVAILABLE" or "CATALOG_AI_INVALID_OUTPUT" or "CATALOG_AI_INCOMPLETE_OUTPUT"))
                    return result;
                if (attempt >= retries || !GeminiProviderErrors.IsTransient(result.ErrorCode)) break;
                await Task.Delay(Math.Max(0, config.TransientRetryDelayMilliseconds) * (attempt + 1) + Random.Shared.Next(0, 400), ct);
            }
        }
        return last!;
    }

    private async Task<CatalogGenerationResult> SendOnceAsync(CatalogGenerationRequest r, GeminiOptions config, string model, CancellationToken ct)
    {
        CatalogGenerationResult Failed(string code) => new(model, Version, [], true, code);
        var prompt = CatalogGeneratorContent.BuildPrompt(r);
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent");
            request.Headers.Add("x-goog-api-key", config.ApiKey);
            request.Content = JsonContent.Create(new
            {
                contents = new[] { new { role = "user", parts = new[] { new { text = prompt } } } },
                generationConfig = GenerationConfig(r.Mode, ThinkingBudget(config, r.Mode, model))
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
            return new(model, Version, parsed.Proposals, parsed.Partial);
        }
        // A dedicated code: the generic timeout message describes the quality check and wrongly promises a saved draft.
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return Failed("CATALOG_AI_GENERATION_TIMEOUT"); }
        catch (HttpRequestException) { return Failed("CATALOG_AI_UNAVAILABLE"); }
        catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException or IndexOutOfRangeException)
        { return Failed("CATALOG_AI_INVALID_OUTPUT"); }
    }
}
