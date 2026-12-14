using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// The student's speaking level: where it starts (A1), how a finished call is judged, and when it goes up. The level lives in the
/// learning ledger and is read from there (the skill-state JSON is only a display copy that can lag behind).
/// Every call adds one <c>SpeakingSession</c> row (Provisional with its score, or Engagement when the call cannot be compared). A valid
/// call also adds its Grammar and Pronunciation parts as two more <c>SpeakingSession</c> rows on those skills (see <see cref="PartRows"/>).
/// A level row is Final and comes only from <see cref="AssessAsync"/>: A1 once the first valid call is done, then one band up each
/// time the last <see cref="WindowSessions"/> valid calls at the current level average at least <see cref="PromoteAverage"/> with none
/// below <see cref="FloorScore"/>. The level never goes down. The numbers are a starting point nobody has calibrated yet.
/// </summary>
public static class SpeakingProgression
{
    public const string Start = "A1";
    public const int WindowSessions = 3;
    public const int PromoteAverage = 75;
    public const int FloorScore = 60;

    /// <summary>A call this short says too little about speaking to count.</summary>
    private const int MinHeardTurns = 4;
    private const int MinPronunciationTurns = 3;
    private const int MinGrammarTurns = 2;

    private static readonly string[] Ladder = ["A1", "A2", "B1", "B2", "C1", "C2"];

    // A fixed set of locks instead of one per student: no growth and nothing to clean up. It serialises the check-and-promote of
    // one student inside this process (like the report's own in-progress guard); the unique ledger key stops a double promotion otherwise.
    private static readonly SemaphoreSlim[] Gates = Enumerable.Range(0, 64).Select(_ => new SemaphoreSlim(1, 1)).ToArray();

    /// <summary>Takes the student's lock; the caller releases it in a <c>finally</c>, after the rows are saved.</summary>
    public static async Task<SemaphoreSlim> EnterAsync(long studentId, CancellationToken cancellationToken)
    {
        var gate = Gates[(int)(studentId % Gates.Length)];
        await gate.WaitAsync(cancellationToken);
        return gate;
    }

    /// <summary>The level a student's next call is held at: the highest level row in the ledger, or A1 when there is none.</summary>
    public static async Task<string> LevelAsync(IApplicationDbContext db, long studentId, CancellationToken cancellationToken)
    {
        if (!await db.HasLearningLedgerSchemaAsync(cancellationToken)) return Start;
        var bands = await db.LearningEvidenceLedger.AsNoTracking()
            .Where(e => e.StudentId == studentId && e.Skill == CompanionSkills.Speaking && e.Source == EvidenceSources.SpeakingAssessment
                        && e.Finality == nameof(EvidenceFinality.Final) && e.CefrBand != null)
            .Select(e => e.CefrBand!)
            .ToListAsync(cancellationToken);
        return LevelOf(bands);
    }

    /// <summary>The level for the bands the speaking assessments gave: the highest one, or <see cref="Start"/> without any.</summary>
    public static string LevelOf(IEnumerable<string?> bands) =>
        bands.Select(b => ListeningLevel.Normalize(b)).Where(b => b is not null).Select(b => b!)
            .OrderByDescending(b => Array.IndexOf(Ladder, b)).FirstOrDefault() ?? Start;

    /// <summary>How hard the call should be at a level, as the prompts state it: the communicative task, the support given and what to expect back.</summary>
    public static string Describe(string? level) => ListeningLevel.Normalize(level) switch
    {
        "A2" => "A2. Simple everyday tasks (routines, plans, likes). Short sentences. Give a hint when the student is stuck. Ask 'why' only when the answer is easy.",
        "B1" => "B1. Tell a short experience, give reasons and opinions, solve a small problem. Light support only. Follow up with 'why' or 'what happened'. Natural pace, common phrasal verbs.",
        "B2" => "B2. Explain and justify opinions, compare options, handle a hypothetical or a disagreement. Little support. Expect connected answers of several sentences. Natural idioms and an occasional unexpected turn.",
        "C1" => "C1. Abstract or professional topics: evaluate, persuade, handle a complication. No support unless asked. Natural fluent pace. Challenge vague answers.",
        "C2" => "C2. Nuanced argument, tone and register, implied meaning. Push for precise, flexible wording. Treat the student as an equal.",
        _ => "A1. Very short, familiar topics. One easy question at a time, with either/or choices. Heavy support. Accept one-word or one-short-sentence answers. Simple words, no idioms.",
    };

    /// <summary>The level after <paramref name="level"/>, or null at the top.</summary>
    public static string? Next(string level)
    {
        var i = Array.IndexOf(Ladder, level);
        return i >= 0 && i < Ladder.Length - 1 ? Ladder[i + 1] : null;
    }

    /// <summary>
    /// Adds the ledger rows of a finished call to the caller's unit of work (it does not save) and says where the student stands.
    /// Null when the ledger does not exist yet. Call it inside <see cref="EnterAsync"/> and save before releasing.
    /// </summary>
    public static async Task<SpeakingLevelProgressDto?> AssessAsync(
        IApplicationDbContext db,
        Domain.Entities.AiPracticeSession session,
        SessionScores scores,
        AiSessionPronunciationDto? pronunciation,
        IReadOnlyCollection<AiTurnFeedbackDto?> userFeedback,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        if (!await db.HasLearningLedgerSchemaAsync(cancellationToken)) return null;

        var studentId = session.StudentId;
        var level = await LevelAsync(db, studentId, cancellationToken);
        var sessionLevel = ListeningLevel.Normalize(session.CefrLevel) ?? level;
        var sessionKey = $"speaking:{session.Id}";

        // Valid: every part of the score was measured, so the scores of different calls can be compared.
        // Not too strict: speaking some Vietnamese, or one stray remark, never costs a call. Only a call that is mostly Vietnamese
        // (more than half of the heard turns) or has repeated inappropriate talk is left out.
        var heard = AiCallPlan.CountUserTurns(session.Turns);
        // The scores must stand for the call: at least half of the turns the student really tried to answer in English by voice were scored.
        // Turns that could not be scored (unclear speech, a failed scoring job) stay in the count; typed messages, silence and Vietnamese turns are left out.
        var attempts = session.Turns.Count(t => t.Role == "user" && t.AudioStorageKey is not null && t.Content != AiCallPlan.NoSpeechTranscript
            && !AiCallPlan.IsLanguageBridge(AiPracticeJson.Read<AiTurnFeedbackDto>(t.FeedbackJson)));
        var valid = heard >= MinHeardTurns
            && userFeedback.Count(AiCallPlan.IsLanguageBridge) * 2 <= heard
            && userFeedback.Count(f => f?.Inappropriate == true) < 2
            && pronunciation is { } p && p.ScoredTurns >= MinPronunciationTurns && p.ScoredTurns * 2 >= attempts
            && scores.Pronunciation is not null && scores.Fluency is not null && scores.Goals is not null
            && scores.Grammar is not null && scores.GrammarCheckedTurns >= MinGrammarTurns;

        await LearningEvidenceRecorder.AddAsync(db, new LearningEvidenceDraft(
            studentId, EvidenceSources.SpeakingSession, session.Id.ToString(), CompanionSkills.Speaking,
            valid ? EvidenceFinality.Provisional : EvidenceFinality.Engagement,
            valid ? scores.Overall / 100m : null, now, sessionKey,
            DetailJson: JsonSerializer.Serialize(new { level = sessionLevel, valid })), now, cancellationToken);
        if (valid)
            await LearningEvidenceRecorder.AddManyAsync(db, PartRows(studentId, session.Id, scores, pronunciation!, sessionLevel, now), now,
                cancellationToken);

        // The calls that count toward this level: the two before this one, read from the ledger, plus this one.
        var previous = (await db.LearningEvidenceLedger.AsNoTracking()
                .Where(e => e.StudentId == studentId && e.Skill == CompanionSkills.Speaking && e.Source == EvidenceSources.SpeakingSession
                            && e.Finality == nameof(EvidenceFinality.Provisional) && e.ScoreRatio != null && e.IdempotencyKey != sessionKey)
                .OrderByDescending(e => e.OccurredAt).Take(10)
                .Select(e => new { e.ScoreRatio, e.DetailJson }).ToListAsync(cancellationToken))
            .Where(e => LevelOf(e.DetailJson) == level)
            .Select(e => (int)Math.Round(e.ScoreRatio!.Value * 100m)).Take(WindowSessions - 1).ToList();

        // A call that began at an older level (it ended after the student moved up) is recorded but does not count toward the new one.
        var counts = valid && sessionLevel == level;
        var window = counts ? previous.Append(scores.Overall).ToList() : previous;
        int? average = window.Count > 0 ? (int)Math.Round(window.Average()) : null;

        if (!counts) return new SpeakingLevelProgressDto(level, false, window.Count, average);

        // The first valid call tells the profile that speaking has been measured: A1 is where everyone starts.
        var measured = await db.LearningEvidenceLedger.AsNoTracking().AnyAsync(e => e.StudentId == studentId && e.Skill == CompanionSkills.Speaking
            && e.Source == EvidenceSources.SpeakingAssessment && e.Finality == nameof(EvidenceFinality.Final), cancellationToken);
        if (!measured) await AddLevelAsync(db, studentId, Start, scores.Overall, session.Id, now, cancellationToken);

        var next = Next(level);
        if (next is not null && window.Count >= WindowSessions && average >= PromoteAverage && window.Min() >= FloorScore
            && await AddLevelAsync(db, studentId, next, average.Value, session.Id, now, cancellationToken))
            return new SpeakingLevelProgressDto(next, true, window.Count, average);

        return new SpeakingLevelProgressDto(level, false, window.Count, average);
    }

    /// <summary>
    /// What a valid call measured about two other skills: the share of the student's sentences that needed no correction (Grammar) and the
    /// pronunciation service's average (Pronunciation). They are estimates and set no level; the policy gives the grammar part less weight,
    /// because a call only checks the sentences the student happened to say (decision D2).
    /// </summary>
    internal static IReadOnlyList<LearningEvidenceDraft> PartRows(long studentId, long sessionId, SessionScores scores,
        AiSessionPronunciationDto pronunciation, string level, DateTimeOffset now) =>
    [
        Part(studentId, sessionId, CompanionSkills.Grammar, scores.Grammar!.Value, now,
            new { level, checkedTurns = scores.GrammarCheckedTurns, cleanTurns = scores.GrammarCleanTurns }),
        Part(studentId, sessionId, CompanionSkills.Pronunciation, scores.Pronunciation!.Value, now,
            new { level, scoredTurns = pronunciation.ScoredTurns }),
    ];

    private static LearningEvidenceDraft Part(long studentId, long sessionId, string skill, int score, DateTimeOffset now, object detail) =>
        new(studentId, EvidenceSources.SpeakingSession, sessionId.ToString(), skill, EvidenceFinality.Provisional,
            Math.Clamp(score, 0, 100) / 100m, now, $"speaking:{sessionId}:{skill}", DetailJson: JsonSerializer.Serialize(detail));

    private static Task<bool> AddLevelAsync(
        IApplicationDbContext db, long studentId, string band, int score, long sessionId, DateTimeOffset now, CancellationToken cancellationToken) =>
        LearningEvidenceRecorder.AddAsync(db, new LearningEvidenceDraft(
            studentId, EvidenceSources.SpeakingAssessment, sessionId.ToString(), CompanionSkills.Speaking, EvidenceFinality.Final,
            score / 100m, now, $"speaking-level:{studentId}:{band}", CefrBand: band), now, cancellationToken);

    private static string? LevelOf(string detailJson)
    {
        try
        {
            using var document = JsonDocument.Parse(detailJson);
            return document.RootElement.TryGetProperty("level", out var level) && level.ValueKind == JsonValueKind.String ? level.GetString() : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
