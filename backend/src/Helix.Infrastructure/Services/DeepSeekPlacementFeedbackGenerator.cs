using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

public sealed class DeepSeekPlacementFeedbackGenerator(HttpClient client, IOptions<DeepSeekOptions> options) : IPlacementFeedbackGenerator
{
    public async Task<PlacementFeedbackGeneration> GenerateAsync(AdaptivePlacementResult result,
        IReadOnlyList<PlacementReviewItem> questions, string language, CancellationToken ct)
    {
        var config = options.Value;
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return new(config.Model, null, "ADAPTIVE_AI_NOT_CONFIGURED");
        try
        {
            var reply = await DeepSeekChat.SendJsonAsync(
                client, config, DeepSeekTask.Feedback, PlacementFeedbackPrompt.Build(result, questions, language), ct);
            if (reply.ErrorCode is not null) return new(config.Model, null, FeedbackCode(reply.ErrorCode));
            var content = JsonSerializer.Deserialize<PlacementFeedbackContent>(reply.Text!, PlacementFeedbackPrompt.Json);
            return PlacementFeedbackPrompt.Valid(content, questions, result)
                ? new(config.Model, PlacementFeedbackText.Clean(content!), null)
                : new(config.Model, null, "ADAPTIVE_AI_INVALID_RESULT");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return new(config.Model, null, "ADAPTIVE_AI_FAILED"); }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException or IndexOutOfRangeException)
        { return new(config.Model, null, "ADAPTIVE_AI_INVALID_RESULT"); }
    }

    // The summary reports the same codes whichever provider wrote it: an unreadable or cut-off answer is an invalid
    // result, a missing setting is "not configured", and any other provider failure is a failed request.
    private static string FeedbackCode(string providerCode) => providerCode switch
    {
        "CATALOG_AI_NOT_CONFIGURED" => "ADAPTIVE_AI_NOT_CONFIGURED",
        "CATALOG_AI_INCOMPLETE_OUTPUT" or "CATALOG_AI_INVALID_OUTPUT" => "ADAPTIVE_AI_INVALID_RESULT",
        _ => "ADAPTIVE_AI_FAILED"
    };
}
