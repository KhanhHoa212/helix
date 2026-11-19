using Helix.Application.Contracts.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.LearningCompanion;

/// <summary>One page of a rebuild. Call again with <see cref="NextAfterStudentId"/> until it is null.</summary>
/// <param name="Rebuilt">Students whose state was computed from the ledger and saved.</param>
/// <param name="Skipped">Students with no evidence, or whose saved state was already built from more evidence.</param>
/// <param name="Failed">Students whose refresh failed (logged); their ledger is intact, so running the rebuild again is safe.</param>
public sealed record RebuildLearningStateResult(int Rebuilt, int Skipped, int Failed, long? NextAfterStudentId);

/// <summary>
/// Recomputes the skill state of students from the evidence ledger. Used after the policy changes, or to repair a state
/// that a failed refresh left behind. It only reads the ledger and rewrites the derived state, so it is safe to repeat.
/// </summary>
public static class LearningStateRebuilder
{
    public const int MaxPageSize = 100;

    /// <param name="studentId">Rebuild only this student. Null rebuilds, a page at a time, every student that has evidence.</param>
    /// <param name="afterStudentId">Continue after this student id (the previous page's <c>NextAfterStudentId</c>).</param>
    public static async Task<RebuildLearningStateResult> RebuildAsync(
        IApplicationDbContext db,
        long? studentId,
        long afterStudentId,
        int take,
        DateTimeOffset now,
        CancellationToken cancellationToken,
        ILogger? logger = null)
    {
        take = Math.Clamp(take, 1, MaxPageSize);
        long[] ids;
        if (studentId is long only)
            ids = [only];
        else
            ids = (await db.LearningEvidenceLedger.AsNoTracking()
                    .Where(e => e.StudentId > afterStudentId)
                    .Select(e => e.StudentId).Distinct().OrderBy(id => id).Take(take)
                    .ToListAsync(cancellationToken)).ToArray();

        int rebuilt = 0, skipped = 0, failed = 0;
        foreach (var id in ids)
        {
            switch (await LearningStateWriter.RefreshAsync(db, id, now, cancellationToken, logger))
            {
                case LearningStateOutcome.Written: rebuilt++; break;
                case LearningStateOutcome.Failed: failed++; break;
                default: skipped++; break;
            }
        }

        long? next = studentId is null && ids.Length == take ? ids[^1] : null;
        return new RebuildLearningStateResult(rebuilt, skipped, failed, next);
    }
}
