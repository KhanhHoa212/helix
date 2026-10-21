using Helix.Application.Contracts.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetStudentPlacementHistory;

public class GetStudentPlacementHistoryQueryHandler
    : IRequestHandler<GetStudentPlacementHistoryQuery, IReadOnlyList<StudentPlacementHistoryItem>>
{
    private readonly IApplicationDbContext _context;

    public GetStudentPlacementHistoryQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<IReadOnlyList<StudentPlacementHistoryItem>> Handle(
        GetStudentPlacementHistoryQuery request, CancellationToken cancellationToken)
    {
        return await _context.AssessmentResults.AsNoTracking()
            .Where(r => r.StudentId == request.StudentId && r.UsedForMatching)
            .OrderByDescending(r => r.CreatedAt)
            .Select(r => new StudentPlacementHistoryItem(
                r.AttemptId, r.AssessmentId, r.Assessment.Title,
                r.TotalScore, r.MaxScore, r.Percent,
                r.SuggestedLevel.ToString(), r.CefrLevel.ToString(), r.CreatedAt))
            .ToListAsync(cancellationToken);
    }
}
