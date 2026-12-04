using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Helix.Application.Features.LearningCompanion;

namespace Helix.Application.Features.ProficiencySummary;

/// <summary>
/// What the system itself knows about a student, gathered before any AI is asked for a summary (docs/development/proficiency-profile-plan.md,
/// PP3). Every item has a stable id ("skill:Grammar", "band:Grammar:B1", "topic:Vocabulary:phrasal verbs"…) so a sentence of the summary can
/// point to what supports it, and anything the model writes without such a pointer can be dropped. Nothing here names the student.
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
    /// <summary>Every evidence id in the pack, for checking the ids a summary cites.</summary>
    public IReadOnlySet<string> Ids() => SkillOfIds().Keys.Concat(SpeakingPatterns.Select(p => p.Id))
        .Concat(Mentor is null ? [] : [Mentor.Id]).ToHashSet(StringComparer.Ordinal);

    /// <summary>The skill each placement evidence id is about, for checking that a skill's assessment cites evidence of that skill.</summary>
    public IReadOnlyDictionary<string, string> SkillOfIds() =>
        Skills.Select(s => (s.Id, s.Skill)).Concat(Bands.Select(b => (b.Id, b.Skill))).Concat(Topics.Select(t => (t.Id, t.Skill)))
            .Concat(Items.Select(i => (i.Id, i.Skill))).ToDictionary(x => x.Item1, x => x.Item2, StringComparer.Ordinal);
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
public sealed record ItemEvidence(string Id, string Skill, string? Cefr, string? Topic, string Question, string StudentAnswer, string CorrectAnswer,
    bool Correct);

/// <summary>Placement answers of one skill at one question level: where a skill holds and where it starts to break.</summary>
public sealed record BandEvidence(string Id, string Skill, string Cefr, int Correct, int Total);

/// <summary>Placement answers on one topic of a skill (the question's detail label, the part before a colon).</summary>
public sealed record TopicEvidence(string Id, string Skill, string Topic, int Correct, int Total, TopicSignal Signal);

public enum TopicSignal { Mixed, Strong, Weak }

/// <summary>A grammar or vocabulary pattern the speaking practice keeps recording as a mistake (read only; that feature owns it).</summary>
public sealed record PatternEvidence(string Id, string Tag);

/// <summary>The written feedback of the newest grade a mentor returned, if recent.</summary>
public sealed record MentorEvidence(string Id, string Text, DateTimeOffset At);

public sealed record ActivityEvidence(int SpeakingSessions, int ListeningQuizzes, int DictationGames);

/// <summary>The top recommendation decided by the deterministic planner, passed to the AI summary so prose and buttons agree.</summary>
public sealed record RecommendedFocusEvidence(string Kind, string Reason, string? Skill, string? DetailTopic);

/// <summary>One graded placement answer as the pack needs it.</summary>
/// <param name="Key">The delivery item id (0 when unknown); <paramref name="TestOrder"/> is 0 for the newest test.</param>
public sealed record AnsweredItem(string Skill, string? Cefr, string? Label, bool Correct, long Key = 0, string? Question = null,
    string? Chosen = null, string? Answer = null, int TestOrder = 0);

/// <summary>What <see cref="ProficiencyEvidenceRules.Build"/> is given; the reader fills it from the database.</summary>
public sealed record ProficiencyEvidenceInput(
    CompanionState? State,
    IReadOnlyList<DateTimeOffset> TestDates,
    IReadOnlyList<AnsweredItem> Answers,
    IReadOnlyList<string> SpeakingWeaknesses,
    string? MentorFeedback,
    DateTimeOffset? MentorFeedbackAt,
    ActivityEvidence Activity,
    IReadOnlyList<string> Goals,
    IReadOnlyList<string> FocusSkills,
    DateTimeOffset Now,
    RecommendedFocusEvidence? RecommendedFocus = null);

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

        var bands = input.Answers
            .Where(a => CefrRank(a.Cefr) >= 0)
            .GroupBy(a => (a.Skill, Cefr: a.Cefr!))
            .Where(g => g.Count() >= MinBandAnswers)
            .OrderBy(g => SkillRank(g.Key.Skill)).ThenBy(g => g.Key.Skill, StringComparer.Ordinal).ThenBy(g => CefrRank(g.Key.Cefr))
            .Select(g => new BandEvidence($"band:{g.Key.Skill}:{g.Key.Cefr}", g.Key.Skill, g.Key.Cefr, g.Count(a => a.Correct), g.Count()))
            .ToList();

        var topics = input.Answers
            .Select(a => (Answer: a, Topic: Topic(a.Label)))
            .Where(x => x.Topic is not null)
            .GroupBy(x => (x.Answer.Skill, Key: x.Topic!.ToLowerInvariant()))
            .Where(g => g.Count() >= MinTopicAnswers)
            .OrderBy(g => SkillRank(g.Key.Skill)).ThenBy(g => g.Key.Skill, StringComparer.Ordinal).ThenBy(g => g.Key.Key, StringComparer.Ordinal)
            .Select(g =>
            {
                var correct = g.Count(x => x.Answer.Correct);
                var share = (decimal)correct / g.Count();
                var signal = share >= StrongShare ? TopicSignal.Strong : share <= WeakShare ? TopicSignal.Weak : TopicSignal.Mixed;
                // The same topic may be written with different capitals; the first spelling in ordinal order is shown, so the pack is stable.
                var shown = g.Select(x => x.Topic!).Order(StringComparer.Ordinal).First();
                return new TopicEvidence($"topic:{g.Key.Skill}:{g.Key.Key}", g.Key.Skill, shown, correct, g.Count(), signal);
            })
            .ToList();

        // Examples: per skill the wrong answers first (newest test first), then a few right ones.
        var items = input.Answers
            .Where(a => a.Key > 0 && !string.IsNullOrWhiteSpace(a.Question))
            .GroupBy(a => a.Skill)
            .OrderBy(g => SkillRank(g.Key)).ThenBy(g => g.Key, StringComparer.Ordinal)
            .SelectMany(g => g.Where(a => !a.Correct).OrderBy(a => a.TestOrder).ThenBy(a => a.Key).Take(MaxWrongItemsPerSkill)
                .Concat(g.Where(a => a.Correct).OrderBy(a => a.TestOrder).ThenBy(a => a.Key).Take(MaxRightItemsPerSkill)))
            .Select(a => new ItemEvidence($"item:{a.Key}", a.Skill, a.Cefr, Topic(a.Label), Short(a.Question!), Short(a.Chosen ?? "(no answer)"),
                Short(a.Answer ?? ""), a.Correct))
            .ToList();

        var patterns = input.SpeakingWeaknesses
            .Select(w => w?.Trim() ?? "")
            .Where(w => w.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(MaxSpeakingPatterns)
            .Select((tag, i) => new PatternEvidence($"speaking:{i + 1}", tag))
            .ToList();

        MentorEvidence? mentor = null;
        var feedback = input.MentorFeedback?.Trim();
        if (!string.IsNullOrEmpty(feedback) && input.MentorFeedbackAt is { } at && at >= input.Now.AddDays(-MentorFeedbackDays))
            mentor = new MentorEvidence("mentor", feedback.Length > MaxMentorFeedbackLength ? feedback[..MaxMentorFeedbackLength].TrimEnd() + "…" : feedback, at);

        var dates = input.TestDates.OrderDescending().ToList();
        var enough = dates.Count > 0 && input.Answers.Count > 0;
        var fingerprint = Fingerprint(dates.Count, dates.FirstOrDefault(), input.Answers.Count, skills, bands, topics, patterns, mentor,
            input.Goals, input.FocusSkills, items.Select(i => i.Id), input.RecommendedFocus);
        return new ProficiencyEvidence(enough, dates.Count, dates.Count > 0 ? dates[0] : null, input.Answers.Count, skills, bands, topics, items,
            patterns, mentor, input.Activity, input.Goals, input.FocusSkills, fingerprint, input.RecommendedFocus);
    }

    /// <summary>The topic of a detail label: the part before a colon ("Detail: reason" is a Detail question), trimmed. Null when empty.</summary>
    public static string? Topic(string? label)
    {
        if (string.IsNullOrWhiteSpace(label)) return null;
        var colon = label.IndexOf(':');
        var topic = (colon >= 0 ? label[..colon] : label).Trim();
        return topic.Length == 0 ? null : topic;
    }

    private static int SkillRank(string skill)
    {
        var index = CompanionSkills.All.ToList().IndexOf(skill);
        return index < 0 ? int.MaxValue : index;
    }

    private static int CefrRank(string? cefr) => cefr is null ? -1 : Array.IndexOf(CefrOrder, cefr);

    /// <summary>Text of an example, on one line, cut to <see cref="MaxItemTextLength"/> characters; leading question numbers removed.</summary>
    private static string Short(string text)
    {
        var line = System.Text.RegularExpressions.Regex.Replace(text, @"\s+", " ").Trim();
        line = System.Text.RegularExpressions.Regex.Replace(line, @"^(?:question\s*)?\d{1,3}\s*[.):](?!\d)\s*", "",
            System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        return line.Length > MaxItemTextLength ? line[..MaxItemTextLength].TrimEnd() + "…" : line;
    }

    private static readonly JsonSerializerOptions FingerprintJson = new() { WriteIndented = false };

    private static string Fingerprint(int tests, DateTimeOffset latest, int answers, IReadOnlyList<SkillEvidence> skills,
        IReadOnlyList<BandEvidence> bands, IReadOnlyList<TopicEvidence> topics, IReadOnlyList<PatternEvidence> patterns, MentorEvidence? mentor,
        IReadOnlyList<string> goals, IReadOnlyList<string> focus, IEnumerable<string>? items = null,
        RecommendedFocusEvidence? recommendedFocus = null)
    {
        // Confidence is left out: it is recomputed with ageing whenever the state is rebuilt, which is not new evidence.
        var canonical = new
        {
            tests, latest = latest.ToUniversalTime().ToString("O"), answers,
            // How many rows a skill has is left out: every practice session adds one, and the summary is only worth rewriting when
            // what it says (levels, states, test answers, feedback, goals) changes.
            skills = skills.Select(s => new { s.Id, s.Level, s.HeldLevel, s.Status }),
            bands, topics = topics.Select(t => new { t.Id, t.Correct, t.Total }), patterns,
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
