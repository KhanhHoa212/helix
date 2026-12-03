using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;

namespace Helix.Application.Features.SelfStudy;

/// <summary>How a session ends. Neither method saves: ending joins the unit of work that caused it.</summary>
public static class SelfStudyLifecycle
{
    /// <summary>
    /// Finishes a session that has at least one answer and adds its one ledger row, so the result and the evidence commit
    /// together. The row's key is the session's, so it can never be counted twice.
    /// </summary>
    public static async Task CompleteAsync(IApplicationDbContext db, SelfStudySession session, DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        End(session, SelfStudyStatuses.Completed, now);
        if (SelfStudyScoring.Evidence(session, session.Items.ToList(), now) is { } evidence)
            await LearningEvidenceRecorder.AddAsync(db, evidence, now, cancellationToken);
    }

    /// <summary>
    /// Ends a session the student walked away from: with at least one answer it counts as ended early (its answered questions
    /// are met and scored), with none it is dropped and its questions are new again. Returns true when it was counted.
    /// </summary>
    public static async Task<bool> LeaveAsync(IApplicationDbContext db, SelfStudySession session, DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        if (session.Items.All(i => i.AnsweredAt is null))
        {
            Abandon(session, now);
            return false;
        }
        await CompleteAsync(db, session, now, cancellationToken);
        return true;
    }

    /// <summary>
    /// An open session made a moment ago and not touched yet: a second tap on Start, which should get the same session back
    /// rather than end it.
    /// </summary>
    public static bool IsFreshAndUntouched(SelfStudySession session, DateTimeOffset now) =>
        session.Items.All(i => i.AnsweredAt is null) && now - session.CreatedAt < TimeSpan.FromSeconds(30);

    /// <summary>Leaves a session. Nothing of it counts toward the profile.</summary>
    public static void Abandon(SelfStudySession session, DateTimeOffset now) => End(session, SelfStudyStatuses.Abandoned, now);

    private static void End(SelfStudySession session, string status, DateTimeOffset now)
    {
        session.Status = status;
        session.EndedAt = now;
        session.UpdatedAt = now;
    }
}
