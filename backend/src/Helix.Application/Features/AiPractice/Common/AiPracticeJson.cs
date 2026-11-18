using System.Text.Json;
using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// Reads the JSON columns of AI practice (turn feedback, suggested replies, session summary,
/// student memory). Unreadable or empty JSON yields null instead of failing the request.
/// </summary>
public static class AiPracticeJson
{
    public static readonly JsonSerializerOptions Options = new() { PropertyNameCaseInsensitive = true };

    public static T? Read<T>(string? json) where T : class
    {
        if (string.IsNullOrWhiteSpace(json))
            return null;
        try
        {
            return JsonSerializer.Deserialize<T>(json, Options);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public static LearningMemoryPayload Memory(string? json) => Read<LearningMemoryPayload>(json) ?? new LearningMemoryPayload();
}
