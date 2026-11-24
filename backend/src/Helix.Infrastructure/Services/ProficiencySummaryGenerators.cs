using System.Net.Http.Json;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ProficiencySummary;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

// The proficiency review runs on the provider chosen by Ai:ProficiencyProvider (Gemini unless set otherwise). Both providers send the same
// prompt (ProficiencySummaryPrompt) and only parse the answer; the handler checks it (ProficiencySummaryPrompt.Accept) before storing.

public sealed class DeepSeekProficiencySummaryGenerator(HttpClient client, IOptions<DeepSeekOptions> options) : IProficiencySummaryGenerator
{
    public async Task<ProficiencySummaryGeneration> GenerateAsync(ProficiencyEvidence evidence, string language, CancellationToken ct)
    {
        var config = options.Value;
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return new(config.Model, null, "PROFICIENCY_AI_NOT_CONFIGURED");
        try
        {
            var reply = await DeepSeekChat.SendJsonAsync(client, config, DeepSeekTask.Feedback, ProficiencySummaryPrompt.Build(evidence, language), ct);
            if (reply.ErrorCode is not null) return new(config.Model, null, ProficiencySummaryCodes.FromProvider(reply.ErrorCode));
            return new(config.Model, JsonSerializer.Deserialize<ProficiencySummaryContent>(reply.Text!, ProficiencySummaryPrompt.Json), null);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return new(config.Model, null, "PROFICIENCY_AI_FAILED"); }
        catch (JsonException) { return new(config.Model, null, "PROFICIENCY_AI_INVALID_RESULT"); }
    }
}

/// <summary>
/// Gemini with a response schema (the shape of <see cref="ProficiencySummaryContent"/>, skill names limited to the assessed ones), a low
/// thinking level and a second model when the first one cannot answer. A wrong answer from the first model is not sent to the second:
/// the handler asks again instead.
/// </summary>
public sealed class GeminiProficiencySummaryGenerator(HttpClient client, IOptions<GeminiOptions> options) : IProficiencySummaryGenerator
{
    public async Task<ProficiencySummaryGeneration> GenerateAsync(ProficiencyEvidence evidence, string language, CancellationToken ct)
    {
        var config = options.Value;
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return new(config.ProficiencyModel, null, "PROFICIENCY_AI_NOT_CONFIGURED");
        var prompt = ProficiencySummaryPrompt.Build(evidence, language);
        var schema = ProficiencySummaryPrompt.ResponseSchema(evidence);
        var first = await AskAsync(config, config.ProficiencyModel, prompt, schema, ct);
        if (first.ErrorCode != "PROFICIENCY_AI_FAILED" || string.IsNullOrWhiteSpace(config.ProficiencyFallbackModel) ||
            config.ProficiencyFallbackModel == config.ProficiencyModel || ct.IsCancellationRequested)
            return first;
        return await AskAsync(config, config.ProficiencyFallbackModel, prompt, schema, ct);
    }

    private async Task<ProficiencySummaryGeneration> AskAsync(GeminiOptions config, string model, string prompt, object schema, CancellationToken ct)
    {
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(Math.Clamp(config.ProficiencyTimeoutSeconds, 10, 170)));
            using var request = new HttpRequestMessage(HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent");
            request.Headers.Add("x-goog-api-key", config.ApiKey);
            var generation = new Dictionary<string, object>
            {
                ["temperature"] = 0.3,
                ["responseMimeType"] = "application/json",
                ["responseSchema"] = schema
            };
            if (!string.IsNullOrWhiteSpace(config.ProficiencyThinkingLevel))
                generation["thinkingConfig"] = new { thinkingLevel = config.ProficiencyThinkingLevel };
            request.Content = JsonContent.Create(new
            {
                contents = new[] { new { role = "user", parts = new[] { new { text = prompt } } } },
                generationConfig = generation
            });
            using var response = await client.SendAsync(request, timeout.Token);
            if (!response.IsSuccessStatusCode) return new(model, null, "PROFICIENCY_AI_FAILED");
            using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(timeout.Token), cancellationToken: timeout.Token);
            var candidate = document.RootElement.GetProperty("candidates")[0];
            if (!candidate.TryGetProperty("finishReason", out var reason) || reason.GetString() != "STOP")
                return new(model, null, "PROFICIENCY_AI_INVALID_RESULT");
            // Thought summaries, when a model returns them, are not part of the answer.
            var text = string.Concat(candidate.GetProperty("content").GetProperty("parts").EnumerateArray()
                .Where(p => p.TryGetProperty("text", out _) && !(p.TryGetProperty("thought", out var thought) && thought.ValueKind == JsonValueKind.True))
                .Select(p => p.GetProperty("text").GetString()));
            return new(model, JsonSerializer.Deserialize<ProficiencySummaryContent>(text, ProficiencySummaryPrompt.Json), null);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return new(model, null, "PROFICIENCY_AI_FAILED"); }
        catch (HttpRequestException) { return new(model, null, "PROFICIENCY_AI_FAILED"); }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException or IndexOutOfRangeException)
        { return new(model, null, "PROFICIENCY_AI_INVALID_RESULT"); }
    }
}

internal static class ProficiencySummaryCodes
{
    // The same codes whichever provider answered: a missing setting is "not configured", an unreadable or cut-off answer is an invalid
    // result, anything else is a failed request.
    internal static string FromProvider(string providerCode) => providerCode switch
    {
        "CATALOG_AI_NOT_CONFIGURED" => "PROFICIENCY_AI_NOT_CONFIGURED",
        "CATALOG_AI_INCOMPLETE_OUTPUT" or "CATALOG_AI_INVALID_OUTPUT" => "PROFICIENCY_AI_INVALID_RESULT",
        _ => "PROFICIENCY_AI_FAILED"
    };
}
