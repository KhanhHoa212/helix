using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;

namespace Helix.Application.Features.QuestionCatalog;

/// <summary>
/// Puts back what an extraction model dropped from a numbered source question: the stem when only its label
/// ("Question 2:") was copied, and the options when some were left out ("A. x B. y" of four). The source block is the
/// line "Question N. stem" or the stem itself, followed by its option lines ("A. go" on its own line, or "A. go  B. goes"
/// on one line). Nothing is changed when the block cannot be found or the copy already matches it.
/// </summary>
public static partial class CatalogSourceRepair
{
    [GeneratedRegex(@"^\s*(?:question|câu|cau)\s*(\d{1,4})\s*[.:)]\s*(.*)$", RegexOptions.IgnoreCase)]
    private static partial Regex NumberedLine();

    [GeneratedRegex(@"^\s*(?:question|câu|cau)?\s*(\d{1,4})\s*[.:)]?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex LabelOnly();

    [GeneratedRegex(@"(?:^|\s)([A-H])\s*[.)]\s+", RegexOptions.CultureInvariant)]
    private static partial Regex OptionLabel();

    // Any numbered question line: "Question 6.", "Câu 6:", "6." (the start of the next block).
    [GeneratedRegex(@"^\s*(?:question|câu|cau)?\s*(\d{1,4})\s*[.:)]\s*\S", RegexOptions.IgnoreCase)]
    private static partial Regex AnyNumbered();

    [GeneratedRegex(@"^\s*(?:answer|key|correct answer|đáp\s*án|dap\s*an)\s*:\s*([A-H](?:\s*[,;/&]\s*[A-H])*)\s*\.?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex InlineAnswer();

    [GeneratedRegex(@"^\W*(?:answer\s*keys?|answers?|keys?|đáp\s*án|dap\s*an)\W*$", RegexOptions.IgnoreCase)]
    private static partial Regex KeyHeading();

    [GeneratedRegex(@"^\s*(\d{1,4})\s*[.):]\s*([A-H](?:\s*[,;/&]\s*[A-H])*)\s*$")]
    private static partial Regex KeyLine();

    public static CatalogGeneratedProposal Repair(CatalogGeneratedProposal proposal, IReadOnlyList<string> lines)
    {
        if (lines.Count == 0) return proposal;
        if (proposal.Question is not null)
        {
            var question = Repair(proposal.Question, lines, standalone: true);
            var (keyed, evidence) = KeyFromSource(question, lines);
            return keyed is null ? proposal with { Question = question } : proposal with { Question = keyed, AnswerEvidenceQuote = evidence };
        }
        if (proposal.Set is null) return proposal;
        // Inside a cloze set a label prompt ("Question 1:") names a blank of the passage and is kept as it is. Each question
        // takes the key the file gives for it, when it gives one.
        return proposal with { Set = proposal.Set with { Questions = proposal.Set.Questions.Select(q =>
        {
            var repaired = Repair(q, lines, standalone: false);
            return KeyFromSource(repaired, lines).Question ?? repaired;
        }).ToArray() } };
    }

    private static CatalogQuestionInput Repair(CatalogQuestionInput question, IReadOnlyList<string> lines, bool standalone)
    {
        var at = FindBlock(question.Prompt, lines, standalone, out var stem);
        if (at < 0) return question;
        var repaired = question;
        if (standalone && stem is { Length: > 3 } && LabelOnly().IsMatch(question.Prompt ?? "")) repaired = repaired with { Prompt = stem };
        var sourceOptions = OptionsAfter(lines, at);
        if (sourceOptions.Count >= 2 && !SameOptions(question.Options, sourceOptions))
        {
            var correct = question.Options.Where(o => o.IsCorrect).Select(o => (o.OptionKey ?? "").Trim().ToUpperInvariant()).ToHashSet();
            repaired = repaired with
            {
                Options = sourceOptions.Select((o, index) => new CatalogOptionInput(o.Key, o.Text, index, correct.Contains(o.Key))).ToArray()
            };
        }
        return repaired;
    }

    /// <summary>
    /// The key the file itself gives for a numbered question: an "Answer: B" line inside its block, or its line in an answer
    /// key at the end ("6. B"). Returned with that exact line as evidence; null when the file gives none or it names
    /// options the question does not have.
    /// </summary>
    private static (CatalogQuestionInput? Question, string? Evidence) KeyFromSource(CatalogQuestionInput question, IReadOnlyList<string> lines)
    {
        var at = FindBlock(question.Prompt, lines, standalone: true, out _);
        if (at < 0) return (null, null);
        var keyStart = -1;
        for (var i = lines.Count - 1; i >= lines.Count / 2 && i >= 0; i--)
            if (KeyHeading().IsMatch(lines[i])) { keyStart = i; break; }
        string? evidence = null; string? letters = null;
        for (var i = at + 1; i < lines.Count && (keyStart < 0 || i < keyStart); i++)
        {
            if ((AnyNumbered().IsMatch(lines[i]) || LabelOnly().IsMatch(lines[i])) && !OptionLabel().IsMatch(lines[i])) break;
            var inline = InlineAnswer().Match(lines[i]);
            if (inline.Success) { evidence = lines[i].Trim(); letters = inline.Groups[1].Value; break; }
        }
        // The question's number: "Question 6. stem", "6. stem" or a bare cloze label "Question 6:".
        var number = QuestionNumber().Match(lines[at]);
        if (letters is null && keyStart >= 0 && number.Success)
        {
            for (var i = keyStart + 1; i < lines.Count; i++)
            {
                var line = KeyLine().Match(lines[i]);
                if (!line.Success || line.Groups[1].Value != number.Groups[1].Value) continue;
                evidence = lines[i].Trim(); letters = line.Groups[2].Value; break;
            }
        }
        if (letters is null) return (null, null);
        var keys = Regex.Matches(letters.ToUpperInvariant(), "[A-H]").Select(m => m.Value).ToHashSet();
        var optionKeys = question.Options.Select(o => (o.OptionKey ?? "").Trim().ToUpperInvariant()).ToHashSet();
        if (keys.Count == 0 || !keys.IsSubsetOf(optionKeys)) return (null, null);
        return (question with
        {
            Type = keys.Count > 1 ? Helix.Domain.Enums.QuestionType.MultipleChoice : Helix.Domain.Enums.QuestionType.SingleChoice,
            Options = question.Options.Select(o => o with { IsCorrect = keys.Contains((o.OptionKey ?? "").Trim().ToUpperInvariant()) }).ToArray()
        }, evidence);
    }

    /// <summary>
    /// True when a single extracted question has choices the source never gave it: its block is found, has no option lines
    /// and no "(A) ... (B)" marks, and the choices are not True/False (the one shape the extraction may add).
    /// </summary>
    public static bool HasInventedOptions(CatalogQuestionInput question, IReadOnlyList<string> lines)
    {
        if (lines.Count == 0 || LabelOnly().IsMatch(question.Prompt ?? "")) return false;
        var trueFalse = question.Options.Length == 2 && question.Options
            .Select(o => (o.Content ?? "").Trim().ToLowerInvariant()).OrderBy(x => x).SequenceEqual(["false", "true"]);
        if (trueFalse) return false;
        var at = FindBlock(question.Prompt, lines, standalone: true, out _);
        if (at < 0) return false;
        return OptionsAfter(lines, at).Count == 0 && !(lines[at].Contains("(A)") && lines[at].Contains("(B)"));
    }

    /// <summary>True when the file gives a key for this question and the question marks exactly those options.</summary>
    public static bool KeyMatchesSource(CatalogQuestionInput question, IReadOnlyList<string> lines)
    {
        if (lines.Count == 0) return false;
        var (keyed, _) = KeyFromSource(question, lines);
        if (keyed is null) return false;
        var marked = question.Options.Where(o => o.IsCorrect).Select(o => o.OptionKey).ToHashSet();
        return marked.Count > 0 && marked.SetEquals(keyed.Options.Where(o => o.IsCorrect).Select(o => o.OptionKey));
    }

    [GeneratedRegex(@"\((\d{1,3})\)")]
    private static partial Regex BlankNumber();

    [GeneratedRegex(@"^\s*(?:question|câu|cau)?\s*(\d{1,4})\s*[.:)]", RegexOptions.IgnoreCase)]
    private static partial Regex QuestionNumber();

    /// <summary>
    /// Blanks of a cloze passage that came back as loose questions labelled "Question 1:" (no sentence of their own in the
    /// file) are useless without the passage: they are put together in one reading set whose passage is the source text
    /// holding their numbered blanks "(1) ____". Anything else is returned unchanged.
    /// </summary>
    public static IReadOnlyList<CatalogGeneratedProposal> GroupClozeBlanks(IReadOnlyList<CatalogGeneratedProposal> proposals,
        IReadOnlyList<string> lines, CatalogLookupDto lookups)
    {
        var reading = lookups.Skills.FirstOrDefault(s => s.SkillCode == "Reading");
        if (reading is null || lines.Count == 0) return proposals;
        string? Number(CatalogGeneratedProposal p)
        {
            if (p.Question is null) return null;
            var label = LabelOnly().Match(p.Question.Prompt ?? "");
            if (!label.Success) return null;
            var at = FindBlock(p.Question.Prompt, lines, standalone: true, out var stem);
            return at >= 0 && string.IsNullOrWhiteSpace(stem) ? label.Groups[1].Value : null;
        }
        var blanks = proposals.Select(p => (Proposal: p, Number: Number(p))).Where(x => x.Number is not null).ToArray();
        if (blanks.Length < 2) return proposals;
        var numbers = blanks.Select(b => b.Number!).ToHashSet();
        var passage = lines.Where(l => BlankNumber().Matches(l).Any(m => numbers.Contains(m.Groups[1].Value))).Select(l => l.Trim()).Distinct().ToArray();
        if (passage.Length == 0) return proposals;
        var first = blanks[0].Proposal;
        var set = new CatalogGeneratedProposal(first.Id, "questionSet", null, new CatalogSetInput
        {
            Title = "Reading", SkillCode = "Reading", SkillAreaId = reading.SkillAreaId,
            Stimulus = new("Reading", "Reading", string.Join("\n", passage), null, null, null, 2),
            Questions = blanks.Select(b => b.Proposal.Question! with { SkillCode = "Reading", SkillAreaId = reading.SkillAreaId }).ToArray()
        }, first.References, blanks.SelectMany(b => b.Proposal.Warnings).Distinct().ToArray(), null);
        var grouped = new List<CatalogGeneratedProposal>();
        var added = false;
        foreach (var proposal in proposals)
        {
            if (!blanks.Any(b => ReferenceEquals(b.Proposal, proposal))) { grouped.Add(proposal); continue; }
            if (!added) { grouped.Add(set); added = true; }
        }
        return grouped;
    }

    public sealed record ChoiceBlock(int Start, int End, string Stem);

    /// <summary>
    /// Numbered choice questions of the source: a numbered line followed by option lines (or with "(A) ... (B)" marks in
    /// it). End is exclusive and stops at the next numbered line, a heading or the answer key.
    /// </summary>
    public static IReadOnlyList<ChoiceBlock> ChoiceBlocks(IReadOnlyList<string> lines)
    {
        var blocks = new List<ChoiceBlock>();
        for (var i = 0; i < lines.Count; i++)
        {
            var numbered = AnyNumbered().Match(lines[i]);
            if (!numbered.Success || OptionLabel().IsMatch(lines[i].TrimStart()[..Math.Min(3, lines[i].TrimStart().Length)] + " ")) continue;
            var end = i + 1;
            while (end < lines.Count && !AnyNumbered().IsMatch(lines[end]) && !KeyHeading().IsMatch(lines[end])
                && !NumberedLine().IsMatch(lines[end]) && !lines[end].TrimStart().StartsWith("part", StringComparison.OrdinalIgnoreCase)
                && !lines[end].TrimStart().StartsWith("phần", StringComparison.OrdinalIgnoreCase)) end++;
            var hasOptions = OptionsAfter(lines, i).Count >= 2 || lines[i].Contains("(A)") && lines[i].Contains("(B)");
            if (!hasOptions) continue;
            var stem = Regex.Replace(lines[i], @"^\s*(?:question|câu|cau)?\s*\d{1,4}\s*[.:)]\s*", "", RegexOptions.IgnoreCase).Trim();
            blocks.Add(new(i, end, stem));
        }
        return blocks;
    }

    /// <summary>The answer-key line for a numbered block, when the file has an answer key at the end.</summary>
    public static string? KeyLineFor(IReadOnlyList<string> lines, ChoiceBlock block)
    {
        var number = AnyNumbered().Match(lines[block.Start]);
        if (!number.Success) return null;
        for (var i = lines.Count - 1; i >= lines.Count / 2 && i >= 0; i--)
        {
            if (!KeyHeading().IsMatch(lines[i])) continue;
            for (var k = i + 1; k < lines.Count; k++)
            {
                var line = KeyLine().Match(lines[k]);
                if (line.Success && line.Groups[1].Value == number.Groups[1].Value) return lines[k];
            }
            return null;
        }
        return null;
    }

    // The line holding this question: "Question N. ..." for a label prompt, otherwise the line that contains the stem.
    private static int FindBlock(string? prompt, IReadOnlyList<string> lines, bool standalone, out string? stem)
    {
        stem = null;
        var label = LabelOnly().Match(prompt ?? "");
        if (label.Success)
        {
            for (var i = 0; i < lines.Count; i++)
            {
                var numbered = NumberedLine().Match(lines[i]);
                if (!numbered.Success || numbered.Groups[1].Value != label.Groups[1].Value) continue;
                stem = numbered.Groups[2].Value.Trim();
                return i;
            }
            return -1;
        }
        var key = CatalogEvidenceText.PromptKey(prompt);
        if (key.Length < 12) return -1;
        var probe = key[..Math.Min(40, key.Length)];
        var found = -1;
        for (var i = 0; i < lines.Count; i++)
        {
            if (!CatalogEvidenceText.PromptKey(lines[i]).Contains(probe, StringComparison.Ordinal)) continue;
            if (found >= 0) return -1; // the same wording twice: not sure which block it is
            found = i;
        }
        return found;
    }

    private static List<(string Key, string Text)> OptionsAfter(IReadOnlyList<string> lines, int at)
    {
        var options = new List<(string Key, string Text)>();
        for (var i = at + 1; i < lines.Count && i <= at + 10; i++)
        {
            var line = lines[i].Trim();
            if (line.Length == 0) continue;
            var labels = OptionLabel().Matches(line);
            if (labels.Count == 0 || labels[0].Index > 1) break;
            for (var k = 0; k < labels.Count; k++)
            {
                var start = labels[k].Index + labels[k].Length;
                var end = k + 1 < labels.Count ? labels[k + 1].Index : line.Length;
                var text = line[start..end].Trim();
                if (text.Length > 0) options.Add((labels[k].Groups[1].Value, text));
            }
        }
        // Only a clean run A, B, C... counts as the source's options.
        for (var k = 0; k < options.Count; k++)
            if (options[k].Key != ((char)('A' + k)).ToString()) return [];
        return options;
    }

    private static bool SameOptions(IReadOnlyList<CatalogOptionInput> copied, IReadOnlyList<(string Key, string Text)> source) =>
        copied.Count == source.Count && copied.Zip(source).All(pair =>
            CatalogEvidenceText.PromptKey(pair.First.Content) == CatalogEvidenceText.PromptKey(pair.Second.Text));
}
