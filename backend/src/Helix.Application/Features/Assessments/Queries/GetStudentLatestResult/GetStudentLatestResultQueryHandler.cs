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
                && (!request.AttemptId.HasValue || r.AttemptId == request.AttemptId.Value)
                && r.Assessment.Purpose == AssessmentPurpose.Placement
                && (r.Attempt.Status == AttemptStatus.Graded || r.Attempt.Status == AttemptStatus.Expired)
                && r.MaxScore > 0 && r.TotalScore >= 0 && r.TotalScore <= r.MaxScore
                && r.Percent >= 0 && r.Percent <= 100)
            .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id)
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

        Dictionary<int, SkillScoreDto> skills;
        try
        {
            skills = JsonSerializer.Deserialize<Dictionary<int, SkillScoreDto>>(row.SkillScores,
                new JsonSerializerOptions(JsonSerializerDefaults.Web)) ?? new();
        }
        catch (JsonException)
        {
            skills = new();
        }
        return new AttemptResultDto(row.AttemptId, row.AssessmentId, row.TotalScore, row.MaxScore,
            row.Percent, row.SuggestedLevel, row.CefrLevel,
            skills,
            true);
    }
}
