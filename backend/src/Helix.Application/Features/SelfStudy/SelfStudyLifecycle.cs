using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;

namespace Helix.Application.Features.SelfStudy;

/// <summary>How a session ends. Neither method saves: ending joins the unit of work that caused it.</summary>
public static class SelfStudyLifecycle
{
    /// <summary>
    /// Finishes a session that has at least one answer and adds its one ledger row, so the result and the evidence commit
    /// together. The row's key is the session's, so it can never be counted twice. The session and its row are dated by its last
    /// answer (<see cref="PractisedUntil"/>), not by the moment it is closed.
    /// </summary>
    public static async Task CompleteAsync(IApplicationDbContext db, SelfStudySession session, DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var endedAt = PractisedUntil(session, now);
        End(session, SelfStudyStatuses.Completed, endedAt, now);
        if (SelfStudyScoring.Evidence(session, session.Items.ToList(), endedAt) is { } evidence)
            await LearningEvidenceRecorder.AddAsync(db, evidence, now, cancellationToken);
    }

    /// <summary>
    /// When the student last answered in the session, never later than <paramref name="now"/>; <paramref name="now"/> without an answer.
    /// A set left open is closed later (the Learning Hub closes it, or a new set of the skill does), sometimes the next day or after
    /// a new placement: it still belongs to the day it was practised on, for the daily plan and the study streak, and to the level
    /// it was practised at.
    /// </summary>
    public static DateTimeOffset PractisedUntil(SelfStudySession session, DateTimeOffset now) =>
        session.Items.Max(i => i.AnsweredAt) is { } answered && answered < now ? answered : now;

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
    public static void Abandon(SelfStudySession session, DateTimeOffset now) => End(session, SelfStudyStatuses.Abandoned, now, now);

    /// <param name="endedAt">When the session counts as ended.</param>
    /// <param name="now">When it is changed: the concurrency token always moves.</param>
    private static void End(SelfStudySession session, string status, DateTimeOffset endedAt, DateTimeOffset now)
    {
        session.Status = status;
        session.EndedAt = endedAt;
        session.UpdatedAt = now;
    }
}
