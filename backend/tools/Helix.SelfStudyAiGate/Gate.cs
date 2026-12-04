using System.Text.Json;
using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;

namespace Helix.SelfStudyAiGate;

public sealed record Option(string Key, string Content);

public sealed record Finding(string Code, string? Evidence);

/// <summary>One written question and everything the gate found. Serialized as it is into candidates.jsonl.</summary>
public sealed class Candidate
{
    public long Id { get; init; }
    public string Skill { get; init; } = "";
    public string Level { get; init; } = "";
    public int Batch { get; init; }
    public string Prompt { get; init; } = "";
    public List<Option> Options { get; init; } = [];
    public string? CorrectKey { get; init; }
    public string Label { get; init; } = "";
    public string RationaleVi { get; init; } = "";
    public string CommonMistakeVi { get; init; } = "";
    /// <summary>Where the writer had put the right answer, before the options were shuffled (0 to 3).</summary>
    public int WriterAnswerPosition { get; init; }
    public List<string> Rejections { get; } = [];
    public List<Finding> Findings { get; } = [];
    /// <summary>Only reported: the plan rejects near copies of placement questions, not of self-study ones.</summary>
    public bool NearSelfStudyBank { get; set; }
    public bool Passed => Rejections.Count == 0;

    public void Reject(IEnumerable<string> reasons) => Rejections.AddRange(reasons);

    public static Candidate From(long id, string skill, string level, int batch, WrittenQuestion written, Random random)
    {
        var texts = (written.Options ?? []).Select(o => (o ?? "").Trim()).ToList();
        var matches = texts.Select((text, index) => (text, index))
            .Where(x => QuestionContentPolicyText.Same(x.text, written.CorrectAnswer)).ToList();
        var order = Enumerable.Range(0, texts.Count).OrderBy(_ => random.Next()).ToList();
        var options = order.Select((from, to) => new Option(((char)('A' + to)).ToString(), texts[from])).ToList();
        var correct = matches.Count == 1 ? options[order.IndexOf(matches[0].index)].Key : null;
        return new Candidate
        {
            Id = id, Skill = skill, Level = level, Batch = batch,
            Prompt = (written.Prompt ?? "").Trim(), Options = options, CorrectKey = correct,
            Label = (written.Label ?? "").Trim(), RationaleVi = (written.RationaleVi ?? "").Trim(),
            CommonMistakeVi = (written.CommonMistakeVi ?? "").Trim(),
            WriterAnswerPosition = matches.Count == 1 ? matches[0].index : -1,
        };
    }

    public string Fingerprint() => CatalogWorkflowPolicy.Fingerprint(Prompt, Options.Select(o => o.Content));

    public string ExplanationJson() => JsonSerializer.Serialize(new
    {
        rationale = RationaleVi,
        commonMistakeNote = CommonMistakeVi,
    });

    public CatalogReviewQuestion ForReview() => new(Id, Prompt, Skill, Level,
        Options.Select(o => new CatalogReviewOption(o.Key, o.Content)).ToList(), [CorrectKey!], RationaleVi, null);
}

public static class QuestionContentPolicyText
{
    public static bool Same(string? left, string? right) =>
        CatalogWorkflowPolicy.Normalize(left) == CatalogWorkflowPolicy.Normalize(right) && !string.IsNullOrWhiteSpace(left);
}

/// <summary>The gate of section 4.4: shape, then duplicates (in <see cref="Bank"/>), then the catalog's AI reviewer.</summary>
public static partial class Gate
{
    private static readonly string[] Levels = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"];

    private static readonly HashSet<string> RejectingCodes =
    [
        "AI_AMBIGUOUS_QUESTION", "AI_ANSWER_DISAGREEMENT", "AI_EXPLANATION_UNSUPPORTED", "AI_CLASSIFICATION_MISMATCH",
    ];

    public static IEnumerable<string> Structure(Candidate candidate)
    {
        if (candidate.Prompt.Length == 0) yield return "shape: no prompt";
        if (candidate.Options.Count != 4) yield return "shape: not four options";
        if (candidate.Options.Any(o => o.Content.Length == 0)) yield return "shape: an empty option";
        if (candidate.Options.Select(o => CatalogWorkflowPolicy.Normalize(o.Content)).Distinct().Count() != candidate.Options.Count)
            yield return "shape: two options are the same";
        if (candidate.CorrectKey is null) yield return "shape: the correct answer is not exactly one of the options";
        if (candidate.Label.Length is 0 or > 60) yield return "shape: no label, or a label that is too long";
        if (VietnameseLetters().Count(candidate.RationaleVi) < 3) yield return "shape: no Vietnamese explanation";
        if (OptionLetter().IsMatch(candidate.RationaleVi) || OptionLetter().IsMatch(candidate.CommonMistakeVi))
            yield return "shape: the explanation names an option by its letter";
        if (candidate.Options.Count == 4 && candidate.CorrectKey is not null)
        {
            // The same check a coordinator's approval runs, on the version stage 2 would save.
            var version = new QuestionContentVersion
            {
                Prompt = candidate.Prompt, SkillAreaId = 1, MaxPoints = 1, TargetCefr = candidate.Level, Type = "SingleChoice",
                ExplanationJson = candidate.ExplanationJson(), OriginKind = "AI", ContentJobId = 1,
                Options = candidate.Options.Select((o, i) => new QuestionVersionOption
                {
                    OptionKey = o.Key, Content = o.Content, DisplayOrder = i + 1, IsCorrect = o.Key == candidate.CorrectKey,
                }).ToList(),
            };
            foreach (var error in QuestionContentPolicy.PublicationErrors(version)) yield return "publication rule: " + error;
        }
    }

    public static bool IsAbout(CatalogQualityFinding finding, long id) =>
        finding.Field == $"questions.{id}" || finding.Field?.StartsWith($"questions.{id}.", StringComparison.Ordinal) == true;

    public static void Judge(Candidate candidate, IReadOnlyList<CatalogQualityFinding> findings)
    {
        foreach (var finding in findings.Where(f => IsAbout(f, candidate.Id)))
        {
            candidate.Findings.Add(new(finding.Code, finding.Evidence));
            if (RejectingCodes.Contains(finding.Code)) candidate.Reject([$"checker: {finding.Code}"]);
            else if (finding.Code == "AI_LEVEL_DIFFERENCE")
            {
                var suggested = Array.IndexOf(Levels, Level(finding.Evidence));
                if (suggested < 0) candidate.Reject(["checker: unreadable level suggestion"]);
                else if (Math.Abs(suggested - Array.IndexOf(Levels, candidate.Level)) >= 2)
                    candidate.Reject(["checker: level differs by two steps or more"]);
            }
            else candidate.Reject([$"checker: unknown code {finding.Code}"]);
        }
    }

    private static string Level(string? text) => (text ?? "").Trim().Replace("-", "").Replace(" ", "").ToUpperInvariant() switch
    {
        "PREA1" => "PreA1",
        var other => other,
    };

    [GeneratedRegex("[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]", RegexOptions.IgnoreCase)]
    private static partial Regex VietnameseLetters();

    // The words may be in any case; the letter only as a capital, so that "answer a question" is not caught.
    [GeneratedRegex(@"(?i:đáp án|phương án|lựa chọn|option|answer)\s+(?i:đúng\s+)?(?i:là\s+)?\(?[A-D]\)?(?![\p{L}\p{N}'])")]
    private static partial Regex OptionLetter();
}
