using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AdaptivePlacement;
using System.Text.Json;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetPlacementOverview;

/// <summary>One latest scored result per active student, independent of any newer retry.</summary>
public class GetPlacementOverviewQueryHandler : IRequestHandler<GetPlacementOverviewQuery, PlacementOverviewResponse>
{
    private readonly IApplicationDbContext _context;

    public GetPlacementOverviewQueryHandler(IApplicationDbContext context) => _context = context;

    public async Task<PlacementOverviewResponse> Handle(GetPlacementOverviewQuery request, CancellationToken cancellationToken)
    {
        var page = Math.Max(1, request.PageNumber);
        var size = Math.Clamp(request.PageSize, 1, 100);
        // Status/result availability narrow the list, not the scope represented by the three metrics.
        // Results live in the catalog schema. Without it there is nothing to show, but progress still comes from attempts.
        var resultSchema = await _context.HasCatalogAuthoringSchemaAsync(cancellationToken);
        var scope = BuildRowsQuery(_context, request with { Status = null, HasResult = null, Cefr = null }, resultSchema);
        var summary = await scope.GroupBy(row => 1).Select(group => new PlacementOverviewSummary(
            group.Count(),
            group.Count(row => row.Status == PlacementProgressStatus.NotStarted),
            group.Count(row => row.Status == PlacementProgressStatus.InProgress),
            group.Count(row => row.Status == PlacementProgressStatus.Completed),
            group.Count(row => row.Status == PlacementProgressStatus.Expired),
            group.Count(row => row.HasResult))).SingleOrDefaultAsync(cancellationToken);
        summary ??= new PlacementOverviewSummary(0, 0, 0, 0, 0, 0);
        // Without the result schema nobody has a level to count.
        var cefrCounts = !resultSchema ? Array.Empty<PlacementCefrCount>() : (await scope.Where(row => row.HasResult && row.EstimatedCefr != null)
            .GroupBy(row => row.EstimatedCefr!)
            .Select(group => new { Level = group.Key, Count = group.Count() })
            .ToListAsync(cancellationToken))
            .Select(entry => new PlacementCefrCount(entry.Level, entry.Count)).ToArray();

        var rows = ApplyListFilters(scope, request);
        var count = await rows.CountAsync(cancellationToken);
        var items = await rows.OrderByDescending(row => row.HasResult)
            .ThenByDescending(row => row.TestedAt).ThenBy(row => row.FullName).ThenBy(row => row.StudentId)
            .Skip((page - 1) * size).Take(size)
            .Select(row => new PlacementOverviewRow(row.StudentId, row.FullName, row.Email, row.Status,
                row.AttemptId, row.AssessmentId, row.AssessmentTitle, row.Percent,
                row.TestedAt, row.SkillScores,
                row.HasResult, row.TotalScore, row.MaxScore, row.StartedAt, row.EstimatedCefr, row.EstimationStatus)).ToListAsync(cancellationToken);
        // Keep text/jsonb payloads out of the SQL query. Load evidence only for this bounded page.
        var resultIds=items.Where(row=>row.HasResult).Select(row=>row.AttemptId!.Value).ToArray();
        var skills=resultIds.Length==0 ? new Dictionary<long,string>() : await _context.ResultEstimates.AsNoTracking()
            .Where(r=>resultIds.Contains(r.AttemptId) && r.IsCurrent && AdaptivePlacementPolicy.SupportedAlgorithms.Contains(r.MethodVersion))
            .ToDictionaryAsync(r=>r.AttemptId,r=>r.EvidenceSummaryJson,cancellationToken);
        var levels=await CurrentLevels.ForStudentsAsync(_context,items.Where(row=>row.HasResult).Select(row=>row.StudentId).ToArray(),cancellationToken);
        var normalized=items.Select(row=>row with { SkillScores=row.AttemptId is not long id ? null
            : skills.TryGetValue(id,out var evidence)?AdaptiveSkills(evidence):null,
            CurrentCefr=levels.GetValueOrDefault(row.StudentId)?.Confirmed,LevelHolding=levels.GetValueOrDefault(row.StudentId)?.Holding??false }).ToArray();
        return new(normalized, summary, page, size, count, (int)Math.Ceiling(count / (double)size), cefrCounts);
    }

    private static string? AdaptiveSkills(string? json)
    {
        try
        {
            var result=AdaptivePlacementPolicy.Read<AdaptivePlacementResult>(json??"{}");
            if(result.Skills is null) return null;
            return JsonSerializer.Serialize(result.Skills.Where(s=>s is not null && s.Maximum>0).ToDictionary(s=>s.SkillAreaId,
                s=>new{earned=s.Earned,max=s.Maximum,percent=Math.Round(100m*s.Earned/s.Maximum,2)}));
        }
        catch(Exception e)when(e is JsonException or InvalidOperationException){return null;}
    }

    internal static IQueryable<PlacementOverviewProjection> ApplyListFilters(
        IQueryable<PlacementOverviewProjection> rows, GetPlacementOverviewQuery request)
    {
        if (request.Status.HasValue) rows = rows.Where(row => row.Status == request.Status);
        if (request.HasResult.HasValue) rows = rows.Where(row => row.HasResult == request.HasResult.Value);
        if (!string.IsNullOrWhiteSpace(request.Cefr))
        {
            var cefr = request.Cefr.Trim();
            rows = rows.Where(row => row.HasResult && row.EstimatedCefr == cefr);
        }
        return rows;
    }

    internal static IQueryable<PlacementOverviewProjection> BuildRowsQuery(IApplicationDbContext context, GetPlacementOverviewQuery request,bool resultSchema=true)
    {
        var students = context.Users.AsNoTracking()
            .Where(u => u.Role == UserRole.Student && u.Status == UserStatus.Active);
        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToLower();
            students = students.Where(u => u.FullName.ToLower().Contains(term) || u.Email.ToLower().Contains(term));
        }
        if (request.ProgramId.HasValue)
        {
            var programId = request.ProgramId.Value;
            students = students.Where(u =>
                context.Enrollments.Any(e => e.StudentId == u.Id && e.Status == EnrollmentStatus.Active && e.Class.Course.ProgramId == programId)
                || context.AssessmentAttempts.Any(t => t.StudentId == u.Id && t.Assessment.Purpose == AssessmentPurpose.Placement && t.Assessment.ProgramId == programId));
        }
        // A cancelled test (the student quit, or time ran out before anything could be said) is not part of the student's
        // progress: it has no result, and it must not hide the state of the attempt before it.
        var attempts = context.AssessmentAttempts.AsNoTracking()
            .Where(t => t.Assessment.Purpose == AssessmentPurpose.Placement && t.Status != AttemptStatus.Cancelled);
        if(request.ProgramId.HasValue)
            attempts=resultSchema ? attempts.Where(t=>t.Assessment.ProgramId==request.ProgramId ||
                context.AssessmentDeliveryConfigs.Any(c=>c.AssessmentId==t.AssessmentId &&
                    context.PlacementBlueprintVersions.Any(b=>b.Id==c.BlueprintVersionId && AdaptivePlacementPolicy.SupportedAlgorithms.Contains(b.AlgorithmVersion))))
                : attempts.Where(t=>t.Assessment.ProgramId==request.ProgramId);
        var results=BuildResultsQuery(context,request,resultSchema);
        var rows = from student in students
                   from attempt in attempts.Where(t => t.StudentId == student.Id)
                       .OrderByDescending(t => t.CreatedAt).ThenByDescending(t => t.Id).Take(1).DefaultIfEmpty()
                   from result in results.Where(r => r.StudentId == student.Id)
                       .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.AttemptId).Take(1).DefaultIfEmpty()
                   let hasResult=((long?)result.AttemptId ?? 0)>0
                   select new PlacementOverviewProjection
                   {
                       StudentId = student.Id, FullName = student.FullName, Email = student.Email,
                       Status = attempt == null ? PlacementProgressStatus.NotStarted
                           : attempt.Status == AttemptStatus.InProgress ? PlacementProgressStatus.InProgress
                           : attempt.Status == AttemptStatus.Expired ? PlacementProgressStatus.Expired : PlacementProgressStatus.Completed,
                       HasResult = hasResult,
                       AttemptId = hasResult ? (long?)result.AttemptId : attempt != null ? (long?)attempt.Id : null,
                       AssessmentId = hasResult ? (long?)result.AssessmentId : attempt != null ? (long?)attempt.AssessmentId : null,
                       AssessmentTitle = hasResult ? result.AssessmentTitle : attempt != null ? attempt.Assessment.Title : null,
                       Percent = !hasResult ? (decimal?)null : result.Percent,
                       TotalScore = !hasResult ? (decimal?)null : result.TotalScore,
                       MaxScore = !hasResult ? (decimal?)null : result.MaxScore,
                       SkillScores = null,
                       TestedAt = !hasResult ? (DateTimeOffset?)null : result.CreatedAt,
                       StartedAt = attempt == null ? (DateTimeOffset?)null : attempt.StartedAt,
                       EstimatedCefr=!hasResult?null:result.EstimatedCefr,
                       EstimationStatus=!hasResult?null:result.EstimationStatus
                   };
        return ApplyListFilters(rows, request);
    }
    internal static IQueryable<PlacementScoreFact> BuildResultsQuery(IApplicationDbContext context,GetPlacementOverviewQuery request,bool resultSchema)
    {
        // Results are stored by Adaptive Placement. A deployment without that schema has none, so keep the query on
        // tables that exist everywhere instead of touching the missing ones.
        if(!resultSchema)
            return context.AssessmentAttempts.AsNoTracking().Where(_=>false)
                .Select(a=>new PlacementScoreFact{StudentId=a.StudentId,AttemptId=a.Id,AssessmentId=a.AssessmentId,CreatedAt=a.CreatedAt});
        // Timed-out attempts can have a real result. No result or a zero denominator is not a score of zero.
        return from result in context.ResultEstimates.AsNoTracking()
               join attempt in context.AssessmentAttempts.AsNoTracking() on result.AttemptId equals attempt.Id
               where result.IsCurrent && AdaptivePlacementPolicy.SupportedAlgorithms.Contains(result.MethodVersion) &&
                  attempt.Assessment.Purpose==AssessmentPurpose.Placement &&
                  (!request.ProgramId.HasValue || attempt.Assessment.ProgramId==request.ProgramId ||
                      context.Enrollments.Any(e=>e.StudentId==attempt.StudentId && e.Status==EnrollmentStatus.Active && e.Class.Course.ProgramId==request.ProgramId)) &&
                  (attempt.Status==AttemptStatus.Graded || attempt.Status==AttemptStatus.Expired) &&
                  ((result.MaxPoints == null && result.EarnedPoints == null) ||
                   result.MaxPoints > 0 && result.EarnedPoints >= 0 && result.EarnedPoints <= result.MaxPoints)
               select new PlacementScoreFact{StudentId=attempt.StudentId,AttemptId=attempt.Id,AssessmentId=attempt.AssessmentId,AssessmentTitle=attempt.Assessment.Title,
                  Percent=result.MaxPoints > 0 ? Math.Round(100m*result.EarnedPoints!.Value/result.MaxPoints.Value,2) : (decimal?)null,
                  TotalScore=result.EarnedPoints,MaxScore=result.MaxPoints,
                  CreatedAt=result.CreatedAt,EstimatedCefr=result.EstimatedCefr,EstimationStatus=result.EstimationStatus};
    }

}
