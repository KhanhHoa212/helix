using System.Text.Json;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetMyResults;

public class GetMyResultsQueryHandler : IRequestHandler<GetMyResultsQuery, IReadOnlyList<AttemptResultDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetMyResultsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyList<AttemptResultDto>> Handle(GetMyResultsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        AssessmentAccess.RequireStudent(actor);

        var rows = await _context.AssessmentResults.AsNoTracking()
            .Where(r => r.StudentId == actor.Id)
            .OrderByDescending(r => r.CreatedAt)
            .Select(r => new
            {
                r.AttemptId, r.AssessmentId, r.TotalScore, r.MaxScore,
                r.Percent, r.SuggestedLevel, r.CefrLevel, r.SkillScores
            })
            .ToListAsync(cancellationToken);

        return rows.Select(r => new AttemptResultDto(
            r.AttemptId, r.AssessmentId, r.TotalScore, r.MaxScore, r.Percent, r.SuggestedLevel, r.CefrLevel,
            JsonSerializer.Deserialize<Dictionary<int, SkillScoreDto>>(r.SkillScores) ?? new Dictionary<int, SkillScoreDto>(),
            true)).ToList();
    }
}
