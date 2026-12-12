using System.Text.Json;
using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.QuestionCatalog;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;

namespace Helix.Application.Features.SelfStudy.Ai;

public sealed record AiOption(string Key, string Content);

/// <summary>One written question on its way through the gate. It passes only with no rejection at all.</summary>
public sealed class AiCandidate
{
    /// <summary>Its number within the job, from 1. The reviewer refers to it by this.</summary>
    public required long Number { get; init; }
    public required string Skill { get; init; }
    public required string Level { get; init; }
    public required string Prompt { get; init; }
    /// <summary>In the order the student will see them, keyed A to D.</summary>
    public required IReadOnlyList<AiOption> Options { get; init; }
    /// <summary>The key of the one option equal to the writer's answer, or null when none or several are.</summary>
    public string? CorrectKey { get; init; }
    public required string Label { get; init; }
    public required string RationaleVi { get; init; }
    public required string CommonMistakeVi { get; init; }

    public List<string> Rejections { get; } = [];
    /// <summary>What the reviewer said about it, kept with the gate record for a coordinator to read.</summary>
    public List<CatalogQualityFinding> Findings { get; } = [];
    public bool Passed => Rejections.Count == 0;

    public void Reject(string reason) => Rejections.Add(reason);

    public string Fingerprint() => CatalogWorkflowPolicy.Fingerprint(Prompt, Options.Select(o => o.Content));

    public CatalogExplanation Explanation() =>
        new(RationaleVi, null, string.IsNullOrWhiteSpace(CommonMistakeVi) ? null : CommonMistakeVi);

    public CatalogReviewQuestion ForReview() => new(Number, Prompt, Skill, Level,
        Options.Select(o => new CatalogReviewOption(o.Key, o.Content)).ToList(), CorrectKey is null ? [] : [CorrectKey],
        RationaleVi, null);
}

/// <summary>
/// The checks a written question must pass before a student may see it, in order: its shape, duplicates, the catalog's own AI
/// reviewer, then a judge that reads every option in the blank without knowing the answer. Pure: the AI calls happen elsewhere.
/// </summary>
public static partial class SelfStudyAiGate
{
    public const int OptionCount = 4;
    public const int MaxLabelLength = 60;

    /// <summary>The reviewer codes that reject a question. Any other code it may add later rejects too, until it is known.</summary>
    private static readonly HashSet<string> RejectingCodes =
    [
        "AI_AMBIGUOUS_QUESTION", "AI_ANSWER_DISAGREEMENT", "AI_EXPLANATION_UNSUPPORTED", "AI_CLASSIFICATION_MISMATCH",
    ];

    /// <summary>
    /// Turns what the writer returned into candidates. The options are shuffled first: the writer put its answer first 69 times
    /// out of 100 in the trial, and never last.
    /// </summary>
    public static List<AiCandidate> Candidates(string skill, string level, IEnumerable<SelfStudyWrittenQuestion> written, Random random)
    {
        var candidates = new List<AiCandidate>();
        foreach (var question in written)
        {
            var texts = (question?.Options ?? []).Select(o => (o ?? "").Trim()).ToList();
            var order = Enumerable.Range(0, texts.Count).OrderBy(_ => random.Next()).ToList();
            var options = order.Select((from, to) => new AiOption(((char)('A' + to)).ToString(), texts[from])).ToList();
            var matches = options.Where(o => Same(o.Content, question?.CorrectAnswer)).ToList();
            candidates.Add(new AiCandidate
            {
                Number = candidates.Count + 1,
                Skill = skill,
                Level = level,
                // As the catalog saves it, so the fingerprint checked here is the one stored.
                Prompt = CatalogPromptText.StripQuestionNumber((question?.Prompt ?? "").Trim()).Trim(),
                Options = options,
                CorrectKey = matches.Count == 1 ? matches[0].Key : null,
                Label = (question?.Label ?? "").Trim(),
                RationaleVi = (question?.RationaleVi ?? "").Trim(),
                CommonMistakeVi = (question?.CommonMistakeVi ?? "").Trim(),
            });
        }
        return candidates;
    }

    /// <summary>
    /// The labels the writer may use: the bank's labels at this skill and level that name a topic (the student's weak points first), at
    /// most <paramref name="max"/> of them, then the general label of every topic of the skill for a point the bank has no label for yet.
    /// Each once, by key. So a written question always names a topic, and never brings a label that would only fall into "other": a bank
    /// label such as "Grammar" is left out, since the gate would drop a question that used it (<see cref="Structure"/>).
    /// </summary>
    public static IReadOnlyList<string> OfferedLabels(string skill, IEnumerable<string> known, int max) =>
        known.Where(label => LearningTopics.IsSpecific(LearningTopics.Of(skill, label)))
            .DistinctBy(CatalogDetailLabel.ToKey, StringComparer.Ordinal).Take(max)
            .Concat(LearningTopics.GeneralLabels(skill))
            .DistinctBy(CatalogDetailLabel.ToKey, StringComparer.Ordinal)
            .ToList();

    /// <summary>
    /// The labels the writer is asked to focus on: the job's focus labels (<see cref="SelfStudyAiTrigger.FocusLabels(System.Collections.Generic.IEnumerable{BankQuestion}, System.Collections.Generic.IReadOnlySet{string}, System.Collections.Generic.IReadOnlyList{string})"/>)
    /// that are also offered, spelled as offered and in the job's order. A focus label not offered cannot be used, so it is not asked for.
    /// </summary>
    public static IReadOnlyList<string> FocusOf(IReadOnlyList<string> focusLabels, IReadOnlyList<string> offered)
    {
        var byKey = offered.Where(label => CatalogDetailLabel.ToKey(label) is not null)
            .DistinctBy(CatalogDetailLabel.ToKey, StringComparer.Ordinal)
            .ToDictionary(label => CatalogDetailLabel.ToKey(label)!, StringComparer.Ordinal);
        return focusLabels.Select(label => CatalogDetailLabel.ToKey(label) is { } key ? byKey.GetValueOrDefault(key) : null)
            .OfType<string>().Distinct(StringComparer.Ordinal).ToList();
    }

    /// <summary>Step 1: what can be checked without anything else.</summary>
    public static IEnumerable<string> Structure(AiCandidate candidate)
    {
        if (candidate.Prompt.Length == 0) yield return "shape: no prompt";
        else if (Blank().Matches(candidate.Prompt).Count != 1) yield return "shape: the prompt needs exactly one blank (___)";
        if (candidate.Options.Count != OptionCount) yield return "shape: not four options";
        if (candidate.Options.Any(o => o.Content.Length == 0)) yield return "shape: an empty option";
        if (candidate.Options.Select(o => CatalogWorkflowPolicy.Normalize(o.Content)).Distinct().Count() != candidate.Options.Count)
            yield return "shape: two options are the same";
        if (candidate.CorrectKey is null) yield return "shape: the answer is not exactly one of the options";
        if (candidate.Label.Length is 0 or > MaxLabelLength) yield return "shape: no label, or a label that is too long";
        else if (!LabelIsValid(candidate.Label)) yield return "shape: the label is not one the catalog accepts";
        else if (!LearningTopics.IsSpecific(LearningTopics.Of(candidate.Skill, candidate.Label)))
            yield return "shape: the label names no learning topic";
        if (VietnameseLetters().Count(candidate.RationaleVi) < 3) yield return "shape: no Vietnamese explanation";
        if (OptionLetter().IsMatch(candidate.RationaleVi) || OptionLetter().IsMatch(candidate.CommonMistakeVi))
            yield return "shape: the explanation names an option by its letter";
        if (candidate.Options.Count == OptionCount && candidate.CorrectKey is not null && candidate.Prompt.Length > 0)
            // The rules a coordinator's approval applies, on the version that would be saved.
            foreach (var error in QuestionContentPolicy.PublicationErrors(ToVersion(candidate))) yield return "publication rule: " + error;
    }

    /// <summary>
    /// Step 2: a question already in either bank (deleted drafts included, so a question a coordinator removed does not come back),
    /// one that shares at least 85% of its words with one there, or one that repeats an earlier candidate of the same job.
    /// </summary>
    public static void RejectDuplicates(IEnumerable<AiCandidate> candidates, IReadOnlySet<string> knownFingerprints,
        IReadOnlyList<IReadOnlySet<string>> knownWords)
    {
        var fingerprints = new HashSet<string>(StringComparer.Ordinal);
        var words = new List<IReadOnlySet<string>>();
        foreach (var candidate in candidates.Where(c => c.Passed))
        {
            var fingerprint = candidate.Fingerprint();
            var own = Words(candidate.Prompt);
            if (knownFingerprints.Contains(fingerprint)) candidate.Reject("duplicate: the same question is in a bank");
            else if (!fingerprints.Add(fingerprint)) candidate.Reject("duplicate: another question of this job");
            else if (own.Count >= MinComparableWords && knownWords.Any(other => Similar(own, other)))
                candidate.Reject("duplicate: nearly the same as a question in a bank");
            else if (own.Count >= MinComparableWords && words.Any(other => Similar(own, other)))
                candidate.Reject("duplicate: nearly the same as another question of this job");
            if (own.Count >= MinComparableWords) words.Add(own);
        }
    }

    /// <summary>Step 3: the catalog reviewer's verdict. If it could not run, nothing passes.</summary>
    public static void ApplyReview(IReadOnlyList<AiCandidate> candidates, CatalogAiCheckResult review)
    {
        var reviewed = candidates.Where(c => c.Passed).ToList();
        if (review.ExecutionStatus != "Succeeded")
        {
            foreach (var candidate in reviewed) candidate.Reject($"reviewer did not run: {review.ErrorCode}");
            return;
        }
        // A finding that belongs to no question means the reply cannot be trusted for any of them.
        if (review.Findings.Any(f => !reviewed.Any(c => IsAbout(f, c.Number))))
        {
            foreach (var candidate in reviewed) candidate.Reject("reviewer: a finding about an unknown question");
            return;
        }
        foreach (var candidate in reviewed)
            foreach (var finding in review.Findings.Where(f => IsAbout(f, candidate.Number)))
            {
                candidate.Findings.Add(finding);
                if (RejectingCodes.Contains(finding.Code)) candidate.Reject($"reviewer: {finding.Code}");
                else if (finding.Code == "AI_LEVEL_DIFFERENCE")
                {
                    var suggested = SelfStudyLevels.IndexOf(Level(finding.Evidence));
                    if (suggested < 0) candidate.Reject("reviewer: unreadable level suggestion");
                    else if (Math.Abs(suggested - SelfStudyLevels.IndexOf(candidate.Level)) >= 2)
                        candidate.Reject("reviewer: the level differs by two steps or more");
                }
                else candidate.Reject($"reviewer: unknown code {finding.Code}");
            }
    }

    /// <summary>A sentence for every option of every candidate still passing, in a shuffled order, with ids that reveal nothing.</summary>
    public static (List<SelfStudyJudgedSentence> Sentences, Dictionary<string, (long Number, string Key)> Map) JudgeSentences(
        IEnumerable<AiCandidate> candidates, Random random)
    {
        var pairs = candidates.Where(c => c.Passed)
            .SelectMany(c => c.Options.Select(o => (c.Number, o.Key, Sentence: FillBlank(c.Prompt, o.Content))))
            .OrderBy(_ => random.Next()).ToList();
        var sentences = new List<SelfStudyJudgedSentence>();
        var map = new Dictionary<string, (long, string)>(StringComparer.Ordinal);
        for (var i = 0; i < pairs.Count; i++)
        {
            var id = $"s{i + 1}";
            sentences.Add(new(id, pairs[i].Sentence));
            map[id] = (pairs[i].Number, pairs[i].Key);
        }
        return (sentences, map);
    }

    /// <summary>
    /// Step 4: the judge must accept the intended answer and nothing else. If it could not run, or left a sentence out, nothing
    /// passes.
    /// </summary>
    public static void ApplyJudge(IReadOnlyList<AiCandidate> candidates, IReadOnlyDictionary<string, (long Number, string Key)> map,
        SelfStudyJudgeResult judge)
    {
        var judged = candidates.Where(c => c.Passed).ToList();
        if (judge.ExecutionStatus != "Succeeded")
        {
            foreach (var candidate in judged) candidate.Reject($"judge did not run: {judge.ErrorCode}");
            return;
        }
        if (map.Keys.Any(id => !judge.Acceptable.ContainsKey(id)))
        {
            foreach (var candidate in judged) candidate.Reject("judge: a sentence was left out");
            return;
        }
        foreach (var candidate in judged)
        {
            var accepted = map.Where(pair => pair.Value.Number == candidate.Number && judge.Acceptable[pair.Key])
                .Select(pair => pair.Value.Key).ToHashSet(StringComparer.Ordinal);
            if (accepted.Count == 0) candidate.Reject("judge: no option makes an acceptable sentence");
            else if (accepted.Count > 1) candidate.Reject($"judge: {accepted.Count} options make an acceptable sentence");
            else if (!accepted.Contains(candidate.CorrectKey!)) candidate.Reject("judge: another option is the acceptable one");
        }
    }

    /// <summary>The draft version the gate checks; the real save builds the same content through the catalog's own writer.</summary>
    public static QuestionContentVersion ToVersion(AiCandidate candidate) => new()
    {
        Prompt = candidate.Prompt, SkillAreaId = 1, MaxPoints = 1, TargetCefr = candidate.Level, Type = "SingleChoice",
        ExplanationJson = JsonSerializer.Serialize(candidate.Explanation(), new JsonSerializerOptions(JsonSerializerDefaults.Web)),
        OriginKind = "AI", ContentJobId = 1,
        Options = candidate.Options.Select((o, i) => new QuestionVersionOption
        {
            OptionKey = o.Key, Content = o.Content, DisplayOrder = i, IsCorrect = o.Key == candidate.CorrectKey,
        }).ToList(),
    };

    public static string FillBlank(string prompt, string option) => Blank().Replace(prompt, option, 1);

    public const int MinComparableWords = 5;

    /// <summary>The words of a prompt, as the catalog's own near-copy check counts them.</summary>
    public static HashSet<string> Words(string text) =>
        WordPattern().Matches(text.ToLowerInvariant()).Select(m => m.Value).ToHashSet(StringComparer.Ordinal);

    /// <summary>At least 85% of the words shared, the catalog's own near-copy rule.</summary>
    public static bool Similar(IReadOnlySet<string> a, IReadOnlySet<string> b) =>
        (double)a.Intersect(b).Count() / Math.Max(1, a.Union(b).Count()) >= 0.85;

    /// <summary>
    /// Step 2b: a question a student would take for one already in the skill's bank, or for an earlier candidate of the job, by the
    /// rule sessions use (<see cref="SelfStudyNearDuplicates"/>): "My father is a doctor. ___ works in a hospital." against
    /// "... works at the hospital." The catalog's 85% word rule lets that one through.
    /// </summary>
    public static void RejectNearCopies(IEnumerable<AiCandidate> candidates, IReadOnlyList<KnownQuestion> known)
    {
        var accepted = new List<KnownQuestion>();
        foreach (var candidate in candidates.Where(c => c.Passed))
        {
            var own = KnownQuestion.Of(candidate);
            bool Near(KnownQuestion other) =>
                SelfStudyNearDuplicates.Near(own.Prompt, own.Options, own.Answer, other.Prompt, other.Options, other.Answer);
            if (known.Any(Near)) candidate.Reject("duplicate: reads like a question in a bank");
            else if (accepted.Any(Near)) candidate.Reject("duplicate: reads like another question of this job");
            else accepted.Add(own);
        }
    }

    private static bool LabelIsValid(string label)
    {
        try { return CatalogDetailLabel.NormalizeManualOrThrow(label) is not null; }
        catch (Common.Exceptions.ValidationException) { return false; }
    }

    private static bool IsAbout(CatalogQualityFinding finding, long number) =>
        finding.Field == $"questions.{number}" || finding.Field?.StartsWith($"questions.{number}.", StringComparison.Ordinal) == true;

    private static bool Same(string? left, string? right) =>
        !string.IsNullOrWhiteSpace(left) && CatalogWorkflowPolicy.Normalize(left) == CatalogWorkflowPolicy.Normalize(right);

    private static string Level(string? text) => (text ?? "").Trim().Replace("-", "").Replace(" ", "").ToUpperInvariant() switch
    {
        "PREA1" => "PreA1",
        var other => other,
    };

    [GeneratedRegex("_{2,}")]
    private static partial Regex Blank();

    [GeneratedRegex(@"[\p{L}\p{N}]+")]
    private static partial Regex WordPattern();

    [GeneratedRegex("[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]", RegexOptions.IgnoreCase)]
    private static partial Regex VietnameseLetters();

    // The words may be in any case; the letter only as a capital, so that "answer a question" is not caught.
    [GeneratedRegex(@"(?i:đáp án|phương án|lựa chọn|option|answer)\s+(?i:đúng\s+)?(?i:là\s+)?\(?[A-D]\)?(?![\p{L}\p{N}'])")]
    private static partial Regex OptionLetter();
}

/// <summary>A question as the near-copy rule compares it: its prompt, option texts and right answer.</summary>
public sealed record KnownQuestion(string Prompt, IReadOnlyList<string> Options, string Answer)
{
    public static KnownQuestion Of(AiCandidate candidate) => new(candidate.Prompt, candidate.Options.Select(o => o.Content).ToList(),
        SelfStudyNearDuplicates.Answer(candidate.Options.Where(o => o.Key == candidate.CorrectKey).Select(o => o.Content)));
}
