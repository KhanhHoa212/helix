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
        var scope = BuildRowsQuery(_context, request with { Status = null, HasResult = null },await _context.HasCatalogAuthoringSchemaAsync(cancellationToken));
        var summary = await scope.GroupBy(row => 1).Select(group => new PlacementOverviewSummary(
            group.Count(),
            group.Count(row => row.Status == PlacementProgressStatus.NotStarted),
            group.Count(row => row.Status == PlacementProgressStatus.InProgress),
            group.Count(row => row.Status == PlacementProgressStatus.Completed),
            group.Count(row => row.Status == PlacementProgressStatus.Expired),
            group.Count(row => row.HasResult && !row.IsAdaptive && row.SuggestedLevel == CourseLevel.Beginner),
            group.Count(row => row.HasResult && !row.IsAdaptive && row.SuggestedLevel == CourseLevel.Elementary),
            group.Count(row => row.HasResult && !row.IsAdaptive && row.SuggestedLevel == CourseLevel.Intermediate),
            group.Any(row=>row.HasResult && row.IsAdaptive)?(decimal?)null:group.Average(row => row.Percent),
            group.Count(row => row.HasResult),group.Count(row=>row.HasResult && row.IsAdaptive))).SingleOrDefaultAsync(cancellationToken);
        summary ??= new PlacementOverviewSummary(0, 0, 0, 0, 0, 0, 0, 0, null, 0);

        var rows = ApplyListFilters(scope, request);
        var count = await rows.CountAsync(cancellationToken);
        var items = await rows.OrderByDescending(row => row.HasResult)
            .ThenByDescending(row => row.TestedAt).ThenBy(row => row.FullName).ThenBy(row => row.StudentId)
            .Skip((page - 1) * size).Take(size)
            .Select(row => new PlacementOverviewRow(row.StudentId, row.FullName, row.Email, row.Status,
                row.AttemptId, row.AssessmentId, row.AssessmentTitle, row.Percent,
                row.SuggestedLevel, row.CefrLevel, row.TestedAt, row.SkillScores,
                row.HasResult, row.TotalScore, row.MaxScore, row.StartedAt,row.IsAdaptive,row.EstimatedCefr,row.EstimationStatus)).ToListAsync(cancellationToken);
        // Keep text/jsonb payloads out of the SQL UNION. Load evidence only for this bounded page.
        var legacyIds=items.Where(row=>row.HasResult && !row.IsAdaptive).Select(row=>row.AttemptId!.Value).ToArray();
        var adaptiveIds=items.Where(row=>row.HasResult && row.IsAdaptive).Select(row=>row.AttemptId!.Value).ToArray();
        var legacySkills=legacyIds.Length==0 ? new Dictionary<long,string>() : await _context.AssessmentResults.AsNoTracking()
            .Where(r=>legacyIds.Contains(r.AttemptId) && r.UsedForMatching)
            .ToDictionaryAsync(r=>r.AttemptId,r=>r.SkillScores,cancellationToken);
        var adaptiveSkills=adaptiveIds.Length==0 ? new Dictionary<long,string>() : await _context.ResultEstimates.AsNoTracking()
            .Where(r=>adaptiveIds.Contains(r.AttemptId) && r.IsCurrent && AdaptivePlacementPolicy.SupportedAlgorithms.Contains(r.MethodVersion))
            .ToDictionaryAsync(r=>r.AttemptId,r=>r.EvidenceSummaryJson,cancellationToken);
        var normalized=items.Select(row=>row with { CefrLevel=row.IsAdaptive?null:row.CefrLevel,
            SuggestedLevel=row.IsAdaptive?null:row.SuggestedLevel,SkillScores=row.AttemptId is not long id ? null : row.IsAdaptive
            ? adaptiveSkills.TryGetValue(id,out var evidence)?AdaptiveSkills(evidence):null
            : legacySkills.GetValueOrDefault(id) }).ToArray();
        return new(normalized, summary, page, size, count, (int)Math.Ceiling(count / (double)size));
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
        return rows;
    }

    internal static IQueryable<PlacementOverviewProjection> BuildRowsQuery(IApplicationDbContext context, GetPlacementOverviewQuery request,bool includeAdaptive=false)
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
        var attempts = context.AssessmentAttempts.AsNoTracking().Where(t => t.Assessment.Purpose == AssessmentPurpose.Placement);
        if(request.ProgramId.HasValue)
            attempts=includeAdaptive ? attempts.Where(t=>t.Assessment.ProgramId==request.ProgramId ||
                context.AssessmentDeliveryConfigs.Any(c=>c.AssessmentId==t.AssessmentId &&
                    context.PlacementBlueprintVersions.Any(b=>b.Id==c.BlueprintVersionId && AdaptivePlacementPolicy.SupportedAlgorithms.Contains(b.AlgorithmVersion))))
                : attempts.Where(t=>t.Assessment.ProgramId==request.ProgramId);
        var results=BuildResultsQuery(context,request,includeAdaptive);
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
                       SuggestedLevel = !hasResult || result.IsAdaptive ? (CourseLevel?)null : result.SuggestedLevel,
                       CefrLevel = !hasResult || result.IsAdaptive ? (CefrLevel?)null : result.CefrLevel,
                       SkillScores = null,
                       TestedAt = !hasResult ? (DateTimeOffset?)null : result.CreatedAt,
                       StartedAt = attempt == null ? (DateTimeOffset?)null : attempt.StartedAt,
                       IsAdaptive=hasResult && result.IsAdaptive,
                       EstimatedCefr=!hasResult?null:result.EstimatedCefr,
                       EstimationStatus=!hasResult?null:result.EstimationStatus
                   };
        if (request.Level.HasValue) rows = rows.Where(row => !row.IsAdaptive && row.SuggestedLevel == request.Level);
        return ApplyListFilters(rows, request);
    }
    internal static IQueryable<PlacementScoreFact> BuildResultsQuery(IApplicationDbContext context,GetPlacementOverviewQuery request,bool includeAdaptive)
    {
        // Timed-out attempts can have a real graded result. No result or a zero denominator is not a score of zero.
        var results = context.AssessmentResults.AsNoTracking().Where(r => r.UsedForMatching
            && r.Assessment.Purpose == AssessmentPurpose.Placement
            && (!request.ProgramId.HasValue || r.Assessment.ProgramId == request.ProgramId)
            && (r.Attempt.Status == AttemptStatus.Graded || r.Attempt.Status == AttemptStatus.Expired)
            && r.MaxScore > 0 && r.TotalScore >= 0 && r.TotalScore <= r.MaxScore
            && r.Percent >= 0 && r.Percent <= 100)
            .Select(r=>new PlacementScoreFact{StudentId=r.StudentId,AttemptId=r.AttemptId,AssessmentId=r.AssessmentId,AssessmentTitle=r.Assessment.Title,
                Percent=r.Percent,TotalScore=r.TotalScore,MaxScore=r.MaxScore,SuggestedLevel=r.SuggestedLevel,CefrLevel=r.CefrLevel,
                CreatedAt=r.CreatedAt,IsAdaptive=false,EstimatedCefr=null,EstimationStatus=null});
        if(includeAdaptive)
        {
            var adaptive=from result in context.ResultEstimates.AsNoTracking()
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
                            TotalScore=result.EarnedPoints,MaxScore=result.MaxPoints,SuggestedLevel=null,CefrLevel=null,
                            CreatedAt=result.CreatedAt,IsAdaptive=true,EstimatedCefr=result.EstimatedCefr,EstimationStatus=result.EstimationStatus};
            results=results.Concat(adaptive);
        }
        return results;
    }

}
