using System.Text;
using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Features.Exercises;

/// <summary>Numbered MCQs; answer evidence is private and always requires mentor review.</summary>
public static partial class WordExerciseParser
{
    [GeneratedRegex(@"^(?:Read(?: of)? the following\b|Mark the letter\b|SECTION\s+\d+\s*:|PHẦN\s+\d+\s*:)", RegexOptions.IgnoreCase)]
    private static partial Regex SectionStart();
    [GeneratedRegex(@"^\s*(?:Question\s+|Câu\s+)(\d{1,3})[.:)]\s*(.*)$", RegexOptions.IgnoreCase)]
    private static partial Regex QuestionStart();
    [GeneratedRegex(@"(?:^|\s+)([A-H])[.)]\s+")]
    private static partial Regex OptionStart();
    [GeneratedRegex(@"^(?:Giải\s*Thích|Lời\s*giải|Tạm\s*Dịch|Explanation)(?:\s*[:：]|\s*$|\s+Bài\b)", RegexOptions.IgnoreCase)]
    private static partial Regex TeacherText();
    [GeneratedRegex(@"^(?:Đáp\s*án(?:\s*đúng)?|(?:Correct\s+)?Answer)\s*(?:[:：]|\bis\b|\blà\b)\s*([A-H](?:\s*(?:[,;&+]|\band\b|\bvà\b)\s*[A-H])*)\s*[.]?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex ExplicitAnswer();
    [GeneratedRegex(@"^(?:Đáp\s*án(?:\s*đúng)?|(?:Correct\s+)?Answer)\s*(?:[:：]|\bis\b|\blà\b)", RegexOptions.IgnoreCase)]
    private static partial Regex AnswerLine();
    [GeneratedRegex(@"^(?:ANSWER\s*KEY|ANSWERS|KEY|ĐÁP\s*ÁN)\s*[:：]?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex KeyHeading();
    [GeneratedRegex(@"(\d{1,3})\s*[.):\-]\s*([A-H](?:\s*(?:[,;&+]|\band\b|\bvà\b)\s*[A-H])*)\b", RegexOptions.IgnoreCase)]
    private static partial Regex KeyPair();
    [GeneratedRegex(@"[,;&+]|\band\b|\bvà\b", RegexOptions.IgnoreCase)]
    private static partial Regex AnswerSeparator();
    [GeneratedRegex(@"<answer-mark>(.*?)</answer-mark>")]
    private static partial Regex Highlight();
    [GeneratedRegex(@"^\s*([A-H])[.)](?:\s|$)")]
    private static partial Regex HighlightLabel();
    [GeneratedRegex(@"(?:^|\t)\s*[.)]\s+\S")]
    private static partial Regex OrphanOption();
    private static string Unmark(string text) => text.Replace("<answer-mark>", "", StringComparison.Ordinal).Replace("</answer-mark>", "", StringComparison.Ordinal);
    private static string SemanticText(string text) => Unmark(text).Replace("<u>", "").Replace("</u>", "");

    // Word may generate the A/B/C label from numbering.xml while only the option
    // text is highlighted. Require the ENTIRE option (including continuations),
    // not a highlighted word or a substring shared with another option.
    private static IEnumerable<string> FullyHighlightedOptions(IReadOnlyList<string> lines)
    {
        var marked = string.Join("\n", lines).Replace("<u>", "").Replace("</u>", "");
        var plain = new StringBuilder();
        var ranges = new List<(int Start, int End)>();
        var cursor = 0;
        foreach (Match match in Highlight().Matches(marked))
        {
            plain.Append(marked[cursor..match.Index]);
            var start = plain.Length;
            plain.Append(match.Groups[1].Value);
            ranges.Add((start, plain.Length));
            cursor = match.Index + match.Length;
        }
        plain.Append(marked[cursor..]);
        var text = plain.ToString();
        var options = OptionStart().Matches(text);
        for (var i = 0; i < options.Count; i++)
        {
            var start = options[i].Index + options[i].Length;
            var end = i + 1 < options.Count ? options[i + 1].Index : text.Length;
            while (start < end && char.IsWhiteSpace(text[start])) start++;
            while (end > start && char.IsWhiteSpace(text[end - 1])) end--;
            if (start == end) continue;
            var covered = start;
            foreach (var range in ranges.Where(r => r.End > start && r.Start < end))
            {
                while (covered < Math.Min(range.Start, end) && char.IsWhiteSpace(text[covered])) covered++;
                if (range.Start > covered) break;
                covered = Math.Max(covered, range.End);
            }
            if (covered >= end) yield return options[i].Groups[1].Value;
        }
    }

    public static IReadOnlyList<ExtractedExercisePage> Sections(IReadOnlyList<string> paragraphs)
    {
        var sections = new List<List<string>> { new() };
        foreach (var paragraph in paragraphs)
        {
            if (SectionStart().IsMatch(SemanticText(paragraph)) && sections[^1].Any(p => QuestionStart().IsMatch(SemanticText(p))))
                sections.Add([]);
            sections[^1].Add(paragraph);
        }
        if (sections.Count > ExerciseRules.MaxPages) throw new InvalidDataException("Too many Word source sections.");
        return sections.Select((s, i) => new ExtractedExercisePage(i + 1, string.Join("\n", s), "docx-native",
            ["Word source section, NOT a rendered page. <answer-mark> marks cyan answer highlights. Keys/explanations are private; verify every detected key before approval. Other colors/bold/underline are not answer keys."], "")).ToList();
    }

    public static ExerciseDraftDto Suggest(IReadOnlyList<ExtractedExercisePage> sections)
    {
        var questions = new List<ExerciseQuestionDto>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var explicitAnswers = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);
        var cyanAnswers = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);
        var evidence = new Dictionary<string, List<string>>(StringComparer.Ordinal);
        var invalid = new HashSet<string>(StringComparer.Ordinal);
        void AddExplicit(string n, string keys, string reason)
        {
            var values = AnswerSeparator().Split(keys).Select(key => key.Trim().ToUpperInvariant())
                .ToHashSet(StringComparer.Ordinal);
            if (explicitAnswers.TryGetValue(n, out var previous) && !previous.SetEquals(values))
                invalid.Add(n); // Separate, disagreeing keys are not a multi-answer question.
            else explicitAnswers[n] = values;
            if (!evidence.TryGetValue(n, out var notes)) evidence[n] = notes = [];
            if (notes.Count < 20) notes.Add(reason);
        }
        void AddCyan(string n, string key, string reason)
        {
            if (!cyanAnswers.TryGetValue(n, out var values)) cyanAnswers[n] = values = [];
            values.Add(key.ToUpperInvariant());
            if (!evidence.TryGetValue(n, out var notes)) evidence[n] = notes = [];
            if (notes.Count < 20) notes.Add(reason);
        }
        var keySection = false;
        var documentHeaderTrimmed = false;
        foreach (var section in sections)
        {
            var context = new List<string>();
            var body = new List<string>();
            var studentLines = new List<string>();
            string? number = null;
            var explanation = false;
            void Flush()
            {
                if (number is null) return;
                var options = new List<ExerciseOptionDto>();
                var prompt = new List<string>();
                foreach (var line in body)
                {
                    if (OrphanOption().IsMatch(line))
                        throw new WordExerciseFormatException($"Question {number}: a choice is missing its letter label. Correct the source before importing.");
                    var matches = OptionStart().Matches(line);
                    if (matches.Count == 0)
                    {
                        if (options.Count == 0) prompt.Add(line);
                        else options[^1] = options[^1] with { Text = options[^1].Text + "\n" + line };
                        continue;
                    }
                    if (matches[0].Index > 0)
                    {
                        var prefix = line[..matches[0].Index].Trim();
                        if (options.Count == 0) prompt.Add(prefix);
                        else options[^1] = options[^1] with { Text = options[^1].Text + "\n" + prefix };
                    }
                    for (var i = 0; i < matches.Count; i++)
                    {
                        var m = matches[i];
                        var end = i + 1 < matches.Count ? matches[i + 1].Index : line.Length;
                        options.Add(new(m.Groups[1].Value, line[(m.Index + m.Length)..end].Trim()));
                    }
                }
                if (options.Count is < 2 or > 8 || options.Any(o => o.Text.Length == 0) ||
                    !options.Select(o => o.Id).SequenceEqual(Enumerable.Range(0, options.Count).Select(i => ((char)('A' + i)).ToString())))
                    throw new WordExerciseFormatException($"Question {number} has missing, repeated or ambiguous choices. Correct the source before importing.");
                if (!seen.Add(number)) throw new InvalidDataException("Duplicate source question number.");
                if (string.Join("\n", context).Length > 30000 || string.Join("\n", prompt).Length > 9900 || options.Any(o => o.Text.Length > 5000))
                    throw new InvalidDataException("Word question exceeds editor limits.");
                // The editor and student view already number questions; keep only the source stem.
                questions.Add(new("q" + number, "SingleChoice",
                    prompt.Count > 0 ? string.Join("\n", prompt) : "Choose the best answer.",
                    string.Join("\n", context), options, [], 1, section.Number, false));
                foreach (var key in FullyHighlightedOptions(studentLines))
                    AddCyan(number, key, "Entire choice highlighted cyan: " + key);
                body.Clear();
                studentLines.Clear();
            }
            foreach (var line in section.Text.Split('\n').Select(p => p.Trim()).Where(p => p.Length > 0))
            {
                var plain = Unmark(line);
                // Formatting must not conceal a private answer/explanation boundary.
                var semantic = SemanticText(plain);
                if (KeyHeading().IsMatch(semantic)) { Flush(); number = null; keySection = true; continue; }
                if (keySection)
                {
                    var pairs = KeyPair().Matches(semantic);
                    if (pairs.Count == 0 || !KeyPair().Replace(semantic, "").All(c => char.IsWhiteSpace(c) || c is ',' or ';' or '|'))
                        throw new InvalidDataException("Answer key must contain only numbered key pairs, for example 1. B; 2. A.");
                    foreach (Match pair in pairs)
                    {
                        var qNum = pair.Groups[1].Value;
                        AddExplicit(qNum, pair.Groups[2].Value, "Bảng đáp án: " + pair.Value);
                    }
                    continue;
                }
                var match = QuestionStart().Match(plain);
                if (!match.Success && QuestionStart().IsMatch(semantic))
                    throw new WordExerciseFormatException("Question numbering contains unsupported formatting. Use plain Question N: labels; underline only the question content.");
                if (match.Success)
                {
                    Flush();
                    number = match.Groups[1].Value;
                    explanation = false;
                    if (match.Groups[2].Value.Length > 0) body.Add(match.Groups[2].Value);
                }
                else if (TeacherText().IsMatch(semantic)) { explanation = true; continue; }
                else if (AnswerLine().IsMatch(semantic))
                {
                    if (number is null) throw new InvalidDataException("Answer has no question.");
                    var answer = ExplicitAnswer().Match(semantic);
                    if (answer.Success)
                    {
                        AddExplicit(number, answer.Groups[1].Value, "Dòng đáp án: " + semantic);
                    }
                    else invalid.Add(number);
                    // An explicit answer terminates student content; subsequent prose stays private.
                    explanation = true;
                    continue;
                }
                else if (!explanation)
                {
                    if (number is null)
                    {
                        // Lines before the document's first section heading are its title/header, not a passage.
                        if (!documentHeaderTrimmed && questions.Count == 0 && SectionStart().IsMatch(semantic))
                        {
                            documentHeaderTrimmed = true;
                            context.Clear();
                        }
                        context.Add(plain);
                    }
                    else body.Add(plain);
                }
                if (number is not null && !explanation)
                {
                    studentLines.Add(line);
                    foreach (Match marked in Highlight().Matches(line))
                    {
                        var markedText = marked.Groups[1].Value.Replace("<u>", "").Replace("</u>", "");
                        // A whole highlighted row may cover several choices; never silently take the first.
                        foreach (Match label in OptionStart().Matches(markedText))
                            AddCyan(number, label.Groups[1].Value, "Nhãn lựa chọn tô cyan: " + label.Groups[1].Value);
                        // Some Word runs end immediately after the label, before its following space.
                        if (markedText.Trim().Length == 2 && HighlightLabel().Match(markedText) is { Success: true } shortLabel)
                            AddCyan(number, shortLabel.Groups[1].Value, "Nhãn lựa chọn tô cyan: " + shortLabel.Groups[1].Value);
                    }
                }
            }
            Flush();
        }
        if (questions.Count is < 1 or > ExerciseRules.MaxQuestions)
            throw new InvalidDataException("Word import requires 1–200 explicitly numbered multiple-choice questions.");
        if (explicitAnswers.Keys.Concat(cyanAnswers.Keys).Any(n => !seen.Contains(n))) throw new InvalidDataException("Answer key refers to a missing question.");
        for (var i = 0; i < questions.Count; i++)
        {
            var q = questions[i];
            var n = q.Id[1..];
            explicitAnswers.TryGetValue(n, out var exp);
            cyanAnswers.TryGetValue(n, out var cyan);

            HashSet<string>? chosen = null;
            var hasConflict = false;

            if (exp is not null && exp.Count > 0)
            {
                if (cyan is not null && cyan.Count > 0 && !exp.SetEquals(cyan))
                {
                    hasConflict = true;
                }
                else
                {
                    chosen = exp;
                }
            }
            else if (cyan is not null && cyan.Count > 0)
            {
                if (cyan.Count > 1)
                {
                    hasConflict = true;
                }
                else
                {
                    chosen = cyan;
                }
            }

            var valid = !invalid.Contains(n) && !hasConflict && chosen is not null && chosen.Count >= 1 && chosen.All(val => q.Options.Any(o => o.Id == val));
            var note = evidence.TryGetValue(n, out var notes) ? string.Join("; ", notes.Distinct()) : "Không tìm thấy dấu hiệu đáp án được hỗ trợ.";
            if (invalid.Contains(n) || hasConflict || chosen is null || !valid)
                note = "CẢNH BÁO: đáp án mâu thuẫn/không hợp lệ. Giáo viên phải xác nhận lại. " + note;

            var kind = (chosen?.Count ?? 0) > 1 ? "MultipleChoice" : "SingleChoice";
            questions[i] = q with
            {
                Kind = kind,
                AcceptedAnswers = valid ? chosen!.OrderBy(v => v).ToArray() : [],
                SourceAnswerEvidence = note
            };
        }
        return new(questions, [], "");
    }
}
