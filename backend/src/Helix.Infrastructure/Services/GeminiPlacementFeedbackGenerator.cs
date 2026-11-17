using System.Net.Http.Json;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

public sealed class GeminiPlacementFeedbackGenerator(HttpClient client, IOptions<GeminiOptions> options) : IPlacementFeedbackGenerator
{
    private static readonly JsonSerializerOptions Json = PlacementFeedbackPrompt.Json;
    public async Task<PlacementFeedbackGeneration> GenerateAsync(AdaptivePlacementResult result,
        IReadOnlyList<PlacementReviewItem> questions, string language, CancellationToken ct)
    {
        var config = options.Value;
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return new(config.Model, null, "ADAPTIVE_AI_NOT_CONFIGURED");
        var prompt = PlacementFeedbackPrompt.Build(result, questions, language);
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(config.Model)}:generateContent");
            request.Headers.Add("x-goog-api-key", config.ApiKey);
            request.Content = JsonContent.Create(new { contents = new[] { new { role = "user", parts = new[] { new { text = prompt } } } },
                generationConfig = new { temperature = 0.1, responseMimeType = "application/json" } });
            using var response = await client.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode) return new(config.Model, null, "ADAPTIVE_AI_FAILED");
            using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            var candidate = document.RootElement.GetProperty("candidates")[0];
            if (!candidate.TryGetProperty("finishReason", out var reason) || reason.GetString() != "STOP")
                return new(config.Model, null, "ADAPTIVE_AI_INVALID_RESULT");
            var text = string.Concat(candidate.GetProperty("content").GetProperty("parts").EnumerateArray()
                .Where(p => p.TryGetProperty("text", out _)).Select(p => p.GetProperty("text").GetString()));
            var content = JsonSerializer.Deserialize<PlacementFeedbackContent>(text, Json);
            return Valid(content, questions, result) ? new(config.Model, PlacementFeedbackText.Clean(content!), null) : new(config.Model, null, "ADAPTIVE_AI_INVALID_RESULT");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return new(config.Model, null, "ADAPTIVE_AI_FAILED"); }
        catch (Exception ex) when (ex is JsonException or HttpRequestException or KeyNotFoundException or InvalidOperationException or IndexOutOfRangeException)
        { return new(config.Model, null, "ADAPTIVE_AI_INVALID_RESULT"); }
    }

    public static bool Valid(PlacementFeedbackContent? content, IReadOnlyList<PlacementReviewItem> questions, AdaptivePlacementResult? result = null) =>
        PlacementFeedbackPrompt.Valid(content, questions, result);
}
