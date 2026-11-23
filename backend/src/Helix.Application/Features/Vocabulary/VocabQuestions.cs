using System.Text.Json;
using System.Text.RegularExpressions;

namespace Helix.Application.Features.Vocabulary;

/// <summary>Question kinds. Every kind tests memory of a word the lesson just taught.</summary>
public static class VocabQuestionKind
{
    /// <summary>See the English word, pick its Vietnamese meaning.</summary>
    public const string Meaning = "meaning";
    /// <summary>See the Vietnamese meaning, pick the English word.</summary>
    public const string Word = "word";
    /// <summary>Pick the word that completes a real example sentence.</summary>
    public const string Cloze = "cloze";
    /// <summary>Hear the word, pick its meaning.</summary>
    public const string Listen = "listen";
    /// <summary>See the meaning and first and last letters, type the word.</summary>
    public const string Spell = "spell";
}

/// <summary>Server-side question, including the answer. Never sent to the browser as is.</summary>
public sealed class VocabQuestion
{
    public int Id { get; set; }
    public string Kind { get; set; } = VocabQuestionKind.Meaning;
    public string WordKey { get; set; } = string.Empty;
    public string? Prompt { get; set; }
    public string? Hint { get; set; }
    public string? Sentence { get; set; }
    public string? SentenceVi { get; set; }
    /// <summary>The word the browser speaks for listening questions.</summary>
    public string? Speak { get; set; }
    public List<string> Options { get; set; } = [];
    public int? CorrectOption { get; set; }
    public string? CorrectText { get; set; }
    public int? Choice { get; set; }
    public string? Text { get; set; }
    public bool? Correct { get; set; }
    public DateTimeOffset? AnsweredAt { get; set; }

    public bool Answered => Correct is not null;
}

public static class VocabQuestions
{
    private const string Blank = "_____";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>Two meaning, two word, three sentence, two listening and one spelling question per ten words.</summary>
    private static readonly string[] Mix =
    [
        VocabQuestionKind.Meaning, VocabQuestionKind.Meaning, VocabQuestionKind.Word, VocabQuestionKind.Word,
        VocabQuestionKind.Cloze, VocabQuestionKind.Cloze, VocabQuestionKind.Cloze,
        VocabQuestionKind.Listen, VocabQuestionKind.Listen, VocabQuestionKind.Spell,
    ];

    public static string Serialize(IReadOnlyList<VocabQuestion> questions) => JsonSerializer.Serialize(questions, Json);

    public static List<VocabQuestion> Deserialize(string json) =>
        JsonSerializer.Deserialize<List<VocabQuestion>>(json, Json) ?? [];

    /// <summary>One question per lesson word, in a shuffled order with a shuffled mix of kinds.</summary>
    public static List<VocabQuestion> Build(int list, int lesson, Random random)
    {
        var words = VocabularyBank.Lesson(list, lesson).ToList();
        var pool = VocabularyBank.List(list);
        Shuffle(words, random);
        var kinds = Enumerable.Range(0, words.Count).Select(i => Mix[i % Mix.Length]).ToList();
        Shuffle(kinds, random);

        var questions = new List<VocabQuestion>();
        for (var i = 0; i < words.Count; i++)
        {
            var word = words[i];
            var kind = kinds[i];
            var sentence = kind == VocabQuestionKind.Cloze ? FindSentence(word) : null;
            if (kind == VocabQuestionKind.Cloze && sentence is null) kind = VocabQuestionKind.Word;

            var question = new VocabQuestion { Id = i + 1, Kind = kind, WordKey = word.Key };
            switch (kind)
            {
                case VocabQuestionKind.Meaning:
                    question.Prompt = word.Word;
                    question.Hint = word.Ipa;
                    SetOptions(question, word.Vi, Distractors(word, pool, w => w.Vi, random), random);
                    break;
                case VocabQuestionKind.Listen:
                    question.Speak = word.Word;
                    SetOptions(question, word.Vi, Distractors(word, pool, w => w.Vi, random), random);
                    break;
                case VocabQuestionKind.Word:
                    question.Prompt = word.Vi;
                    question.Hint = word.Type;
                    SetOptions(question, word.Word, Distractors(word, pool, w => w.Word, random), random);
                    break;
                case VocabQuestionKind.Cloze:
                    question.Sentence = sentence!.Value.Blanked;
                    question.SentenceVi = sentence.Value.Vi;
                    SetOptions(question, word.Word, Distractors(word, pool, w => w.Word, random), random);
                    break;
                case VocabQuestionKind.Spell:
                    question.Prompt = word.Vi;
                    question.Hint = SpellHint(word.Word);
                    question.CorrectText = word.Word;
                    break;
            }
            questions.Add(question);
        }
        return questions;
    }

    /// <summary>Marks one answer. Spelling ignores case, extra spaces and a trailing full stop.</summary>
    public static bool Grade(VocabQuestion question, int? choice, string? text)
    {
        if (question.Kind == VocabQuestionKind.Spell)
        {
            var typed = Normalize(text);
            return typed.Length > 0 && typed == Normalize(question.CorrectText);
        }
        return choice is not null && choice == question.CorrectOption;
    }

    /// <summary>"accountant" becomes "a _ _ _ _ _ _ _ _ t": first and last letter, gaps for the rest.</summary>
    public static string SpellHint(string word)
    {
        var parts = word.Select((c, i) =>
            !char.IsLetter(c) || (word.Length > 2 && (i == 0 || i == word.Length - 1)) ? c.ToString() : "_");
        return string.Join(" ", parts);
    }

    public static (string Blanked, string Vi)? FindSentence(VocabWord word)
    {
        var pattern = new Regex(@"\b" + Regex.Escape(word.Word) + @"\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        foreach (var example in word.Examples.OrderBy(e => e.En.Length))
        {
            if (pattern.Matches(example.En).Count != 1) continue;
            return (pattern.Replace(example.En, Blank), example.Vi);
        }
        return null;
    }

    private static string Normalize(string? text)
    {
        var trimmed = (text ?? string.Empty).Trim().TrimEnd('.').ToLowerInvariant();
        return string.Join(" ", trimmed.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
    }

    /// <summary>Three wrong answers from the same list, preferring the same part of speech.</summary>
    private static List<string> Distractors(VocabWord word, IReadOnlyList<VocabWord> pool, Func<VocabWord, string> pick, Random random)
    {
        var answer = pick(word);
        var others = pool.Where(w => w.Key != word.Key && !string.Equals(pick(w), answer, StringComparison.OrdinalIgnoreCase)).ToList();
        Shuffle(others, random);
        return others.Where(w => w.Type == word.Type)
            .Concat(others.Where(w => w.Type != word.Type))
            .Select(pick)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(3)
            .ToList();
    }

    private static void SetOptions(VocabQuestion question, string answer, List<string> distractors, Random random)
    {
        var options = distractors.Append(answer).ToList();
        Shuffle(options, random);
        question.Options = options;
        question.CorrectOption = options.IndexOf(answer);
    }

    private static void Shuffle<T>(IList<T> items, Random random)
    {
        for (var i = items.Count - 1; i > 0; i--)
        {
            var j = random.Next(i + 1);
            (items[i], items[j]) = (items[j], items[i]);
        }
    }
}
