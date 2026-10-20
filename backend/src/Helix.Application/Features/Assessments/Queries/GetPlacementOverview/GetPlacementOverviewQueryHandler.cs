using Helix.Application.Contracts.Persistence;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetPlacementOverview;

/// <summary>
/// Coordinator view of the placement pipeline. It intentionally includes active
/// students without an attempt so the coordinator can see who still needs to act.
/// </summary>
public class GetPlacementOverviewQueryHandler : IRequestHandler<GetPlacementOverviewQuery, PlacementOverviewResponse>
{
    private readonly IApplicationDbContext _context;

    public GetPlacementOverviewQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<PlacementOverviewResponse> Handle(GetPlacementOverviewQuery request, CancellationToken cancellationToken)
    {
        var page = Math.Max(1, request.PageNumber);
        var size = Math.Clamp(request.PageSize, 1, 100);

        var rows = BuildRowsQuery(_context, request);

        var summary = await rows.GroupBy(row => 1).Select(group => new PlacementOverviewSummary(
            group.Count(),
            group.Count(row => row.Status == PlacementProgressStatus.NotStarted),
            group.Count(row => row.Status == PlacementProgressStatus.InProgress),
            group.Count(row => row.Status == PlacementProgressStatus.Completed),
            group.Count(row => row.Status == PlacementProgressStatus.Expired),
            group.Count(row => row.SuggestedLevel == CourseLevel.Beginner),
            group.Count(row => row.SuggestedLevel == CourseLevel.Elementary),
            group.Count(row => row.SuggestedLevel == CourseLevel.Intermediate),
            group.Average(row => row.Percent) ?? 0)).SingleOrDefaultAsync(cancellationToken);
        if (summary is null) return EmptyResponse(page, size);

        var items = await rows.OrderByDescending(row => row.TestedAt.HasValue)
            .ThenByDescending(row => row.TestedAt).ThenBy(row => row.FullName).ThenBy(row => row.StudentId)
            .Skip((page - 1) * size).Take(size)
            .Select(row => new PlacementOverviewRow(row.StudentId, row.FullName, row.Email, row.Status,
                row.AttemptId, row.AssessmentId, row.AssessmentTitle, row.Percent,
                row.SuggestedLevel, row.CefrLevel, row.TestedAt)).ToListAsync(cancellationToken);
        return new(items, summary, page, size, summary.TotalStudents,
            (int)Math.Ceiling(summary.TotalStudents / (double)size));
    }

    internal static IQueryable<PlacementOverviewProjection> BuildRowsQuery(IApplicationDbContext context, GetPlacementOverviewQuery request)
    {
        var studentsQuery = context.Users.AsNoTracking()
            .Where(u => u.Role == UserRole.Student && u.Status == UserStatus.Active);

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToLower();
            studentsQuery = studentsQuery.Where(u =>
                u.FullName.ToLower().Contains(term) || u.Email.ToLower().Contains(term));
        }

        if (request.ProgramId.HasValue)
        {
            var pid = request.ProgramId.Value;
            studentsQuery = studentsQuery.Where(u =>
                context.Enrollments.Any(e => e.StudentId == u.Id && e.Status == EnrollmentStatus.Active && e.Class.Course.ProgramId == pid)
                || context.AssessmentAttempts.Any(t => t.StudentId == u.Id && t.Assessment.ProgramId == pid));
        }

        var attempts = context.AssessmentAttempts.AsNoTracking()
            .Where(t => t.Assessment.Purpose == AssessmentPurpose.Placement
                && (!request.ProgramId.HasValue || t.Assessment.ProgramId == request.ProgramId));
        // Latest attempt per student is a bounded correlated subquery, not an in-memory history graph.
        var rows = from student in studentsQuery
                   from attempt in attempts.Where(t => t.StudentId == student.Id)
                       .OrderByDescending(t => t.CreatedAt).ThenByDescending(t => t.Id).Take(1).DefaultIfEmpty()
                   from result in context.AssessmentResults.AsNoTracking()
                       .Where(r => attempt != null && r.AttemptId == attempt.Id).DefaultIfEmpty()
                   select new PlacementOverviewProjection
                   {
                       StudentId = student.Id, FullName = student.FullName, Email = student.Email,
                       Status = attempt == null ? PlacementProgressStatus.NotStarted
                           : attempt.Status == AttemptStatus.InProgress ? PlacementProgressStatus.InProgress
                           : attempt.Status == AttemptStatus.Expired ? PlacementProgressStatus.Expired : PlacementProgressStatus.Completed,
                       AttemptId = attempt == null ? (long?)null : attempt.Id,
                       AssessmentId = attempt == null ? (long?)null : attempt.AssessmentId,
                       AssessmentTitle = attempt == null ? null : attempt.Assessment.Title,
                       Percent = result == null ? (decimal?)null : result.Percent,
                       SuggestedLevel = result == null ? (CourseLevel?)null : result.SuggestedLevel,
                       CefrLevel = result == null ? (CefrLevel?)null : result.CefrLevel,
                       TestedAt = result != null ? (DateTimeOffset?)result.CreatedAt
                           : attempt != null ? attempt.SubmittedAt ?? attempt.StartedAt : null
                   };
        if (request.Level.HasValue) rows = rows.Where(row => row.SuggestedLevel == request.Level);
        if (request.Status.HasValue) rows = rows.Where(row => row.Status == request.Status);

        return rows;
    }

    private static PlacementOverviewResponse EmptyResponse(int page, int size) =>
        new(
            [],
            new PlacementOverviewSummary(0, 0, 0, 0, 0, 0, 0, 0, 0),
            page, size, 0, 0);
}
