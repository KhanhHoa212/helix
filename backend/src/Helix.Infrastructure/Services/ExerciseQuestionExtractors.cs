using System.Net.Http.Json;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

public sealed class DeepSeekExerciseQuestionExtractor(HttpClient client, IOptions<DeepSeekOptions> options) : IExerciseQuestionExtractor
{
    public bool IsConfigured => !string.IsNullOrWhiteSpace(options.Value.ApiKey) && DeepSeekChat.Endpoint(options.Value) is not null;

    public async Task<ExerciseExtractionResult> ExtractAsync(ExerciseExtractionRequest r, CancellationToken ct)
    {
        var config = options.Value;
        ExerciseExtractionResult Failed(string code) => new(config.Model, [], true, ExerciseExtractionContent.Code(code));
        try
        {
            var reply = await DeepSeekChat.SendJsonAsync(client, config, DeepSeekTask.Extract, ExerciseExtractionContent.BuildPrompt(r), ct);
            if (reply.ErrorCode is not null) return Failed(reply.ErrorCode);
            var parsed = ExerciseExtractionContent.Parse(reply.Text!);
            return parsed is null ? Failed("CATALOG_AI_INVALID_OUTPUT") : new(config.Model, parsed.Value.Questions, parsed.Value.Partial);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return Failed("CATALOG_AI_GENERATION_TIMEOUT"); }
        catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException or IndexOutOfRangeException)
        { return Failed("CATALOG_AI_INVALID_OUTPUT"); }
    }
}

public sealed class GeminiExerciseQuestionExtractor(HttpClient client, IOptions<GeminiOptions> options) : IExerciseQuestionExtractor
{
    private const int MaxOutputTokens = 32000;

    public bool IsConfigured => !string.IsNullOrWhiteSpace(options.Value.ApiKey);

    public async Task<ExerciseExtractionResult> ExtractAsync(ExerciseExtractionRequest r, CancellationToken ct)
    {
        var config = options.Value;
        ExerciseExtractionResult Failed(string code) => new(config.Model, [], true, ExerciseExtractionContent.Code(code));
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return Failed("CATALOG_AI_NOT_CONFIGURED");
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(config.Model)}:generateContent");
            request.Headers.Add("x-goog-api-key", config.ApiKey);
            var thinking = GeminiCatalogQuestionGenerator.ThinkingBudget(config, "ExtractQuestions");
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
            return parsed is null ? Failed("CATALOG_AI_INVALID_OUTPUT") : new(config.Model, parsed.Value.Questions, parsed.Value.Partial);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return Failed("CATALOG_AI_GENERATION_TIMEOUT"); }
        catch (HttpRequestException) { return Failed("CATALOG_AI_UNAVAILABLE"); }
        catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException or IndexOutOfRangeException)
        { return Failed("CATALOG_AI_INVALID_OUTPUT"); }
    }
}
