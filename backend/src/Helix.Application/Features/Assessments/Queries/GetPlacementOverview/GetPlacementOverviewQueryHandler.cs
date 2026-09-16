using Helix.Application.Contracts.Persistence;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetPlacementOverview;

/// <summary>
/// Latest placement result per student with summary counts (coordinator overview).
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

        // Latest UsedForMatching result per student.
        var latestIds = await _context.AssessmentResults.AsNoTracking()
            .Where(r => r.UsedForMatching)
            .GroupBy(r => r.StudentId)
            .Select(g => g.OrderByDescending(r => r.CreatedAt).Select(r => r.Id).First())
            .ToListAsync(cancellationToken);

        var query = _context.AssessmentResults.AsNoTracking()
            .Where(r => latestIds.Contains(r.Id))
            .Join(_context.Users.AsNoTracking(),
                r => r.StudentId,
                u => u.Id,
                (r, u) => new { r.StudentId, u.FullName, u.Email, r.Percent, r.SuggestedLevel, r.CefrLevel, TestedAt = r.CreatedAt });

        if (request.Level.HasValue)
        {
            query = query.Where(x => x.SuggestedLevel == request.Level.Value);
        }

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToLower();
            query = query.Where(x => x.FullName.ToLower().Contains(term) || x.Email.ToLower().Contains(term));
        }

        var all = await query.ToListAsync(cancellationToken);

        var summary = new PlacementOverviewSummary(
            TestedCount: all.Count,
            BeginnerCount: all.Count(x => x.SuggestedLevel == CourseLevel.Beginner),
            ElementaryCount: all.Count(x => x.SuggestedLevel == CourseLevel.Elementary),
            IntermediateCount: all.Count(x => x.SuggestedLevel == CourseLevel.Intermediate),
            AveragePercent: all.Count == 0 ? 0 : Math.Round(all.Average(x => x.Percent), 2));

        var total = all.Count;
        var items = all
            .OrderByDescending(x => x.TestedAt)
            .Skip((page - 1) * size)
            .Take(size)
            .Select(x => new PlacementOverviewRow(
                x.StudentId, x.FullName, x.Email, x.Percent, x.SuggestedLevel, x.CefrLevel, x.TestedAt))
            .ToList();

        return new PlacementOverviewResponse(
            items, summary, page, size, total,
            size == 0 ? 0 : (int)Math.Ceiling(total / (double)size));
    }
}
