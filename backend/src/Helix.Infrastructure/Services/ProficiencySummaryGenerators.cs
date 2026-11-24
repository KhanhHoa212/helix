using System.Net.Http.Json;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ProficiencySummary;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

// The proficiency summary runs on the provider chosen by Ai:Provider, like the placement summary. Both providers send the same prompt
// (ProficiencySummaryPrompt) and only parse the answer; the handler checks it (ProficiencySummaryPrompt.Accept) before storing anything.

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

public sealed class GeminiProficiencySummaryGenerator(HttpClient client, IOptions<GeminiOptions> options) : IProficiencySummaryGenerator
{
    public async Task<ProficiencySummaryGeneration> GenerateAsync(ProficiencyEvidence evidence, string language, CancellationToken ct)
    {
        var config = options.Value;
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return new(config.Model, null, "PROFICIENCY_AI_NOT_CONFIGURED");
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(config.Model)}:generateContent");
            request.Headers.Add("x-goog-api-key", config.ApiKey);
            request.Content = JsonContent.Create(new
            {
                contents = new[] { new { role = "user", parts = new[] { new { text = ProficiencySummaryPrompt.Build(evidence, language) } } } },
                generationConfig = new { temperature = 0.2, responseMimeType = "application/json" }
            });
            using var response = await client.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode) return new(config.Model, null, "PROFICIENCY_AI_FAILED");
            using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            var candidate = document.RootElement.GetProperty("candidates")[0];
            if (!candidate.TryGetProperty("finishReason", out var reason) || reason.GetString() != "STOP")
                return new(config.Model, null, "PROFICIENCY_AI_INVALID_RESULT");
            var text = string.Concat(candidate.GetProperty("content").GetProperty("parts").EnumerateArray()
                .Where(p => p.TryGetProperty("text", out _)).Select(p => p.GetProperty("text").GetString()));
            return new(config.Model, JsonSerializer.Deserialize<ProficiencySummaryContent>(text, ProficiencySummaryPrompt.Json), null);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return new(config.Model, null, "PROFICIENCY_AI_FAILED"); }
        catch (HttpRequestException) { return new(config.Model, null, "PROFICIENCY_AI_FAILED"); }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException or IndexOutOfRangeException)
        { return new(config.Model, null, "PROFICIENCY_AI_INVALID_RESULT"); }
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
