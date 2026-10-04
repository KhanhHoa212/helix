using System.Text.Json;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetStudentLatestResult;

/// <summary>Latest Placement result for class matching (coordinator/mentor view).</summary>
public class GetStudentLatestResultQueryHandler : IRequestHandler<GetStudentLatestResultQuery, AttemptResultDto?>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetStudentLatestResultQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<AttemptResultDto?> Handle(GetStudentLatestResultQuery request, CancellationToken cancellationToken)
    {
        await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var row = await _context.AssessmentResults.AsNoTracking()
            .Where(r => r.StudentId == request.StudentId && r.UsedForMatching
                && (!request.AttemptId.HasValue || r.AttemptId == request.AttemptId.Value))
            .OrderByDescending(r => r.CreatedAt)
            .Select(r => new
            {
                r.AttemptId, r.AssessmentId, r.TotalScore, r.MaxScore,
                r.Percent, r.SuggestedLevel, r.CefrLevel, r.SkillScores
            })
            .FirstOrDefaultAsync(cancellationToken);

        if (row is null)
        {
            return null;
        }

        return new AttemptResultDto(row.AttemptId, row.AssessmentId, row.TotalScore, row.MaxScore,
            row.Percent, row.SuggestedLevel, row.CefrLevel,
            JsonSerializer.Deserialize<Dictionary<int, SkillScoreDto>>(row.SkillScores) ?? new Dictionary<int, SkillScoreDto>(),
            true);
    }
}
