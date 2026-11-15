using System.Reflection;
using System.Text.Json;

namespace Helix.Application.Features.Vocabulary;

public sealed record VocabExample(string En, string Vi);

public sealed record VocabWord(int List, int Order, string Word, string Type, string Ipa, string Vi, string En,
    IReadOnlyList<VocabExample> Examples)
{
    public string Key => FormattableString.Invariant($"{List}-{Order}");
    public int Lesson => (Order - 1) / VocabularyBank.WordsPerLesson + 1;
}

/// <summary>
/// The 690-word TOEIC bank: 23 lists of 30 words, served as 3 lessons of 10 words each.
/// Bundled with the application so tests are graded against data the browser cannot change.
/// </summary>
public static class VocabularyBank
{
    public const int ListCount = 23;
    public const int LessonsPerList = 3;
    public const int WordsPerLesson = 10;

    private static readonly Lazy<IReadOnlyList<VocabWord>> Words = new(Load);
    private static readonly Lazy<IReadOnlyDictionary<string, VocabWord>> ByKey =
        new(() => Words.Value.ToDictionary(w => w.Key, StringComparer.Ordinal));

    public static IReadOnlyList<VocabWord> All => Words.Value;

    public static bool IsLesson(int list, int lesson) =>
        list is >= 1 and <= ListCount && lesson is >= 1 and <= LessonsPerList;

    public static IReadOnlyList<VocabWord> Lesson(int list, int lesson) =>
        Words.Value.Where(w => w.List == list && w.Lesson == lesson).OrderBy(w => w.Order).ToList();

    public static IReadOnlyList<VocabWord> List(int list) =>
        Words.Value.Where(w => w.List == list).OrderBy(w => w.Order).ToList();

    public static VocabWord? Find(string key) => ByKey.Value.GetValueOrDefault(key);

    private static IReadOnlyList<VocabWord> Load()
    {
        using var stream = typeof(VocabularyBank).Assembly.GetManifestResourceStream("Helix.Vocabulary.toeic-vocabulary.json")
            ?? throw new InvalidOperationException("The TOEIC vocabulary bank is missing from the build.");
        var rows = JsonSerializer.Deserialize<List<Row>>(stream, new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
            ?? throw new InvalidOperationException("The TOEIC vocabulary bank is empty.");
        return rows
            .Select(r => new VocabWord(r.List, r.Order, r.Word, r.Type, r.Ipa, r.Vi, r.En,
                (r.Examples ?? []).Select(e => new VocabExample(e.En, e.Vi)).ToList()))
            .OrderBy(w => w.List).ThenBy(w => w.Order)
            .ToList();
    }

    private sealed record Row(int List, int Order, string Word, string Type, string Ipa, string Vi, string En, List<ExampleRow>? Examples);
    private sealed record ExampleRow(string En, string Vi);
}
