namespace Helix.Application.Features.LearningCompanion;

/// <summary>How much an evidence row can be trusted as a measurement of the student.</summary>
public enum EvidenceFinality
{
    /// <summary>A decision someone accountable made: a mentor's returned grade, a placement with enough answers.</summary>
    Final,

    /// <summary>An estimate: an AI summary, a practice result. It moves a skill's score but never sets a level.</summary>
    Provisional,

    /// <summary>It only shows the student did something. It has no score and counts toward the study day.</summary>
    Engagement,
}

/// <summary>
/// Where evidence comes from. Plain strings owned by code, not a database list, so a new source needs no migration.
/// "SkillDrill" (the feature was removed) and "SpeakingMistake" (a speaking mistake already counts through the call's Grammar and
/// Pronunciation parts and through the mistake list, so a row of its own would count it twice) were taken out on 2026-12-12, and
/// "MentorGrade" on 2026-12-13 (decision D1: a mentor's total says nothing about which point the student got wrong, so a class exercise
/// counts through <see cref="ClassExercise"/> instead): they can no longer be recorded, and a row recorded earlier still counts with the
/// weight stored in it.
/// </summary>
public static class EvidenceSources
{
    public const string Placement = "Placement";
    /// <summary>
    /// The questions of a returned class exercise that the server graded and that carry a topic (slice 4.3): one row per skill and one topic
    /// row per topic. The answer key is the mentor's, but homework is done at home, so it counts like practice, not like a test.
    /// </summary>
    public const string ClassExercise = "ClassExercise";
    public const string SpeakingSession = "SpeakingSession";
    /// <summary>The speaking level, set by the progression rule over several finished calls (see SpeakingProgression), never by one call.</summary>
    public const string SpeakingAssessment = "SpeakingAssessment";
    public const string FixIt = "FixIt";
    public const string Workout = "Workout";
    /// <summary>A listening quiz about a video: the server grades the answers, so the score is real, but the questions are AI-written.</summary>
    public const string ListeningQuiz = "ListeningQuiz";
    /// <summary>A dictation of a library video: the server grades the typing word by word against the video's own script, so the score
    /// is real; the sentences come from real captions, not from an AI.</summary>
    public const string ListeningDictation = "ListeningDictation";
    public const string Vocabulary = "Vocabulary";
    /// <summary>A free self-study session: the server grades each answer against the approved key, so the score is real, but a short
    /// practice session is an estimate and never sets a level.</summary>
    public const string SelfStudy = "SelfStudy";
}

/// <summary>
/// One row of the evidence ledger, as the projector reads it. The weight is the one the policy gave the row when it was
/// recorded, so changing the policy later does not rewrite what was already measured.
/// </summary>
/// <param name="Source">Where it came from (<see cref="EvidenceSources"/>).</param>
/// <param name="SourceRef">Id of the original record, which makes the row traceable.</param>
/// <param name="Skill">One of <see cref="CompanionSkills.All"/>. Rows for any other value are ignored.</param>
/// <param name="DetailTag">The specific point (a grammar rule, a sound). Null when it is only engagement.</param>
/// <param name="ScoreRatio">0 to 1. Null when nothing was scored.</param>
/// <param name="Weight">How much the row counts, before it ages.</param>
/// <param name="CefrBand">Set only by Final evidence that supports a level for this skill.</param>
public sealed record LearningEvidence(
    string Source,
    string SourceRef,
    string Skill,
    string? DetailTag,
    decimal? ScoreRatio,
    EvidenceFinality Finality,
    decimal Weight,
    string? CefrBand,
    DateTimeOffset OccurredAt)
{
    /// <summary>
    /// A row that only details another one: the unscored row a mistake review (slice 2.4) or a returned class exercise (slice 4.3) writes
    /// beside its skill row for each topic it touched. It names the topic for <see cref="WeakTopicReader"/> and is not a piece of evidence of
    /// its own.
    /// </summary>
    public bool IsTopicDetail => IsTopicDetailRow(Source, DetailTag, Finality);

    /// <summary>The rule behind <see cref="IsTopicDetail"/>, for code that reads ledger rows without building this record.</summary>
    public static bool IsTopicDetailRow(string source, string? detailTag, EvidenceFinality finality) =>
        (source is EvidenceSources.Workout or EvidenceSources.ClassExercise) && detailTag is not null && finality == EvidenceFinality.Engagement;
}
