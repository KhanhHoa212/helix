using System.Text.Json;

namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>
/// Reads the two facts the history list needs from a stored result's evidence JSON: why the attempt ended and how
/// many questions the student actually answered. The list is built from the shared score fact, which does not carry
/// the evidence, so the history handler reads it separately for the rows of one page.
/// </summary>
/// <remarks>
/// Parsing is defensive: a row written by an older algorithm, or with a missing or malformed document, yields nulls
/// instead of failing the whole list.
/// </remarks>
internal static class PlacementHistoryEvidence
{
    internal readonly record struct Summary(string? CompletionReason, int? AnsweredItems, string? NotReachedLevel = null);

    internal static Summary Read(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return default;
        try
        {
            using var document = JsonDocument.Parse(json);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return default;
            return new Summary(Text(root, "completionReason"), AnsweredItems(root), Text(root, "notReachedLevel"));
        }
        catch (JsonException)
        {
            return default;
        }
    }

    private static string? Text(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    // The per-skill counts are the answered rows of each skill, so their sum is the number of answered questions.
    private static int? AnsweredItems(JsonElement root)
    {
        if (!root.TryGetProperty("skills", out var skills) || skills.ValueKind != JsonValueKind.Array) return null;
        var total = 0;
        var found = false;
        foreach (var skill in skills.EnumerateArray())
        {
            // TryGetInt32 throws for a non-number, so check the kind first: one odd entry must not hide the rest.
            if (skill.ValueKind != JsonValueKind.Object || !skill.TryGetProperty("count", out var count) ||
                count.ValueKind != JsonValueKind.Number || !count.TryGetInt32(out var number)) continue;
            total += number;
            found = true;
        }
        return found ? total : null;
    }
}
