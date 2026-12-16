using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Helix.Application.Features.LearningCompanion;

namespace Helix.Application.Features.ProficiencySummary;

/// <summary>
/// What the system itself knows about a student, gathered before any AI is asked for a summary (docs/development/proficiency-profile-plan.md,
/// PP3). Every item has a stable id ("skill:Grammar", "band:Grammar:B1", "topic:Vocabulary:vocab.phrasal-verbs"…) so a sentence of the
/// summary can point to what supports it, and anything the model writes without such a pointer can be dropped. Nothing here names the student.
/// </summary>
/// <param name="Enough">At least one finished placement test with graded answers: below that no summary is asked for.</param>
/// <param name="Tests">Finished placement tests that saved a result.</param>
/// <param name="AnswersRead">Graded answers read from the newest <see cref="ProficiencyEvidenceRules.TestWindow"/> tests.</param>
/// <param name="Activity">Practice in the last <see cref="ProficiencyEvidenceRules.ActivityDays"/> days. Not part of <see cref="Fingerprint"/>:
/// it moves every day, and a summary is only written again when what it is about changes.</param>
/// <param name="Fingerprint">SHA-256 of everything above except the activity counts: a stored summary is current while this matches.</param>
public sealed record ProficiencyEvidence(
    bool Enough,
    int Tests,
    DateTimeOffset? LatestTestAt,
    int AnswersRead,
    IReadOnlyList<SkillEvidence> Skills,
    IReadOnlyList<BandEvidence> Bands,
    IReadOnlyList<TopicEvidence> Topics,
    IReadOnlyList<ItemEvidence> Items,
    IReadOnlyList<PatternEvidence> SpeakingPatterns,
    MentorEvidence? Mentor,
    ActivityEvidence Activity,
    IReadOnlyList<string> Goals,
    IReadOnlyList<string> FocusSkills,
    string Fingerprint,
    RecommendedFocusEvidence? RecommendedFocus = null)
{
    /// <summary>The student's overall level as the profile shows it (<see cref="AdaptivePlacement.CurrentLevelRule"/>); null before any.</summary>
    public string? OverallLevel { get; init; }

    /// <summary>Topics the student practised outside the placement test (self-study, mistake reviews, class exercises), with enough answers.</summary>
    public IReadOnlyList<PracticeTopicEvidence> PracticeTopics { get; init; } = [];

    /// <summary>How many of the <see cref="Tests"/> the answers were read from: the newest <see cref="ProficiencyEvidenceRules.TestWindow"/>.</summary>
    public int TestsRead => Math.Min(Tests, ProficiencyEvidenceRules.TestWindow);

    /// <summary>Every evidence id in the pack, for checking the ids a summary cites.</summary>
    public IReadOnlySet<string> Ids() => SkillOfIds().Keys.Concat(Mentor is null ? [] : [Mentor.Id]).ToHashSet(StringComparer.Ordinal);

    /// <summary>
    /// The skill each evidence id is about, for checking that a skill's assessment cites evidence of that skill. A mistake recorded in
    /// speaking practice backs the Speaking assessment, whatever its topic.
    /// </summary>
    public IReadOnlyDictionary<string, string> SkillOfIds() =>
        Skills.Select(s => (s.Id, s.Skill)).Concat(Bands.Select(b => (b.Id, b.Skill))).Concat(Topics.Select(t => (t.Id, t.Skill)))
            .Concat(Items.Select(i => (i.Id, i.Skill))).Concat(PracticeTopics.Select(p => (p.Id, p.Skill)))
            .Concat(SpeakingPatterns.Select(p => (p.Id, CompanionSkills.Speaking)))
            .ToDictionary(x => x.Item1, x => x.Item2, StringComparer.Ordinal);
}

/// <summary>The level the skill state holds for one skill (from the learning ledger). Only skills with some evidence are listed.</summary>
/// <param name="Verdict">Where the skill stands next to the student's other skills, decided by the system (never by the model): see
/// <see cref="SkillVerdicts"/>.</param>
public sealed record SkillEvidence(string Id, string Skill, string? Level, string? HeldLevel, string Status, decimal Confidence,
    int EvidenceCount, DateTimeOffset? MeasuredAt, string Verdict = SkillVerdicts.NotEnoughEvidence);

public static class SkillVerdicts
{
    /// <summary>The student's highest level, when the measured skills are at least a level apart.</summary>
    public const string Strong = "Strong";
    /// <summary>Between the highest and lowest, or every measured skill at the same level.</summary>
    public const string OnTrack = "OnTrack";
    /// <summary>The student's lowest level, when the measured skills are at least a level apart.</summary>
    public const string NeedsWork = "NeedsWork";
    /// <summary>The skill has evidence but no level yet.</summary>
    public const string NotEnoughEvidence = "NotEnoughEvidence";
}

/// <summary>
/// One graded placement answer shown to the model as an example of what the student got right or wrong: the question, the answer they
/// chose and the correct one. This is what lets a review name the language point ("past perfect after 'by the time'") rather than a score.
/// </summary>
/// <param name="Topic">The question's own label (the part before a colon).</param>
/// <param name="TopicCode">The shared learning topic that label stands for (<see cref="LearningTopics"/>), when it names one point.</param>
public sealed record ItemEvidence(string Id, string Skill, string? Cefr, string? Topic, string Question, string StudentAnswer, string CorrectAnswer,
    bool Correct, string? TopicCode = null);

/// <summary>Placement answers of one skill at one question level: where a skill holds and where it starts to break.</summary>
public sealed record BandEvidence(string Id, string Skill, string Cefr, int Correct, int Total);

/// <summary>
/// Placement answers on one topic of a skill. The answers are grouped by the shared learning topic their label stands for (so the profile
/// names points as the Learning Hub does), or by the label itself (the part before a colon) when it names none.
/// </summary>
/// <param name="Topic">The label as a question spelled it: the name shown when there is no <paramref name="Code"/>.</param>
/// <param name="Code">The shared learning topic (<see cref="LearningTopics"/>), or null.</param>
public sealed record TopicEvidence(string Id, string Skill, string Topic, int Correct, int Total, TopicSignal Signal, string? Code = null);

public enum TopicSignal { Mixed, Strong, Weak }

/// <summary>
/// Answers on one shared topic outside the placement test (self-study sets, mistake reviews and returned class exercises of the last
/// <see cref="WeakTopicReader.AnswerDays"/> days), as the Learning Hub reads them.
/// </summary>
public sealed record PracticeTopicEvidence(string Id, string Skill, string Code, int Correct, int Total, TopicSignal Signal);

/// <summary>
/// A mistake the speaking practice keeps recording (read only; that feature owns it): its shared topic and one example of it, what the
/// student said and a better way. The rule tag Gemini wrote on it is never passed on: it is an internal code, not words for a student.
/// </summary>
public sealed record PatternEvidence(string Id, string TopicCode, string? Said = null, string? Better = null);

/// <summary>The written feedback of the newest grade a mentor returned, if recent.</summary>
public sealed record MentorEvidence(string Id, string Text, DateTimeOffset At);

/// <param name="SelfStudySets">Self-study sets finished with answers that count.</param>
public sealed record ActivityEvidence(int SpeakingSessions, int ListeningQuizzes, int DictationGames, int SelfStudySets = 0);

/// <summary>The top recommendation decided by the deterministic planner, passed to the AI summary so prose and buttons agree.</summary>
public sealed record RecommendedFocusEvidence(string Kind, string Reason, string? Skill, string? DetailTopic);

/// <summary>One graded placement answer as the pack needs it.</summary>
/// <param name="Key">The delivery item id (0 when unknown); <paramref name="TestOrder"/> is 0 for the newest test.</param>
public sealed record AnsweredItem(string Skill, string? Cefr, string? Label, bool Correct, long Key = 0, string? Question = null,
    string? Chosen = null, string? Answer = null, int TestOrder = 0);

/// <summary>An open speaking mistake as the pack needs it: its shared topic and one example (what was said, a better way).</summary>
public sealed record SpokenMistake(string TopicCode, string? Said = null, string? Better = null);

/// <summary>The answers on one shared topic outside the placement test, as the Learning Hub's topic reader counts them.</summary>
public sealed record PracticeTopicInput(string Skill, string Code, int Correct, int Total);

/// <summary>What <see cref="ProficiencyEvidenceRules.Build"/> is given; the reader fills it from the database.</summary>
/// <param name="SpokenMistakes">The open speaking mistakes, the one to practise first first.</param>
public sealed record ProficiencyEvidenceInput(
    CompanionState? State,
    IReadOnlyList<DateTimeOffset> TestDates,
    IReadOnlyList<AnsweredItem> Answers,
    IReadOnlyList<SpokenMistake> SpokenMistakes,
    string? MentorFeedback,
    DateTimeOffset? MentorFeedbackAt,
    ActivityEvidence Activity,
    IReadOnlyList<string> Goals,
    IReadOnlyList<string> FocusSkills,
    DateTimeOffset Now,
    RecommendedFocusEvidence? RecommendedFocus = null)
{
    /// <summary>The overall level the profile shows (<see cref="AdaptivePlacement.CurrentLevelRule"/>).</summary>
    public string? OverallLevel { get; init; }

    public IReadOnlyList<PracticeTopicInput> Practice { get; init; } = [];
}

/// <summary>The names of the shared learning topics in the student's language, the way the Learning Hub writes them.</summary>
public static class ProficiencyTopics
{
    /// <summary>The shared topic a question label of this skill stands for, when it names one point (never an "other" topic).</summary>
    public static string? CodeOf(string skill, string? label) =>
        LearningTopics.Of(skill, label) is { } code && LearningTopics.IsSpecific(code) && LearningTopics.Find(code) is not null ? code : null;

    /// <summary>The topic's name in <paramref name="language"/> ("vi" or "en"); <paramref name="fallback"/> when the code names no topic.</summary>
    public static string Name(string? code, string? fallback, string language) =>
        LearningTopics.Find(code) is { } topic ? (language == "vi" ? topic.NameVi : topic.NameEn) : fallback ?? "";
}

public static class ProficiencyEvidenceRules
{
    /// <summary>Answers are read from this many newest tests: older ones describe a student who has moved on.</summary>
    public const int TestWindow = 3;
    /// <summary>A question level is listed once a skill has this many answers at it.</summary>
    public const int MinBandAnswers = 2;
    /// <summary>A topic is listed once it has this many answers; fewer say nothing about the student.</summary>
    public const int MinTopicAnswers = 3;
    /// <summary>At or above this share right a listed topic is a strength, at or below <see cref="WeakShare"/> a weakness.</summary>
    public const decimal StrongShare = 0.8m;
    public const decimal WeakShare = 0.4m;
    public const int MaxSpeakingPatterns = 5;
    public const int MentorFeedbackDays = 60;
    public const int MaxMentorFeedbackLength = 300;
    public const int ActivityDays = 30;
    /// <summary>Examples per skill: the wrong answers say what to work on, a few right ones what already holds.</summary>
    public const int MaxWrongItemsPerSkill = 6;
    public const int MaxRightItemsPerSkill = 3;
    public const int MaxItemTextLength = 220;
    /// <summary>
    /// How far above a skill's level a wrong answer still names a point to work on: one level (the points of the next level). The
    /// placement test keeps asking harder questions until the student fails, so the answers far above the level are expected to be wrong
    /// and say nothing the student should fix now.
    /// </summary>
    public const int LevelsAboveInReach = 1;

    private static readonly string[] CefrOrder = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"];

    public static ProficiencyEvidence Build(ProficiencyEvidenceInput input)
    {
        var measured = (input.State?.Skills ?? []).Where(s => s.Status != MasteryStatus.NoData).OrderBy(s => SkillRank(s.Skill)).ToList();
        var ranks = measured.Where(s => CefrRank(s.Measured?.Band) >= 0).Select(s => CefrRank(s.Measured!.Band)).ToList();
        var highest = ranks.Count > 0 ? ranks.Max() : -1;
        var lowest = ranks.Count > 0 ? ranks.Min() : -1;
        string Verdict(string? band)
        {
            var rank = CefrRank(band);
            if (rank < 0) return SkillVerdicts.NotEnoughEvidence;
            if (highest - lowest < 1) return SkillVerdicts.OnTrack;
            return rank == highest ? SkillVerdicts.Strong : rank == lowest ? SkillVerdicts.NeedsWork : SkillVerdicts.OnTrack;
        }
        var skills = measured
            .Select(s => new SkillEvidence($"skill:{s.Skill}", s.Skill, s.Measured?.Band, s.Measured?.HeldBand, s.Status.ToString(),
                s.Confidence, s.EvidenceCount, s.Measured?.At ?? s.LastEvidenceAt, Verdict(s.Measured?.Band)))
            .ToList();

        // An answer counts as a point to work on only up to one level above the skill's own level (or at any level while the skill has none).
        var levelOf = skills.ToDictionary(s => s.Skill, s => CefrRank(s.Level), StringComparer.Ordinal);
        bool InReach(AnsweredItem a) =>
            !levelOf.TryGetValue(a.Skill, out var level) || level < 0 || CefrRank(a.Cefr) < 0 || CefrRank(a.Cefr) <= level + LevelsAboveInReach;

        var bands = input.Answers
            .Where(a => CefrRank(a.Cefr) >= 0)
            .GroupBy(a => (a.Skill, Cefr: a.Cefr!))
            .Where(g => g.Count() >= MinBandAnswers)
            .OrderBy(g => SkillRank(g.Key.Skill)).ThenBy(g => g.Key.Skill, StringComparer.Ordinal).ThenBy(g => CefrRank(g.Key.Cefr))
            .Select(g => new BandEvidence($"band:{g.Key.Skill}:{g.Key.Cefr}", g.Key.Skill, g.Key.Cefr, g.Count(a => a.Correct), g.Count()))
            .ToList();

        var topics = input.Answers
            .Where(InReach)
            .Select(a => (Answer: a, Label: Topic(a.Label), Code: ProficiencyTopics.CodeOf(a.Skill, a.Label)))
            .Where(x => x.Label is not null)
            .GroupBy(x => (x.Answer.Skill, Key: x.Code ?? x.Label!.ToLowerInvariant()))
            .Where(g => g.Count() >= MinTopicAnswers)
            .OrderBy(g => SkillRank(g.Key.Skill)).ThenBy(g => g.Key.Skill, StringComparer.Ordinal).ThenBy(g => g.Key.Key, StringComparer.Ordinal)
            .Select(g =>
            {
                var correct = g.Count(x => x.Answer.Correct);
                // The same label may be written with different capitals; the first spelling in ordinal order is shown, so the pack is stable.
                var shown = g.Select(x => x.Label!).Order(StringComparer.Ordinal).First();
                return new TopicEvidence($"topic:{g.Key.Skill}:{g.Key.Key}", g.Key.Skill, shown, correct, g.Count(), Signal(correct, g.Count()),
                    g.First().Code);
            })
            .ToList();

        // Examples: per skill, from the newest test that asked about it (an older test describes a student who has moved on), the wrong
        // answers within reach first, then a few right ones.
        var items = input.Answers
            .Where(a => a.Key > 0 && !string.IsNullOrWhiteSpace(a.Question))
            .GroupBy(a => a.Skill)
            .OrderBy(g => SkillRank(g.Key)).ThenBy(g => g.Key, StringComparer.Ordinal)
            .SelectMany(g =>
            {
                var newest = g.Min(a => a.TestOrder);
                var ofTest = g.Where(a => a.TestOrder == newest).ToList();
                return ofTest.Where(a => !a.Correct && InReach(a)).OrderBy(a => a.Key).Take(MaxWrongItemsPerSkill)
                    .Concat(ofTest.Where(a => a.Correct).OrderBy(a => a.Key).Take(MaxRightItemsPerSkill));
            })
            .Select(a => new ItemEvidence($"item:{a.Key}", a.Skill, a.Cefr, Topic(a.Label), Short(a.Question!), Short(a.Chosen ?? "(no answer)"),
                Short(a.Answer ?? ""), a.Correct, ProficiencyTopics.CodeOf(a.Skill, a.Label)))
            .ToList();

        var patterns = input.SpokenMistakes
            .Where(m => !string.IsNullOrWhiteSpace(m.TopicCode))
            .DistinctBy(m => m.TopicCode, StringComparer.Ordinal)
            .Take(MaxSpeakingPatterns)
            .Select((m, i) => new PatternEvidence($"speaking:{i + 1}", m.TopicCode, ShortOrNull(m.Said), ShortOrNull(m.Better)))
            .ToList();

        // Practice outside the test: only topics that name a point, with enough answers to say something.
        var practice = input.Practice
            .Where(p => p.Total >= MinTopicAnswers && LearningTopics.IsSpecific(p.Code) && LearningTopics.Find(p.Code) is not null)
            .OrderBy(p => SkillRank(p.Skill)).ThenBy(p => p.Skill, StringComparer.Ordinal).ThenBy(p => p.Code, StringComparer.Ordinal)
            .Select(p => new PracticeTopicEvidence($"practice:{p.Skill}:{p.Code}", p.Skill, p.Code, p.Correct, p.Total, Signal(p.Correct, p.Total)))
            .ToList();

        MentorEvidence? mentor = null;
        var feedback = input.MentorFeedback?.Trim();
        if (!string.IsNullOrEmpty(feedback) && input.MentorFeedbackAt is { } at && at >= input.Now.AddDays(-MentorFeedbackDays))
            mentor = new MentorEvidence("mentor", feedback.Length > MaxMentorFeedbackLength ? feedback[..MaxMentorFeedbackLength].TrimEnd() + "…" : feedback, at);

        var dates = input.TestDates.OrderDescending().ToList();
        var enough = dates.Count > 0 && input.Answers.Count > 0;
        var overall = CefrRank(input.OverallLevel) >= 0 ? input.OverallLevel : null;
        var fingerprint = Fingerprint(dates.Count, dates.FirstOrDefault(), input.Answers.Count, skills, bands, topics, patterns, mentor,
            input.Goals, input.FocusSkills, items.Select(i => i.Id), input.RecommendedFocus, overall, practice);
        return new ProficiencyEvidence(enough, dates.Count, dates.Count > 0 ? dates[0] : null, input.Answers.Count, skills, bands, topics, items,
            patterns, mentor, input.Activity, input.Goals, input.FocusSkills, fingerprint, input.RecommendedFocus)
        {
            OverallLevel = overall,
            PracticeTopics = practice,
        };
    }

    /// <summary>The topic of a detail label: the part before a colon ("Detail: reason" is a Detail question), trimmed. Null when empty.</summary>
    public static string? Topic(string? label)
    {
        if (string.IsNullOrWhiteSpace(label)) return null;
        var colon = label.IndexOf(':');
        var topic = (colon >= 0 ? label[..colon] : label).Trim();
        return topic.Length == 0 ? null : topic;
    }

    /// <summary>The level after <paramref name="cefr"/>, or null at the top or for no level.</summary>
    public static string? NextLevel(string? cefr)
    {
        var rank = CefrRank(cefr);
        return rank >= 0 && rank + 1 < CefrOrder.Length ? CefrOrder[rank + 1] : null;
    }

    /// <summary>The place of a CEFR level from PreA1 (0) to C2 (6); -1 for no level.</summary>
    public static int CefrRank(string? cefr) => cefr is null ? -1 : Array.IndexOf(CefrOrder, cefr);

    private static TopicSignal Signal(int correct, int total)
    {
        var share = (decimal)correct / total;
        return share >= StrongShare ? TopicSignal.Strong : share <= WeakShare ? TopicSignal.Weak : TopicSignal.Mixed;
    }

    private static int SkillRank(string skill)
    {
        var index = CompanionSkills.All.ToList().IndexOf(skill);
        return index < 0 ? int.MaxValue : index;
    }

    /// <summary>Text of an example, on one line, cut to <see cref="MaxItemTextLength"/> characters; leading question numbers removed.</summary>
    private static string Short(string text)
    {
        var line = System.Text.RegularExpressions.Regex.Replace(text, @"\s+", " ").Trim();
        line = System.Text.RegularExpressions.Regex.Replace(line, @"^(?:question\s*)?\d{1,3}\s*[.):](?!\d)\s*", "",
            System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        return line.Length > MaxItemTextLength ? line[..MaxItemTextLength].TrimEnd() + "…" : line;
    }

    private static string? ShortOrNull(string? text) => string.IsNullOrWhiteSpace(text) ? null : Short(text);

    private static readonly JsonSerializerOptions FingerprintJson = new() { WriteIndented = false };

    private static string Fingerprint(int tests, DateTimeOffset latest, int answers, IReadOnlyList<SkillEvidence> skills,
        IReadOnlyList<BandEvidence> bands, IReadOnlyList<TopicEvidence> topics, IReadOnlyList<PatternEvidence> patterns, MentorEvidence? mentor,
        IReadOnlyList<string> goals, IReadOnlyList<string> focus, IEnumerable<string>? items = null,
        RecommendedFocusEvidence? recommendedFocus = null, string? overall = null, IReadOnlyList<PracticeTopicEvidence>? practice = null)
    {
        // Confidence is left out: it is recomputed with ageing whenever the state is rebuilt, which is not new evidence.
        var canonical = new
        {
            tests, latest = latest.ToUniversalTime().ToString("O"), answers, overall,
            // How many rows a skill has is left out: every practice session adds one, and the summary is only worth rewriting when
            // what it says (levels, states, test answers, feedback, goals) changes.
            skills = skills.Select(s => new { s.Id, s.Level, s.HeldLevel, s.Status }),
            bands, topics = topics.Select(t => new { t.Id, t.Correct, t.Total }),
            // The topic of each mistake, not its example: a new example of the same mistake says nothing new about the student.
            patterns = patterns.Select(p => new { p.Id, p.TopicCode }),
            // Only whether a practised topic is a strength or a weakness: every answer moves the counts, and rewriting the summary after
            // each set would cost an AI call for nothing a student would read differently.
            practice = (practice ?? []).Select(p => new { p.Id, p.Signal }),
            mentor = mentor is null ? null : new { mentor.Text, at = mentor.At.ToUniversalTime().ToString("O") },
            goals, focus, items = items?.ToArray() ?? [],
            // Only what the student is sent to do (the kind of step and its skill), not why or which knowledge point: the planner may
            // reword either without the student's picture changing, and each change would send the summary to the AI again. The prompt
            // still receives the whole recommendation.
            recommended = recommendedFocus is null ? null : new { recommendedFocus.Kind, recommendedFocus.Skill }
        };
        var bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(canonical, FingerprintJson));
        return Convert.ToHexString(SHA256.HashData(bytes));
    }
}
