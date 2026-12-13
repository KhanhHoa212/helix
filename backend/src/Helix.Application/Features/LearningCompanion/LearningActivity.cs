using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.LearningCompanion;

/// <param name="Added">Ledger rows this activity added; 0 when it had nothing new to say (or the ledger table does not exist yet).</param>
/// <param name="State">How the skill state rebuild went, or null when nothing was added and so nothing had to be rebuilt.</param>
public sealed record LearningActivityOutcome(int Added, LearningStateOutcome? State);

/// <summary>
/// The one way a graded activity records what it showed about the student. Its ledger rows join the caller's unit of work and are
/// committed by the caller's own save, together with the activity itself, so the result and its evidence stand or fall together;
/// then the skill state is rebuilt from the ledger. Placement, self-study and the speaking level still write through their own code.
/// </summary>
public static class LearningActivity
{
    /// <summary>
    /// Adds <paramref name="evidence"/> (a row whose key is already recorded is skipped), runs <paramref name="save"/>, then rebuilds the skill
    /// state when a row was added. A failed save propagates and records nothing; a failed rebuild is logged and leaves the ledger, the truth,
    /// intact, so a rebuild repairs it.
    /// </summary>
    public static async Task<LearningActivityOutcome> RecordAsync(
        IApplicationDbContext db,
        long studentId,
        IReadOnlyCollection<LearningEvidenceDraft> evidence,
        Func<CancellationToken, Task> save,
        DateTimeOffset now,
        CancellationToken cancellationToken,
        ILogger? logger = null)
    {
        if (evidence.Any(draft => draft.StudentId != studentId))
            throw new ArgumentException("Every evidence row must belong to the student whose activity it records.", nameof(evidence));

        var added = evidence.Count == 0 ? 0 : await LearningEvidenceRecorder.AddManyAsync(db, evidence, now, cancellationToken);
        await save(cancellationToken);
        if (added == 0) return new LearningActivityOutcome(0, null);

        var state = await LearningStateWriter.RefreshAsync(db, studentId, now, cancellationToken, logger);
        return new LearningActivityOutcome(added, state);
    }

    /// <summary>
    /// The row for a practice result on one skill: scored once the skill had enough answers to say something
    /// (<see cref="CompanionEvidencePolicy.MinScoredAnswers"/>), otherwise engagement only, which shows the student practised and moves no score.
    /// </summary>
    public static LearningEvidenceDraft Practice(
        long studentId,
        string source,
        string sourceRef,
        string skill,
        int answered,
        int correct,
        DateTimeOffset occurredAt,
        string idempotencyKey,
        object detail,
        CompanionEvidencePolicy? policy = null)
    {
        if (answered < 1 || correct < 0 || correct > answered)
            throw new ArgumentException("A practice result needs at least one answer and no more right answers than answers.");

        var scored = answered >= (policy ?? CompanionEvidencePolicy.Default).MinScoredAnswers;
        return new LearningEvidenceDraft(
            studentId,
            source,
            sourceRef,
            skill,
            scored ? EvidenceFinality.Provisional : EvidenceFinality.Engagement,
            scored ? (decimal)correct / answered : null,
            occurredAt,
            idempotencyKey,
            DetailJson: JsonSerializer.Serialize(detail, LearningStateWriter.Json));
    }
}
