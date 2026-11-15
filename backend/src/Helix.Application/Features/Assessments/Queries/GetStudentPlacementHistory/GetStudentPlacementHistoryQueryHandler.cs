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
            .Where(r => r.StudentId == request.StudentId && r.UsedForMatching
                && r.Assessment.Purpose == Helix.Domain.Enums.AssessmentPurpose.Placement
                && (!request.ProgramId.HasValue || r.Assessment.ProgramId == request.ProgramId)
                && (r.Attempt.Status == Helix.Domain.Enums.AttemptStatus.Graded || r.Attempt.Status == Helix.Domain.Enums.AttemptStatus.Expired)
                && r.MaxScore > 0 && r.TotalScore >= 0 && r.TotalScore <= r.MaxScore
                && r.Percent >= 0 && r.Percent <= 100)
            .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id)
            .Select(r => new StudentPlacementHistoryItem(
                r.AttemptId, r.AssessmentId, r.Assessment.Title,
                r.TotalScore, r.MaxScore, r.Percent,
                r.SuggestedLevel.ToString(), r.CefrLevel.ToString(), r.CreatedAt))
            .ToListAsync(cancellationToken);
    }
}
