using System.Text.Json;
using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Reads finished string fields out of a JSON object that is still being streamed, e.g.
/// <c>{"studentTranscript":"I go","aiReplyText":"Oh, you went? Wh</c>.
/// </summary>
internal static class StreamingJsonFields
{
    /// <summary>
    /// True once both <c>studentTranscript</c> and <c>aiReplyText</c> are complete. Gemini writes the
    /// fields in the schema's <c>propertyOrdering</c>, which puts both before the feedback.
    /// </summary>
    public static bool TryReadTurnPreview(string partialJson, out AiTurnPreviewDto preview)
    {
        preview = null!;
        if (!TryReadCompletedString(partialJson, "aiReplyText", out var reply) || string.IsNullOrWhiteSpace(reply))
            return false;
        if (!TryReadCompletedString(partialJson, "studentTranscript", out var transcript))
            return false;

        preview = new AiTurnPreviewDto(transcript ?? string.Empty, reply);
        return true;
    }

    /// <summary>
    /// Finds <c>"field": "..."</c> and returns the decoded value once its closing quote has arrived.
    /// A <c>null</c> value counts as complete and returns null.
    /// </summary>
    public static bool TryReadCompletedString(string json, string field, out string? value)
    {
        value = null;
        var key = $"\"{field}\"";
        var searchFrom = 0;

        while (true)
        {
            var keyIndex = json.IndexOf(key, searchFrom, StringComparison.Ordinal);
            if (keyIndex < 0)
                return false;

            var i = SkipWhitespace(json, keyIndex + key.Length);
            if (i >= json.Length)
                return false;
            if (json[i] != ':')
            {
                // The name appeared inside some other text; keep looking.
                searchFrom = keyIndex + key.Length;
                continue;
            }

            i = SkipWhitespace(json, i + 1);
            if (i >= json.Length)
                return false;

            if (json[i] == 'n')
                return json.AsSpan(i).StartsWith("null");

            if (json[i] != '"')
                return false;

            var start = i;
            for (i = start + 1; i < json.Length; i++)
            {
                if (json[i] == '\\')
                {
                    i++; // skip the escaped character
                    continue;
                }

                if (json[i] == '"')
                {
                    value = JsonSerializer.Deserialize<string>(json.AsSpan(start, i - start + 1));
                    return true;
                }
            }

            return false; // the closing quote has not arrived yet
        }
    }

    private static int SkipWhitespace(string json, int index)
    {
        while (index < json.Length && char.IsWhiteSpace(json[index]))
            index++;
        return index;
    }
}
