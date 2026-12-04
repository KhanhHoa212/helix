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

    /// <summary>
    /// Every finished result of one student, in one statement, so a screen that needs the current level, the latest result and the
    /// evidence of the best one does not read the same rows three times. The evidence JSON only when asked for.
    /// </summary>
    internal static Task<List<StudentResult>> ResultsOfAsync(IApplicationDbContext db, long studentId, bool withEvidence,
        CancellationToken ct) =>
        (from result in db.ResultEstimates.AsNoTracking()
            join attempt in db.AssessmentAttempts.AsNoTracking() on result.AttemptId equals attempt.Id
            where result.IsCurrent && attempt.StudentId == studentId &&
                  AdaptivePlacementPolicy.SupportedAlgorithms.Contains(result.MethodVersion)
            select new StudentResult(attempt.Id, result.Id, result.CreatedAt, result.EstimatedCefr, result.MethodVersion,
                result.EstimationStatus, withEvidence ? result.EvidenceSummaryJson : null))
        .ToListAsync(ct);

    /// <summary>The current level by <see cref="CurrentLevelRule"/>, as <see cref="ForStudentAsync"/> gives it.</summary>
    internal static CurrentLevel Of(IReadOnlyCollection<StudentResult> results) =>
        results.Count == 0
            ? CurrentLevel.None
            : CurrentLevelRule.Resolve(results.Select(r => new LevelResult(r.AttemptId, r.CreatedAt, r.EstimatedCefr,
                AdaptivePlacementPolicy.KindOf(r.MethodVersion) == AdaptivePlacementPolicy.AlgorithmKind.V3)));

    /// <summary>The newest result, as <see cref="AdaptivePlacementViews.LatestResultAsync"/> picks it.</summary>
    internal static StudentResult? Latest(IEnumerable<StudentResult> results) =>
        results.OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.ResultId).FirstOrDefault();
}

/// <summary>One finished placement result of a student.</summary>
internal sealed record StudentResult(long AttemptId, long ResultId, DateTimeOffset CreatedAt, string? EstimatedCefr, string MethodVersion,
    string EstimationStatus, string? EvidenceJson);
