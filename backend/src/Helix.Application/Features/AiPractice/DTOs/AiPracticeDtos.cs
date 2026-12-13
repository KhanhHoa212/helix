using System.Text.Json.Serialization;

namespace Helix.Application.Features.AiPractice.DTOs;

public sealed record SkillHighlightDto(long Id, string Name, int Percent);

// The memory's EffectiveCefrLevel and EffectiveCourseLevel are not part of the context: nothing ever wrote them, so they only
// ever held the column defaults (A1, Beginner). Measured levels come from PlacementLevel, PlacementEvidence and SkillLevels.
public sealed record StudentAiContextSummaryDto(
    IReadOnlyList<string> LearningGoals,
    IReadOnlyList<string> DeviceAvailability,
    SkillHighlightDto? StrongestSkill,
    SkillHighlightDto? WeakestSkill,
    IReadOnlyList<string> ActiveWeaknesses,
    string? LastMentorFeedback,
    int StreakDays = 0,
    IReadOnlyList<int>? WeeklyActiveDays = null,
    Helix.Application.Features.AdaptivePlacement.AdaptivePlacementResult? PlacementEvidence = null,
    // The student's placement level by the shared rule (it looks at earlier tests too) and whether a lower newest result is still waiting
    // for a second one. Null when no finished test set a level.
    string? PlacementLevel = null,
    bool PlacementLevelHolding = false,
    // What is known about each skill, read from the skill state kept in the student's memory. Null when the student has no such state yet,
    // which means every level is unknown (not that something failed). Speaking, Pronunciation and the others are listed too, with no level.
    IReadOnlyList<StudentSkillLevelDto>? SkillLevels = null,
    // The companion skills (Grammar, Reading…) the student chose to focus on in their learning profile, in the companion's order. Empty when
    // none were chosen.
    IReadOnlyList<string>? TargetSkills = null,
    // The level the student's next speaking call is held at, read from the learning ledger (A1 until the progression rule moves it up).
    string SpeakingLevel = "A1",
    // What the partner remembers about the student from earlier calls (short facts, oldest first).
    IReadOnlyList<string>? MemoryNotes = null);

/// <summary>Where a finished speaking call left the student's level: the level after it, whether it just went up, and how many valid calls (of 3) count toward the next level, with their average.</summary>
public sealed record SpeakingLevelProgressDto(string Level, bool Promoted, int ValidSessions, int? AverageScore);

/// <summary>One skill of the student as the AI prompts need it: the level measured for that skill (null when none), and how much to trust it.</summary>
/// <param name="Level">The confirmed question level (PreA1 to C2) a Final measurement supports. Null when the skill was never measured.</param>
/// <param name="HeldLevel">A lower level the newest measurement showed, which waits for a second one before it replaces <paramref name="Level"/>.</param>
/// <param name="Status">NoData, Emerging, Developing or Solid.</param>
public sealed record StudentSkillLevelDto(
    string Skill,
    string? Level,
    string? HeldLevel,
    string Status,
    decimal? Score,
    decimal Confidence,
    string? Source,
    DateTimeOffset? MeasuredAt);

public sealed record AiPhonePronunciationDto(
    string Phone,
    int Score,
    string Status); // "good" | "warning" | "bad"

public sealed record AiWordPronunciationDto(
    string Word,
    int Score,
    string Status, // "good" | "warning" | "bad"
    string? Issue = null,
    string? TargetIpa = null,
    IReadOnlyList<AiPhonePronunciationDto>? Phones = null);

/// <summary>Acoustic scores measured by pronunciation-service (GOP), not estimated by the LLM.</summary>
public sealed record AiPronunciationScoresDto(
    int OverallScore,
    int FluencyScore,
    int CompletenessScore,
    double SpeechRateSps,
    double DurationSeconds,
    string ReferenceText,
    string Source = "gop",
    // What pronunciation-service's quality gate said (PronunciationReliability). Unverified = the gate did not judge this result
    // (switched off, an older service, a result with no reference transcript): it counts exactly as before.
    string Reliability = PronunciationReliability.Unverified);

/// <summary>Verdict of pronunciation-service's quality gate on one scored recording.</summary>
public static class PronunciationReliability
{
    public const string Unverified = "unverified";
    public const string Reliable = "reliable";
    /// <summary>The recording does not fit the transcript it was scored against: shown on its own card, never counted in the session scores.</summary>
    public const string Uncertain = "uncertain";
}

/// <summary>
/// Feedback on one learner turn: Gemini's grammar note and better sentence, plus the measured word /
/// phone scores merged in later from pronunciation-service (GOP). <c>Score</c> is the measured GOP
/// overall score once pronunciation scoring has run (0 until then); Gemini is no longer asked to guess
/// one. Older turns may still carry a Gemini score here.
/// <c>UnclearPhrase</c> is the part of the transcript that made no sense in context (probably a
/// mispronounced word): no better sentence is offered for it, because the intended words are unknown.
/// </summary>
public sealed record AiTurnFeedbackDto(
    int Score,
    string? GrammarNote,
    string? CorrectedSentence,
    IReadOnlyList<AiWordPronunciationDto>? Words = null,
    string? DetectedLanguage = "en",
    AiPronunciationScoresDto? PronunciationScores = null,
    string? UnclearPhrase = null,
    // Clear insults, sexual or hateful talk, or talk of self-harm. Mild swearing and mispronounced words are not flagged.
    bool Inappropriate = false,
    // The learner had a suggested reply or a nudge on screen when they spoke, so the sentence may be read out: it still counts for the goals and
    // the pronunciation, but not for grammar.
    bool UsedHint = false);

/// <summary>
/// The part of a streamed turn that is ready before the feedback: what the learner said and the
/// partner's reply, so the reply can be spoken while the rest is still being written.
/// </summary>
public sealed record AiTurnPreviewDto(string StudentTranscript, string AiReplyText);

// --- pronunciation-service (GOP) raw result ---

public sealed record PronunciationPhoneResult(
    string Phone,
    double AccuracyScore,
    string Status);

public sealed record PronunciationWordResult(
    string Word,
    double Score,
    string Status,
    IReadOnlyList<PronunciationPhoneResult> Phones);

public sealed record PronunciationAssessmentResult(
    string TargetText,
    double OverallScore,
    double FluencyScore,
    double CompletenessScore,
    double SpeechRateSps,
    double DurationSeconds,
    IReadOnlyList<PronunciationWordResult> Words,
    string Reliability = PronunciationReliability.Unverified,
    // What the gate would say even while it is not enforced (telemetry): "reliable", "uncertain" or null when it did not run.
    string? GateVerdict = null);

public sealed record AiConversationTurnDto(
    string Id,
    string Role,
    string Content,
    DateTimeOffset CreatedAt,
    string? AudioUrl,
    AiTurnFeedbackDto? Feedback,
    IReadOnlyList<string>? SuggestedReplies,
    AiCallStateDto? CallState = null,
    string? ContentVi = null,
    IReadOnlyList<string>? SuggestedRepliesVi = null);

/// <summary>One item of the "Fix it" drill. Kind: "sentence" (say it the better way) or "sound".</summary>
public sealed record FixItItemDto(
    string MistakeId,
    string Kind,
    string? Original,
    string Target,
    string? Phone,
    string? TipVi,
    IReadOnlyList<FixItPairDto> Pairs);

/// <summary>A minimal pair: the word with the sound vs. the word it is often confused with.</summary>
public sealed record FixItPairDto(string Target, string Contrast);

/// <summary>
/// Result of one spoken "Fix it" attempt, scored against the exact target text.
/// <paramref name="SaidOriginal"/>: the recording fits the learner's old (wrong) sentence clearly better.
/// </summary>
public sealed record FixItAttemptResultDto(
    string MistakeId,
    string TargetText,
    int AttemptNumber,
    bool Passed,
    bool IsFinal,
    IReadOnlyList<AiWordPronunciationDto> Words,
    AiPronunciationScoresDto Scores,
    string MasteryStatus,
    bool SaidOriginal = false);

/// <summary>
/// A mission goal of the call and whether the learner has done it. <paramref name="UnlockTurn"/> is the
/// learner turn from which the AI brings the goal up (goals are spread over the call).
/// </summary>
public sealed record AiObjectiveDto(string Text, bool Completed, int UnlockTurn = 1);

/// <summary>
/// Where the call stands: goals, turns used and whether it has reached its natural end.
/// Sent with the session and with every AI reply so the call screen can update.
/// </summary>
public sealed record AiCallStateDto(
    IReadOnlyList<AiObjectiveDto> Objectives,
    int UserTurnCount,
    int MaxUserTurns,
    bool IsExtended,
    bool CanExtend,
    bool HasEnded);

public sealed record AiPracticeSessionDto(
    long Id,
    string ScenarioId,
    string ScenarioTitle,
    string CefrLevel,
    IReadOnlyList<AiConversationTurnDto> Turns,
    string Status = "Active",
    int? OverallScore = null,
    DateTimeOffset? CompletedAt = null,
    AiCallStateDto? CallState = null);

public sealed record AiQuestionOptionDto(string Id, string Content);

public sealed record AiWorkoutQuestionDto(
    string Id,
    string SkillAreaName,
    string Type,
    string Prompt,
    IReadOnlyList<AiQuestionOptionDto> Options,
    IReadOnlyList<string> AcceptedAnswers,
    string Explanation,
    string? MistakeId = null,
    string? GrammarRuleTag = null,
    DateTimeOffset? SourceSessionCreatedAt = null);

public sealed record AiRoleplayPromptContext(
    string CefrLevel,
    string ScenarioTitle,
    string AiRole,
    string WeakSkillName,
    IReadOnlyList<string> LearningGoals,
    IReadOnlyList<string> ActiveWeaknesses,
    IReadOnlyList<(string Role, string Content)> RecentTurns,
    IReadOnlyList<AiObjectiveDto>? Objectives = null,
    int? TurnsLeftAfterThis = null,
    bool CloseWhenGoalsDone = true,
    bool IsGuided = false,
    int? CurrentTurn = null,
    // Call report only: the measured scores, so the feedback text agrees with the numbers shown.
    Common.SessionScores? MeasuredScores = null,
    // The character's name and a few facts about them (built-in scenarios only).
    Common.ScenarioPersona? Persona = null,
    // How many of the learner's latest turns in a row were silent or in Vietnamese (the partner then makes its question easier).
    int StuckTurns = 0,
    // Free chat: no scenario, goals or limit; the partner is a friend who follows the learner's lead (see FreeChat).
    bool IsFreeChat = false,
    // What the partner remembers about the student from earlier calls.
    IReadOnlyList<string>? MemoryNotes = null);

public sealed record GeminiRoleplayEvaluationResult(
    string StudentTranscript,
    AiTurnFeedbackDto Feedback,
    string AiReplyText,
    IReadOnlyList<string> SuggestedReplies,
    IReadOnlyList<int>? CompletedObjectives = null,
    string? AiReplyVi = null,
    IReadOnlyList<string>? SuggestedRepliesVi = null);

public sealed class AiRecordedMistakeItem
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public long SessionId { get; set; }
    public string MistakeType { get; set; } = "Grammar"; // Grammar | Vocabulary | Pronunciation
    public string OriginalExcerpt { get; set; } = string.Empty;
    public string CorrectedExcerpt { get; set; } = string.Empty;
    public string Explanation { get; set; } = string.Empty;
    public string GrammarRuleTag { get; set; } = string.Empty;
    public string MasteryStatus { get; set; } = "New"; // New | Reviewing | Mastered
    public int PracticeCount { get; set; } = 0;
    public int CorrectCount { get; set; } = 0;
    public int ConsecutiveCorrectCount { get; set; } = 0;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? LastPracticedAt { get; set; }

    /// <summary>When the last correct result was recorded: two correct results only count in a row on different days.</summary>
    public DateTimeOffset? LastCorrectAt { get; set; }

    /// <summary>
    /// The shared topic (<see cref="LearningCompanion.LearningTopics"/>) the mistake is recorded under: one mistake per topic, and the
    /// excerpts above are its latest example. Null for a mistake recorded before topics, until it is made again.
    /// </summary>
    public string? TopicCode { get; set; }

    /// <summary>
    /// How many times the student made it in calls since it was last opened: a mastered mistake made again counts from one. A mistake
    /// recorded before this was counted reads as once.
    /// </summary>
    public int OccurrenceCount { get; set; } = 1;

    /// <summary>The first and the latest time it was made. Null before topics: read <see cref="CreatedAt"/> instead.</summary>
    public DateTimeOffset? FirstSeenAt { get; set; }
    public DateTimeOffset? LastSeenAt { get; set; }

    /// <summary>
    /// The latest times it was made, newest first, at most five (a report that has it twice adds the time twice), so "made twice in the
    /// last 30 days" (plan 3.6) is read exactly. Emptied when a mastered mistake is reopened, as its count is. Empty for a mistake not made
    /// since this was kept, or written by a version that does not keep it: read <see cref="LastSeenAt"/> and <see cref="OccurrenceCount"/>.
    /// </summary>
    public List<DateTimeOffset> SeenAt { get; set; } = [];

    /// <summary>Different sentences with this mistake, at most three: the one in the excerpts above first, then the latest others.</summary>
    public List<AiMistakeExample> Examples { get; set; } = [];
}

/// <summary>A sentence the student said with the mistake, and the better wording.</summary>
public sealed record AiMistakeExample(string Original, string Corrected);

/// <summary>
/// The student's speaking memory (<c>LearningMemoryJson</c>). The "recurring mistakes" lines are worked out from the open mistakes
/// (<see cref="Common.MistakeMastery.ActiveWeaknesses"/>); a stored list is never read.
/// </summary>
public sealed class LearningMemoryPayload
{
    public string? LastMentorFeedback { get; set; }
    public List<AiRecordedMistakeItem> RecordedMistakes { get; set; } = [];

    /// <summary>
    /// For the older version of the app only. The app on main shares the database and, until it runs this code, still reads a stored
    /// "ActiveWeaknesses" list: every save writes the open mistakes' lines there, so that version keeps naming them. This version never
    /// reads the list back (the property has no setter, so a stored list is dropped on read). Remove it once main runs this code.
    /// </summary>
    [JsonPropertyName("ActiveWeaknesses")]
    public List<string> ActiveWeaknessesForOlderVersion
    {
        get
        {
            // The order of the lines does not depend on the moment it is worked out from (every priority halves at the same pace), so
            // the latest mistake's date serves and the payload needs no clock.
            var mistakes = RecordedMistakes.OfType<AiRecordedMistakeItem>().ToList();
            return mistakes.Count == 0 ? [] : Common.MistakeMastery.ActiveWeaknesses(mistakes, mistakes.Max(Common.MistakeMastery.LastSeen));
        }
    }

    /// <summary>The latest mistake-review sets whose answers were applied, newest first, so a set changes the mistakes once only.</summary>
    public List<string> SubmittedWorkoutIds { get; set; } = [];

    /// <summary>Short facts the partner learned about the student in past calls (see <see cref="Common.MemoryNotes"/>).</summary>
    public List<string> MemoryNotes { get; set; } = [];
}

/// <summary>
/// The stored report of a call (<c>SummaryFeedbackJson</c>). Gemini writes only the feedback text and
/// the mistakes; the scores are computed by <see cref="Common.SessionScoreCalculator"/> from measured
/// data, and the pronunciation summary is frozen here so the report reads the same every time.
/// Reports from before that change carry the scores Gemini guessed and no pronunciation part.
/// </summary>
public sealed record GeminiSessionSummaryResult(
    int OverallScore,
    int? FluencyScore,
    int? AccuracyScore,
    string EncouragingFeedback,
    IReadOnlyList<GeminiExtractedMistake> ExtractedMistakes,
    int? GoalsScore = null,
    AiSessionPronunciationDto? Pronunciation = null,
    bool ScoresMeasured = false,
    SpeakingLevelProgressDto? LevelProgress = null,
    // Facts about the student worth remembering next time (name, family, interests, plans); not shown in the report.
    IReadOnlyList<string>? MemoryNotes = null);

/// <param name="TopicCode">The shared topic the report picked from <see cref="LearningCompanion.LearningTopics"/>. Null in a report
/// written before topics, and never trusted as is (<see cref="Common.MistakeTopic"/>).</param>
public sealed record GeminiExtractedMistake(
    string MistakeType,
    string OriginalExcerpt,
    string CorrectedExcerpt,
    string Explanation,
    string GrammarRuleTag,
    string? TopicCode = null);

/// <summary>
/// A call report. <paramref name="FluencyScore"/> (measured speech fluency), <paramref name="AccuracyScore"/>
/// (share of English sentences that needed no correction) and <paramref name="GoalsScore"/> are null when
/// the call gave nothing to measure them on.
/// </summary>
public sealed record AiSessionSummaryDto(
    long SessionId,
    bool IsAbandoned,
    int OverallScore,
    int? FluencyScore,
    int? AccuracyScore,
    string EncouragingFeedback,
    IReadOnlyList<AiRecordedMistakeItem> NewMistakes,
    IReadOnlyList<AiRecordedMistakeItem> AllUnmasteredMistakes,
    AiSessionPronunciationDto? Pronunciation = null,
    IReadOnlyList<AiObjectiveDto>? Objectives = null,
    int? GoalsScore = null,
    bool ScoresMeasured = false,
    SpeakingLevelProgressDto? LevelProgress = null);

/// <summary>A sound that was weak several times during one session (from GOP phone scores).</summary>
public sealed record AiWeakSoundDto(
    string Phone,
    int AverageScore,
    int WeakCount,
    IReadOnlyList<string> ExampleWords);

/// <summary>Acoustic (GOP) pronunciation summary of a whole session.</summary>
public sealed record AiSessionPronunciationDto(
    int AverageScore,
    int AverageFluency,
    int ScoredTurns,
    IReadOnlyList<AiWeakSoundDto> WeakSounds);

/// <summary>A mistake-review set and its protected answer key. The key is null when the set is empty.</summary>
/// <param name="Topic">The topic whose mistakes the set puts first, when it was asked for one and has some of them.</param>
public sealed record AiMistakeWorkoutDto(IReadOnlyList<AiReviewQuestionDto> Questions, string? WorkoutToken, ReviewTopicDto? Topic = null);

/// <summary>
/// A question of a mistake-review set as the browser gets it: without its right answer or explanation, which a check of the answer
/// returns once it is given (slice 3.2).
/// </summary>
public sealed record AiReviewQuestionDto(
    string Id,
    string SkillAreaName,
    string Type,
    string Prompt,
    IReadOnlyList<AiQuestionOptionDto> Options,
    string? MistakeId = null,
    string? GrammarRuleTag = null,
    DateTimeOffset? SourceSessionCreatedAt = null);

/// <summary>The topic a mistake-review set puts first, named in both languages.</summary>
public sealed record ReviewTopicDto(string Code, string NameEn, string NameVi);

/// <summary>One answer of a mistake-review set, checked by the server as soon as it was given.</summary>
/// <param name="ChosenOptionId">The option that counts: the first one chosen for the question.</param>
public sealed record WorkoutAnswerCheckDto(
    string QuestionId,
    string ChosenOptionId,
    bool IsCorrect,
    IReadOnlyList<string> AcceptedAnswers,
    string? Explanation);

/// <summary>The option the student chose for one question of a mistake-review set, or null when none was chosen.</summary>
public sealed record WorkoutAnswerInput(string QuestionId, string? OptionId);

public sealed record WorkoutMasteryUpdateSummaryDto(
    int TotalSubmitted,
    int MasteredCount,
    int ReviewingCount,
    IReadOnlyList<string> NewlyMasteredTags);

/// <summary>A question exactly as the AI wrote it, before the server checks it.</summary>
/// <param name="AnswerWords">gap_fill: the words of the evidence sentence to blank out, in sentence order.</param>
/// <param name="OptionSentenceIds">order: for each option, the evidence sentence it restates (same order as the options).</param>
public sealed record GeneratedListeningQuestion(
    string Kind,
    string Question,
    List<string> Options,
    int CorrectIndex,
    List<string> EvidenceSentenceIds,
    string Explanation,
    List<string>? AnswerWords = null,
    List<string>? OptionSentenceIds = null);

/// <summary>
/// One try at a question: the option chosen (multiple choice, word choice), the options in the order the student put
/// them (order), or what the student typed (gap fill: one entry per gap; dictation: one entry, the sentence).
/// </summary>
public sealed record ListeningResponseInput(
    int? Choice = null,
    IReadOnlyList<int>? Order = null,
    IReadOnlyList<string>? Texts = null);

/// <summary>
/// What the student did for one question: a first try and, if it was wrong, a second. <c>First</c>/<c>Second</c> carry
/// any kind of answer; <c>FirstChoice</c>/<c>SecondChoice</c> are the older form for a chosen option, still accepted.
/// </summary>
public sealed record ListeningQuizAnswerInput(
    string QuestionId,
    int? FirstChoice = null,
    int? SecondChoice = null,
    ListeningResponseInput? First = null,
    ListeningResponseInput? Second = null);

/// <summary>
/// A saved attempt. <c>BestFirstTryCorrect</c> of <c>BestTotalQuestions</c> is the student's best attempt at this
/// video (see <c>ListeningScores.Best</c>): both numbers come from the same attempt, because every quiz
/// has its own number of questions.
/// </summary>
public sealed record ListeningQuizAttemptResultDto(
    int TotalQuestions,
    int FirstTryCorrect,
    int FinalCorrect,
    int BestFirstTryCorrect,
    int Attempts,
    int BestTotalQuestions);

/// <summary>
/// A student's results for one video, for the badges in the listening lobby. <c>Title</c> and <c>ChannelTitle</c>
/// come from the listening library (empty for a video no longer in it).
/// A video opened but not finished has <c>Attempts</c> 0, no <c>LastAttemptAt</c> and no score.
/// <c>BestFirstTryCorrect</c> of <c>TotalQuestions</c> is the best attempt (both from that one attempt).
/// <c>LastOpenedAt</c> is the latest time the student opened or finished the video.
/// </summary>
public sealed record ListeningQuizResultItemDto(
    string VideoId,
    int Attempts,
    int BestFirstTryCorrect,
    int TotalQuestions,
    DateTimeOffset? LastAttemptAt,
    DateTimeOffset LastOpenedAt,
    string Title,
    string ChannelTitle,
    int DictationAttempts = 0,
    int BestDictationCorrectWords = 0,
    int BestDictationTotalWords = 0);

/// <summary>
/// One sentence of a dictation: its transcript id, its text (for the feedback shown right after typing it; the saved
/// grade is worked out again on the server) and the clip to play, a little wider than the sentence so no sound is cut.
/// </summary>
public sealed record ListeningDictationItemDto(string Id, string Text, double StartSeconds, double EndSeconds, int WordCount);

/// <summary>
/// The whole script of a video to type, sentence by sentence, at the student's <c>CefrLevel</c>. <c>DictationId</c> is
/// sent back with the typing, so one dictation is saved at most once. A sentence may be played again as often as the
/// student likes.
/// </summary>
public sealed record ListeningDictationDto(
    string VideoId,
    string Title,
    string ChannelTitle,
    string CefrLevel,
    IReadOnlyList<ListeningDictationItemDto> Items,
    string DictationId);

/// <summary>What the student typed for one sentence, how often they replayed it and whether they asked for the hint.</summary>
public sealed record ListeningDictationAnswerInput(string Id, string? Text, int Replays = 0, bool HintUsed = false);

/// <summary>
/// One word of the sentence (as compared: lower case, contractions written out, numbers in figures), what was typed in
/// its place (null: nothing) and <c>Status</c>: <c>correct</c> or the category of the mistake (see <c>ListeningDictation.Categories</c>).
/// </summary>
public sealed record ListeningDictationWordDto(string Word, string? Typed, string Status);

/// <summary>One graded sentence. <c>Extra</c> are typed words that match nothing in it.</summary>
public sealed record ListeningDictationSentenceResultDto(
    string Id,
    string Text,
    string Typed,
    bool Correct,
    int CorrectWords,
    int TotalWords,
    IReadOnlyList<ListeningDictationWordDto> Words,
    IReadOnlyList<string> Extra,
    int Replays,
    bool HintUsed);

/// <summary>How many mistakes of one category a dictation has (<c>extra</c> for typed words that match nothing), with examples.</summary>
public sealed record ListeningDictationMistakeCountDto(string Category, int Count, IReadOnlyList<string> Examples);

/// <summary>
/// A saved dictation: its sentences graded word by word, the mistakes by category, and the student's best at this video
/// by share of words (<c>BestCorrectWords</c> of <c>BestTotalWords</c>, both from that one attempt).
/// </summary>
public sealed record ListeningDictationResultDto(
    int TotalSentences,
    int CorrectSentences,
    int TotalWords,
    int CorrectWords,
    IReadOnlyList<ListeningDictationSentenceResultDto> Sentences,
    IReadOnlyList<ListeningDictationMistakeCountDto> Mistakes,
    int BestCorrectWords,
    int BestTotalWords,
    int Attempts);


/// <summary>The reviewer's verdict on one question.</summary>
public sealed record ListeningQuestionReview(string QuestionId, bool Keep, string? Reason);

/// <summary>
/// One checked comprehension question. <c>StartSeconds</c>/<c>EndSeconds</c> are where the answer is said
/// (one to three consecutive sentences, <c>EvidenceSentenceCount</c> of them), so the student can replay
/// just that part. A saved question with a count of 0 was written before evidence could span sentences.
/// </summary>
/// <remarks>
/// The kinds (see <c>ListeningQuizRules</c>): <c>multiple_choice</c> (four options about the meaning),
/// <c>word_choice</c> (which of four similar-sounding words fills <c>GapText</c>), <c>gap_fill</c> (type the words
/// missing from <c>GapText</c>; <c>Answers</c> holds them), <c>dictation</c> (type the whole evidence sentence;
/// <c>Answers</c> holds it) and <c>order</c> (put <c>Options</c> in the order the speaker says them;
/// <c>CorrectOrder</c> lists option indices in that order). <c>CorrectIndex</c> is -1 when the kind has no single option.
/// <para>
/// The answers are sent with the question on purpose: the page says right or wrong the moment the student answers,
/// with no round trip, and this is self-practice. A student can read them in the browser's developer tools; what they
/// cannot do is change the saved score. The server grades from the protected answer key in the quiz token, and each
/// token is saved at most once.
/// </para>
/// </remarks>
public sealed record ListeningQuizQuestionDto(
    string Id,
    string Kind,
    string Question,
    IReadOnlyList<string> Options,
    int CorrectIndex,
    string Explanation,
    string EvidenceText,
    double StartSeconds,
    double EndSeconds,
    int EvidenceSentenceCount = 0,
    string? GapText = null,
    IReadOnlyList<string>? Answers = null,
    IReadOnlyList<int>? CorrectOrder = null);

/// <summary>
/// A quiz written for one student when they start a video, at <c>CefrLevel</c> (their level at that moment). It is not
/// saved; <c>QuizToken</c> is its protected answer key, sent back with the answers so the server can grade them.
/// </summary>
public sealed record ListeningQuizDto(
    string VideoId,
    string Title,
    string ChannelTitle,
    double CoveredUntilSeconds,
    bool CoversWholeVideo,
    IReadOnlyList<ListeningQuizQuestionDto> Questions,
    string CefrLevel,
    string QuizToken);

/// <summary>A video of the listening library, as the lobby lists it.</summary>
public sealed record ListeningVideoDto(
    string VideoId,
    string Title,
    string ChannelTitle,
    string CefrLevel,
    string Topic,
    string Description,
    int DurationSeconds);

/// <summary>One sentence of a video, with where it sits in the video.</summary>
public sealed record TranscriptSentenceDto(string Id, string Text, double StartSeconds, double EndSeconds);

/// <summary>A whole video cut into sentences, from its own English captions.</summary>
public sealed record VideoTranscriptDto(
    string VideoId,
    string Title,
    string ChannelTitle,
    bool IsAutoGenerated,
    IReadOnlyList<TranscriptSentenceDto> Sentences);

public sealed record StudentAiPracticeSessionSummaryDto(
    long Id,
    string ScenarioId,
    string ScenarioTitle,
    string AiRole,
    string CefrLevel,
    string Status,
    int? OverallScore,
    int TurnsCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset? CompletedAt,
    int MaxUserTurns = 0,
    int GoalsDone = 0,
    int GoalsTotal = 0);

public sealed record StudentAiPracticeSessionDetailDto(
    long Id,
    string ScenarioId,
    string ScenarioTitle,
    string AiRole,
    string CefrLevel,
    string Status,
    int? OverallScore,
    DateTimeOffset CreatedAt,
    DateTimeOffset? CompletedAt,
    IReadOnlyList<AiConversationTurnDto> Turns,
    AiSessionSummaryDto? Summary);

public static class StudentAiMemoryHelper
{
    public static string Truncate(string? value, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value)) return string.Empty;
        var trimmed = value.Trim();
        return trimmed.Length <= maxLength ? trimmed : trimmed[..maxLength];
    }

    public static void SmartEvictMistakes(List<AiRecordedMistakeItem> mistakes, int maxAllowed = 30)
    {
        if (mistakes.Count <= maxAllowed) return;

        // Evict oldest Mastered mistakes first
        var mastered = mistakes
            .Where(m => string.Equals(m.MasteryStatus, "Mastered", StringComparison.OrdinalIgnoreCase))
            .OrderBy(m => m.CreatedAt)
            .ToList();

        while (mistakes.Count > maxAllowed && mastered.Count > 0)
        {
            var toRemove = mastered[0];
            mastered.RemoveAt(0);
            mistakes.Remove(toRemove);
        }

        // If still over limit, evict oldest mistakes overall
        while (mistakes.Count > maxAllowed)
        {
            var oldest = mistakes.OrderBy(m => m.CreatedAt).First();
            mistakes.Remove(oldest);
        }
    }
}
