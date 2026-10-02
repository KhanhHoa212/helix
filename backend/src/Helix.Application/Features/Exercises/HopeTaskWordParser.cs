using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Features.Exercises;

/// <summary>
/// The five TASK / KEY Hope grade-12 worksheet family. It only emits questions
/// when every option row and key can be mapped without guessing.
/// </summary>
public static partial class HopeTaskWordParser
{
    // XML cannot contain these control characters, so the reader can safely use
    // them to retain physical table rows and cell boundaries inside private pages.
    public const string TableStart = "\u001eTABLE";
    public const string TableEnd = "\u001eEND";
    public const string TableRow = "\u001eROW";
    public const string CellSeparator = "\u001f";
    public const string CellLineSeparator = "\u001d";

    [GeneratedRegex(@"^TASK\s+([1-5])\s*[.:]?\s*(.*)$", RegexOptions.IgnoreCase)]
    private static partial Regex TaskHeading();
    [GeneratedRegex(@"^Task\s+([1-5])\s*[.:]?\s*([A-D])?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex KeyTaskHeading();
    [GeneratedRegex(@"(\d{1,2})\s*[.)]\s*([A-D])(?=\d|\s|$)", RegexOptions.IgnoreCase)]
    private static partial Regex NumberedKey();
    [GeneratedRegex(@"([A-D])\.\s*", RegexOptions.IgnoreCase)]
    private static partial Regex ChoiceLabel();
    [GeneratedRegex(@"^([1-9]\d?)\s*[.)]\s*(.*)$")]
    private static partial Regex NumberedQuestion();
    [GeneratedRegex(@"\(\s*([1-9]\d?)\s*\)\s*_{2,}")]
    private static partial Regex NumberedBlank();

    public static bool IsTaskHeading(string text) => TaskHeading().IsMatch(text.Trim());

    public static string ReadableSource(string text) => text
        .Replace(TableStart + "\n", "", StringComparison.Ordinal)
        .Replace(TableEnd, "", StringComparison.Ordinal)
        .Replace(TableRow, "", StringComparison.Ordinal)
        .Replace(CellSeparator, "  |  ", StringComparison.Ordinal)
        .Replace(CellLineSeparator, "\n", StringComparison.Ordinal);

    public static ExerciseDraftDto Suggest(IReadOnlyList<ExtractedExercisePage> pages)
    {
        if (pages.Count != 6 || pages.Any(p => p.Method != "docx-hope-task"))
            throw new WordExerciseFormatException("This Hope TASK document needs five tasks and one answer key.");
        var keys = ReadKeys(pages[5].Text);
        var questions = new List<ExerciseQuestionDto>();
        for (var task = 1; task <= 5; task++)
        {
            var lines = pages[task - 1].Text.Split('\n', StringSplitOptions.RemoveEmptyEntries);
            var heading = Array.FindIndex(lines, IsTaskHeading);
            if (heading < 0 || TaskHeading().Match(lines[heading]).Groups[1].Value != task.ToString())
                throw new WordExerciseFormatException($"Task {task} heading is missing or out of order.");
            var blocks = ReadBlocks(lines[(heading + 1)..]);
            List<Item> items;
            try
            {
                items = task switch
                {
                    1 or 2 => ReadBlankTask(blocks),
                    3 or 4 => ReadOrderTask(blocks),
                    _ => ReadReadingTask(blocks)
                };
            }
            catch (WordExerciseFormatException error)
            {
                throw new WordExerciseFormatException($"Task {task}: {error.Message}");
            }
            if (items.Count != keys[task].Count)
                throw new WordExerciseFormatException($"Task {task}: source questions and answer key have different counts.");
            for (var i = 0; i < items.Count; i++)
            {
                var item = items[i];
                var index = i + 1;
                if (item.Options.Length != 4 || item.Options.Any(string.IsNullOrWhiteSpace) ||
                    item.Context.Length > 30000 || item.Prompt.Length > 9900)
                    throw new WordExerciseFormatException($"Task {task}, item {index}: incomplete or oversized content.");
                if (!keys[task].TryGetValue(index, out var key))
                    throw new WordExerciseFormatException($"Task {task}, item {index}: answer key is missing.");
                questions.Add(new($"t{task}q{index}", "SingleChoice", item.Prompt, item.Context,
                    item.Options.Select((value, option) => new ExerciseOptionDto(((char)('A' + option)).ToString(), value)).ToArray(),
                    [key], 1, task, false, SourceAnswerEvidence: $"Task {task}, item {index}: {key} in the private KEY section."));
            }
        }
        if (questions.Count > ExerciseRules.MaxQuestions)
            throw new WordExerciseFormatException("The source has too many questions.");
        return new(questions, [], "");
    }

    private sealed record Item(string Prompt, string Context, string[] Options);
    private abstract record Block;
    private sealed record Line(string Value) : Block;
    private sealed record Table(IReadOnlyList<string[]> Rows) : Block;

    private static List<Block> ReadBlocks(string[] lines)
    {
        var blocks = new List<Block>();
        for (var i = 0; i < lines.Length; i++)
        {
            if (lines[i] == TableStart)
            {
                var rows = new List<string[]>();
                while (++i < lines.Length && lines[i] != TableEnd)
                {
                    if (!lines[i].StartsWith(TableRow, StringComparison.Ordinal))
                        throw new WordExerciseFormatException("Broken Word table row.");
                    rows.Add(lines[i][TableRow.Length..].Split(CellSeparator)
                        .Select(s => s.Replace(CellLineSeparator, "\n", StringComparison.Ordinal).Trim()).ToArray());
                }
                if (i == lines.Length || rows.Count == 0) throw new WordExerciseFormatException("Broken Word table.");
                blocks.Add(new Table(rows));
            }
            else if (lines[i].StartsWith("\u001e", StringComparison.Ordinal))
                throw new WordExerciseFormatException("Broken Word table marker.");
            else blocks.Add(new Line(lines[i].Trim()));
        }
        return blocks;
    }

    private static Dictionary<int, Dictionary<int, string>> ReadKeys(string text)
    {
        var keys = Enumerable.Range(1, 5).ToDictionary(n => n, _ => new Dictionary<int, string>());
        var task = 0;
        var seen = new HashSet<int>();
        void AddKey(int taskNumber, int questionNumber, string answer)
        {
            if (!keys[taskNumber].TryAdd(questionNumber, answer.ToUpperInvariant()))
                throw new WordExerciseFormatException($"Task {taskNumber}: duplicate answer number.");
        }
        foreach (var line in text.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(s => s.Trim()))
        {
            var heading = KeyTaskHeading().Match(line);
            if (heading.Success)
            {
                task = int.Parse(heading.Groups[1].Value);
                if (!seen.Add(task)) throw new WordExerciseFormatException("Duplicate TASK in answer key.");
                if (heading.Groups[2].Success) AddKey(task, 1, heading.Groups[2].Value);
                continue;
            }
            if (task == 0) throw new WordExerciseFormatException("Answer key has no TASK heading.");
            if (task is 3 or 4 && Regex.IsMatch(line, "^[A-D]$", RegexOptions.IgnoreCase))
            {
                AddKey(task, 1, line);
                continue;
            }
            var matches = NumberedKey().Matches(line);
            if (matches.Count == 0 || NumberedKey().Replace(line, "").Trim().Length != 0)
                throw new WordExerciseFormatException($"Task {task}: malformed answer key.");
            foreach (Match match in matches)
                AddKey(task, int.Parse(match.Groups[1].Value), match.Groups[2].Value);
        }
        if (seen.Count != 5 || keys.Values.Any(value => value.Count == 0))
            throw new WordExerciseFormatException("Answer key must cover all five TASK sections.");
        return keys;
    }

    private static List<Item> ReadBlankTask(IReadOnlyList<Block> blocks)
    {
        var context = new List<string>();
        var optionRows = new List<string[]>();
        var choiceLines = new List<string>();
        var foundOptions = false;
        foreach (var block in blocks)
        {
            if (block is Table table && table.Rows.All(row => row.Length == 5 && row[0].Length == 0))
            {
                if (foundOptions) throw new WordExerciseFormatException("Duplicate blank-choice table.");
                optionRows.AddRange(table.Rows.Select(row => row[1..]));
                foundOptions = true;
            }
            else if (block is Table passage)
            {
                if (foundOptions) throw new WordExerciseFormatException("Content appears after blank choices.");
                context.AddRange(passage.Rows.Select(row => string.Join(" · ", row.Where(s => s.Length > 0))));
            }
            else if (block is Line line)
            {
                if (!foundOptions && (NumberedQuestion().IsMatch(line.Value) || line.Value.StartsWith("A.", StringComparison.OrdinalIgnoreCase)))
                    foundOptions = true;
                if (foundOptions) choiceLines.Add(line.Value);
                else context.Add(line.Value);
            }
        }
        if (optionRows.Count > 0 && choiceLines.Count > 0)
            throw new WordExerciseFormatException("Unmapped content appears after blank-choice table.");
        if (optionRows.Count == 0) optionRows = choiceLines.Any(line => NumberedQuestion().IsMatch(line))
            ? ReadNumberedOptions(choiceLines, 5) : ReadUnnumberedOptions(choiceLines, 5);
        var passageText = string.Join("\n", context);
        var blanks = NumberedBlank().Matches(passageText).Select(m => int.Parse(m.Groups[1].Value)).ToArray();
        if (optionRows.Count != 5 || !blanks.SequenceEqual(Enumerable.Range(1, 5)))
            throw new WordExerciseFormatException("Blank TASK needs five marked blanks and five option rows.");
        return optionRows.Select((row, i) => new Item($"Choose the answer for blank ({i + 1}).", passageText, row)).ToList();
    }

    private static List<Item> ReadOrderTask(IReadOnlyList<Block> blocks)
    {
        if (blocks.Any(block => block is Table)) throw new WordExerciseFormatException("Unexpected table in ordering TASK.");
        var lines = blocks.Cast<Line>().Select(block => block.Value).Where(s => s.Length > 0).ToArray();
        if (lines.Length < 5) throw new WordExerciseFormatException("Ordering TASK has too few lines.");
        var options = StripOrderedLabels(lines[^4..]);
        if (options.Any(line => !Regex.IsMatch(line, @"^[a-zA-Z](?:\s*[-–]\s*[a-zA-Z]){2,}$")))
            throw new WordExerciseFormatException("Ordering TASK needs four clear sequence choices.");
        var statements = lines[..^4];
        if (statements.Length > 26) throw new WordExerciseFormatException("Too many ordering statements.");
        var context = string.Join("\n", statements.Select((line, i) => Regex.IsMatch(line, @"^[a-z]\.\s", RegexOptions.IgnoreCase)
            ? line : $"{(char)('a' + i)}. {line}"));
        return [new Item("Choose the correct order.", context, options)];
    }

    private static List<Item> ReadReadingTask(IReadOnlyList<Block> blocks)
    {
        var context = new List<string>();
        var items = new List<Item>();
        var prompt = new List<string>();
        var answerCells = new List<string>();
        var sawQuestion = false;
        foreach (var block in blocks)
        {
            if (block is Line line)
            {
                var question = NumberedQuestion().Match(line.Value);
                if (question.Success)
                {
                    if (sawQuestion) AddQuestion();
                    sawQuestion = true;
                    prompt.Add(question.Groups[2].Value);
                }
                else if (sawQuestion) answerCells.Add(line.Value);
                else context.Add(line.Value);
            }
            else if (block is Table table)
            {
                foreach (var row in table.Rows)
                {
                    if (row.Length == 1)
                    {
                        if (sawQuestion && answerCells.Count == 0)
                            throw new WordExerciseFormatException("Reading TASK question has no choices.");
                        if (answerCells.Count > 0) AddQuestion();
                        sawQuestion = true;
                        var inline = ChoiceLabel().Matches(row[0]);
                        if (inline.Count == 4 && inline.Select(match => match.Groups[1].Value.ToUpperInvariant()).SequenceEqual(["A", "B", "C", "D"]))
                        {
                            prompt.Add(row[0][..inline[0].Index].Trim());
                            answerCells.AddRange(SplitChoices([row[0][inline[0].Index..]]));
                        }
                        else prompt.Add(row[0]);
                    }
                    else if (sawQuestion) answerCells.AddRange(row);
                    else throw new WordExerciseFormatException("Reading options appear before a question.");
                }
            }
        }
        if (sawQuestion) AddQuestion();
        return items;

        void AddQuestion()
        {
            var options = answerCells.Count == 4 ? StripOrderedLabels(answerCells) : SplitChoices(answerCells);
            if (options.Length != 4 || prompt.Count == 0)
                throw new WordExerciseFormatException("Reading TASK has an incomplete question or choices.");
            items.Add(new Item(string.Join("\n", prompt), string.Join("\n", context), options));
            prompt.Clear();
            answerCells.Clear();
        }
    }

    private static List<string[]> ReadNumberedOptions(IReadOnlyList<string> lines, int count)
    {
        var rows = new List<string[]>();
        var current = new List<string>();
        for (var i = 0; i < lines.Count; i++)
        {
            var numbered = NumberedQuestion().Match(lines[i]);
            var value = numbered.Success ? numbered.Groups[2].Value : lines[i];
            if (numbered.Success && current.Count > 0)
            {
                rows.Add(SplitChoices(current));
                current.Clear();
            }
            current.Add(value);
        }
        if (current.Count > 0) rows.Add(SplitChoices(current));
        if (rows.Count != count || rows.Any(row => row.Length != 4))
            throw new WordExerciseFormatException("Blank TASK option numbering is incomplete.");
        return rows;
    }

    private static List<string[]> ReadUnnumberedOptions(IReadOnlyList<string> lines, int count)
    {
        var rows = new List<string[]>();
        var current = new List<string>();
        foreach (var line in lines)
        {
            if (line.StartsWith("A.", StringComparison.OrdinalIgnoreCase) && current.Count > 0)
            {
                rows.Add(SplitChoices(current));
                current.Clear();
            }
            current.Add(line);
        }
        if (current.Count > 0) rows.Add(SplitChoices(current));
        if (rows.Count != count || rows.Any(row => row.Length != 4))
            throw new WordExerciseFormatException("Blank TASK option grouping is incomplete.");
        return rows;
    }

    private static string[] SplitChoices(IReadOnlyList<string> lines)
    {
        var text = string.Join("\n", lines);
        var labels = ChoiceLabel().Matches(text);
        if (labels.Count != 4 || !labels.Select(match => match.Groups[1].Value.ToUpperInvariant()).SequenceEqual(["A", "B", "C", "D"]))
            return [];
        return labels.Select((match, i) => text[(match.Index + match.Length)..(i + 1 < labels.Count ? labels[i + 1].Index : text.Length)].Trim()).ToArray();
    }

    private static string[] StripOrderedLabels(IReadOnlyList<string> choices)
    {
        var labels = choices.Select(choice => Regex.Match(choice, @"^([A-D])[.)]\s*", RegexOptions.IgnoreCase)).ToArray();
        if (labels.Any(label => label.Success) &&
            !labels.Select(label => label.Success ? label.Groups[1].Value.ToUpperInvariant() : "")
                .SequenceEqual(["A", "B", "C", "D"]))
            throw new WordExerciseFormatException("Choice labels must be A-D in source order.");
        return choices.Select((choice, index) => labels[index].Success ? choice[labels[index].Length..] : choice).ToArray();
    }
}
