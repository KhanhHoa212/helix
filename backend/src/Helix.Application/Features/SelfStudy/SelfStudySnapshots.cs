using System.Text.Json;

namespace Helix.Application.Features.SelfStudy;

public sealed record SnapshotOption(string Key, string Content);

public sealed record SnapshotExplanation(string Rationale, string? EvidenceQuote, string? CommonMistakeNote);

/// <summary>A question exactly as it was given, with its answer key. Only the server reads it whole.</summary>
public sealed record QuestionSnapshot(
    string Prompt,
    string Instructions,
    string Type,
    string? Cefr,
    IReadOnlyList<SnapshotOption> Options,
    IReadOnlyList<string> CorrectKeys,
    SnapshotExplanation Explanation);

public sealed record PassageSnapshot(string Title, string Text);

/// <summary>Writing and reading the copies a session keeps.</summary>
public static class SelfStudySnapshots
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static string Write<T>(T value) => JsonSerializer.Serialize(value, Json);

    public static QuestionSnapshot Question(string json) =>
        JsonSerializer.Deserialize<QuestionSnapshot>(json, Json)
        ?? throw new InvalidOperationException("A self-study item has no readable question.");

    public static PassageSnapshot? Passage(string? json) =>
        string.IsNullOrWhiteSpace(json) ? null : JsonSerializer.Deserialize<PassageSnapshot>(json, Json);

    public static IReadOnlyList<string>? Keys(string? json) =>
        string.IsNullOrWhiteSpace(json) ? null : JsonSerializer.Deserialize<List<string>>(json, Json);

    /// <summary>
    /// The explanation of a catalog question. Questions made in the catalog store rationale, evidenceQuote and commonMistakeNote;
    /// older ones store other shapes (for example one text per language), where the first text found is the rationale.
    /// Anything unreadable is an empty explanation, never an error.
    /// </summary>
    public static SnapshotExplanation Explanation(string? explanationJson)
    {
        var empty = new SnapshotExplanation("", null, null);
        if (string.IsNullOrWhiteSpace(explanationJson)) return empty;
        try
        {
            using var document = JsonDocument.Parse(explanationJson);
            var root = document.RootElement;
            if (root.ValueKind == JsonValueKind.String) return empty with { Rationale = root.GetString()?.Trim() ?? "" };
            if (root.ValueKind != JsonValueKind.Object) return empty;

            var rationale = Text(root, "rationale");
            var evidence = Text(root, "evidenceQuote");
            var note = Text(root, "commonMistakeNote");
            if (rationale is null && evidence is null && note is null)
            {
                rationale = root.EnumerateObject()
                    .Where(property => property.Value.ValueKind == JsonValueKind.String)
                    .Select(property => property.Value.GetString()?.Trim())
                    .FirstOrDefault(text => !string.IsNullOrEmpty(text));
            }
            return new SnapshotExplanation(rationale ?? "", evidence, note);
        }
        catch (JsonException)
        {
            return empty;
        }
    }

    private static string? Text(JsonElement root, string name)
    {
        foreach (var property in root.EnumerateObject())
        {
            if (!property.Name.Equals(name, StringComparison.OrdinalIgnoreCase)) continue;
            if (property.Value.ValueKind != JsonValueKind.String) return null;
            var text = property.Value.GetString()?.Trim();
            return string.IsNullOrEmpty(text) ? null : text;
        }
        return null;
    }
}
