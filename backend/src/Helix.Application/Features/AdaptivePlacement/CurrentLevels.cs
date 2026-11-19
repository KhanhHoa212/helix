using Helix.Application.Contracts.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>Reads the finished placement results of some students and applies <see cref="CurrentLevelRule"/> to each.</summary>
internal static class CurrentLevels
{
    /// <summary>
    /// The current level of each given student who has at least one finished result. Every result counts, whatever program the caller
    /// is looking at: a level belongs to the student, not to a filter. Only a finished test has a result, so a cancelled one never counts.
    /// A student with no result is absent from the answer.
    /// </summary>
    internal static async Task<Dictionary<long, CurrentLevel>> ForStudentsAsync(
        IApplicationDbContext db, IReadOnlyCollection<long> studentIds, CancellationToken ct)
    {
        if (studentIds.Count == 0) return [];
        var ids = studentIds.ToArray();
        var rows = await (from result in db.ResultEstimates.AsNoTracking()
                join attempt in db.AssessmentAttempts.AsNoTracking() on result.AttemptId equals attempt.Id
                where result.IsCurrent && ids.Contains(attempt.StudentId) &&
                      AdaptivePlacementPolicy.SupportedAlgorithms.Contains(result.MethodVersion)
                select new { attempt.StudentId, AttemptId = attempt.Id, result.CreatedAt, result.EstimatedCefr, result.MethodVersion })
            .ToListAsync(ct);
        return rows.GroupBy(r => r.StudentId).ToDictionary(g => g.Key, g => CurrentLevelRule.Resolve(
            g.Select(r => new LevelResult(r.AttemptId, r.CreatedAt, r.EstimatedCefr,
                AdaptivePlacementPolicy.KindOf(r.MethodVersion) == AdaptivePlacementPolicy.AlgorithmKind.V3))));
    }

    internal static async Task<CurrentLevel> ForStudentAsync(IApplicationDbContext db, long studentId, CancellationToken ct) =>
        (await ForStudentsAsync(db, [studentId], ct)).GetValueOrDefault(studentId) ?? CurrentLevel.None;
}
