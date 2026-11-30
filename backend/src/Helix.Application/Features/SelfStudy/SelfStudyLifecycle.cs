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

    /// <summary>Leaves a session. Nothing of it counts toward the profile.</summary>
    public static void Abandon(SelfStudySession session, DateTimeOffset now) => End(session, SelfStudyStatuses.Abandoned, now);

    private static void End(SelfStudySession session, string status, DateTimeOffset now)
    {
        session.Status = status;
        session.EndedAt = now;
        session.UpdatedAt = now;
    }
}
