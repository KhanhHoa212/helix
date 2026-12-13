using Helix.Application.Contracts.Persistence;
using Helix.Domain.Enums;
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

    /// <summary>
    /// The student's finished results and the tests they have open, in one statement (UNION ALL): the placement availability needs
    /// both on every read. The result part goes first, so its typed columns give the open part's nulls their database type.
    /// </summary>
    internal static async Task<(List<OpenPlacementTest> Open, List<StudentResult> Results)> StandingAsync(IApplicationDbContext db,
        long studentId, bool withEvidence, CancellationToken ct)
    {
        var results =
            from result in db.ResultEstimates.AsNoTracking()
            join attempt in db.AssessmentAttempts.AsNoTracking() on result.AttemptId equals attempt.Id
            where result.IsCurrent && attempt.StudentId == studentId &&
                  AdaptivePlacementPolicy.SupportedAlgorithms.Contains(result.MethodVersion)
            select new
            {
                IsOpen = false, AttemptId = attempt.Id, At = result.CreatedAt, Json = withEvidence ? result.EvidenceSummaryJson : null,
                ResultId = (long?)result.Id, Cefr = result.EstimatedCefr, Method = (string?)result.MethodVersion,
                Status = (string?)result.EstimationStatus,
            };
        var open =
            from snapshot in db.AttemptDeliverySnapshots.AsNoTracking()
            join attempt in db.AssessmentAttempts.AsNoTracking() on snapshot.AttemptId equals attempt.Id
            where attempt.StudentId == studentId && attempt.Status == AttemptStatus.InProgress &&
                  AdaptivePlacementPolicy.SupportedAlgorithms.Contains(snapshot.AlgorithmVersion)
            select new
            {
                IsOpen = true, AttemptId = attempt.Id, At = attempt.StartedAt, Json = (string?)snapshot.PolicySnapshotJson,
                ResultId = (long?)null, Cefr = (string?)null, Method = (string?)null, Status = (string?)null,
            };
        var rows = await results.Concat(open).ToListAsync(ct);
        return (
            rows.Where(r => r.IsOpen).OrderByDescending(r => r.At).ThenByDescending(r => r.AttemptId)
                .Select(r => new OpenPlacementTest(r.AttemptId, r.At, r.Json!)).ToList(),
            rows.Where(r => !r.IsOpen)
                .Select(r => new StudentResult(r.AttemptId, r.ResultId!.Value, r.At, r.Cefr, r.Method!, r.Status!, r.Json)).ToList());
    }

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

/// <summary>A placement test the student has open, with the policy it was started under.</summary>
internal sealed record OpenPlacementTest(long AttemptId, DateTimeOffset StartedAt, string PolicySnapshotJson);

/// <summary>One finished placement result of a student.</summary>
internal sealed record StudentResult(long AttemptId, long ResultId, DateTimeOffset CreatedAt, string? EstimatedCefr, string MethodVersion,
    string EstimationStatus, string? EvidenceJson);
