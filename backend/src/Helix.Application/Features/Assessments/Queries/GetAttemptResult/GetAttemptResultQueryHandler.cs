using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetAttemptResult;

public class GetAttemptResultQueryHandler : IRequestHandler<GetAttemptResultQuery, AttemptResultDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetAttemptResultQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<AttemptResultDto> Handle(GetAttemptResultQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var result = await _context.AssessmentResults.AsNoTracking()
            .Where(r => r.AttemptId == request.AttemptId)
            .Select(r => new
            {
                r.AttemptId, r.AssessmentId, r.StudentId, r.TotalScore, r.MaxScore,
                r.Percent, r.SuggestedLevel, r.CefrLevel, r.SkillScores, r.Assessment.Purpose, r.Assessment.RevealAnswersAfter
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (result is null)
        {
            throw new NotFoundException("Result", request.AttemptId);
        }

        if (result.StudentId != actor.Id
            && actor.Role is not (UserRole.Admin or UserRole.Coordinator))
        {
            throw new ForbiddenAccessException("You are not allowed to view this result.");
        }

        var skills = JsonSerializer.Deserialize<Dictionary<int, SkillScoreDto>>(result.SkillScores)
            ?? new Dictionary<int, SkillScoreDto>();

        var revealed = result.Purpose == AssessmentPurpose.Practice
            || (result.RevealAnswersAfter.HasValue && result.RevealAnswersAfter <= DateTimeOffset.UtcNow);

        return new AttemptResultDto(result.AttemptId, result.AssessmentId, result.TotalScore,
            result.MaxScore, result.Percent, result.SuggestedLevel, result.CefrLevel, skills, revealed);
    }
}
