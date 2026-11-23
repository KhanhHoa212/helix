using System.Text.Json;
using System.Text.Json.Serialization;
using Helix.Application.Features.AiFeedback.DTOs;

namespace Helix.Application.Features.AiFeedback.Helpers;

/// <summary>
/// One wire format for per-question essay feedback stored in jsonb and returned to the client:
/// camelCase, matching the frontend <c>EssayQuestionResult</c> type. Reads are case-insensitive
/// because rows written before this helper existed used PascalCase.
/// </summary>
public static class EssayFeedbackJson
{
    private static readonly JsonSerializerOptions WriteOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        WriteIndented = false
    };

    private static readonly JsonSerializerOptions ReadOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public static string Write(IEnumerable<EssayQuestionResultDto> results) =>
        JsonSerializer.Serialize(results, WriteOptions);

    /// <exception cref="JsonException">The stored payload is not a valid essay result array.</exception>
    public static List<EssayQuestionResultDto> Read(string? json) =>
        string.IsNullOrWhiteSpace(json)
            ? []
            : JsonSerializer.Deserialize<List<EssayQuestionResultDto>>(json, ReadOptions) ?? [];

    /// <summary>Re-emits a stored payload in the canonical format; null when it cannot be parsed.</summary>
    public static string? Normalize(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return json;
        }

        try
        {
            return Write(Read(json));
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
