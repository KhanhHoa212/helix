using System.Net.Http.Json;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.LearningCompanion.ClassExercises;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Gemini chooses the learning topic of each question of a class exercise, in one call: the answer schema allows only the shared topic
/// codes (<see cref="ClassExerciseTopics.AnswerCodes"/>), and <see cref="ClassExerciseTopics.Read"/> checks what comes back.
/// </summary>
public sealed class GeminiExerciseTopicTagger(
    HttpClient client,
    IOptions<GeminiOptions> options,
    ILogger<GeminiExerciseTopicTagger>? logger = null,
    IAiUsageTracker? usageTracker = null) : IExerciseTopicTagger
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly IAiUsageTracker _usage = usageTracker ?? NullAiUsageTracker.Instance;

    public Task<ExerciseTopicTagging> TagAsync(IReadOnlyList<ExerciseTopicQuestion> questions, CancellationToken cancellationToken) =>
        _usage.TrackAsync(AiFeature.ExerciseTopicTagging, cancellationToken, () => TagCoreAsync(questions, cancellationToken),
            tagging => !tagging.Succeeded, tagging => tagging.ErrorCode);

    private async Task<ExerciseTopicTagging> TagCoreAsync(IReadOnlyList<ExerciseTopicQuestion> questions, CancellationToken cancellationToken)
    {
        var config = options.Value;
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return ExerciseTopicTagging.Failed(config.Model, "AI_NOT_CONFIGURED");
        if (questions.Count == 0) return new ExerciseTopicTagging(config.Model, new Dictionary<string, string?>(), null);
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(config.Model)}:generateContent");
            request.Headers.Add("x-goog-api-key", config.ApiKey);
            request.Content = JsonContent.Create(new
            {
                contents = new[] { new { role = "user", parts = new[] { new { text = ClassExerciseTopics.Prompt(questions) } } } },
                generationConfig = new
                {
                    temperature = 0.0,
                    responseMimeType = "application/json",
                    responseSchema = Schema,
                    thinkingConfig = GeminiThinking.Off(config.Model),
                },
            });
            using var response = await client.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                logger?.LogWarning("Gemini could not tag exercise topics: HTTP {Status}.", (int)response.StatusCode);
                return ExerciseTopicTagging.Failed(config.Model, (int)response.StatusCode == 429 ? "AI_RATE_LIMITED" : "AI_UNAVAILABLE");
            }
            using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken),
                cancellationToken: cancellationToken);
            var candidate = document.RootElement.GetProperty("candidates")[0];
            if (candidate.TryGetProperty("finishReason", out var reason) && reason.GetString() is { } finish && finish != "STOP")
                return ExerciseTopicTagging.Failed(config.Model, "AI_INVALID_OUTPUT");
            var text = string.Concat(candidate.GetProperty("content").GetProperty("parts").EnumerateArray()
                .Where(p => p.TryGetProperty("text", out _)).Select(p => p.GetProperty("text").GetString()));
            var reply = JsonSerializer.Deserialize<ExerciseTopicReply>(text, Json);
            return new ExerciseTopicTagging(config.Model, ClassExerciseTopics.Read(reply, questions), null);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return ExerciseTopicTagging.Failed(config.Model, "AI_TIMEOUT");
        }
        catch (Exception error) when (error is HttpRequestException or JsonException or KeyNotFoundException
            or InvalidOperationException or IndexOutOfRangeException)
        {
            logger?.LogWarning(error, "Gemini returned an unreadable answer to an exercise topic request.");
            return ExerciseTopicTagging.Failed(config.Model, "AI_INVALID_OUTPUT");
        }
    }

    private static readonly object Schema = new
    {
        type = "OBJECT",
        properties = new
        {
            items = new
            {
                type = "ARRAY",
                items = new
                {
                    type = "OBJECT",
                    properties = new
                    {
                        id = new { type = "STRING" },
                        topic = new { type = "STRING", @enum = ClassExerciseTopics.AnswerCodes },
                    },
                    required = new[] { "id", "topic" },
                },
            },
        },
        required = new[] { "items" },
    };
}
