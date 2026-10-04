using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetAttemptStage;

/// <summary>
/// Unified stage view for both classic (single stage) and multistage assessments.
/// </summary>
public class GetAttemptStageQueryHandler : IRequestHandler<GetAttemptStageQuery, AttemptStageDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetAttemptStageQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<AttemptStageDto> Handle(GetAttemptStageQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var attempt = await _context.AssessmentAttempts.AsNoTracking()
            .Where(t => t.Id == request.AttemptId)
            .Select(t => new
            {
                t.Id,
                t.AssessmentId,
                t.StudentId,
                t.CurrentStage,
                t.BranchStage,
                IsStaged = t.Assessment.Purpose != Domain.Enums.AssessmentPurpose.Placement
                    && t.Assessment.IsStaged
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (attempt is null)
        {
            throw new NotFoundException("Attempt", request.AttemptId);
        }

        if (attempt.StudentId != actor.Id)
        {
            throw new ForbiddenAccessException("You may only view your own attempt.");
        }

        var wantedStage = attempt.IsStaged
            ? AssessmentStaging.WantedStage(attempt.CurrentStage, attempt.BranchStage)
            : (short?)null;

        var questions = await (
            from aq in _context.AssessmentQuestions.AsNoTracking()
            join q in _context.Questions.AsNoTracking() on aq.QuestionId equals q.Id
            where aq.AssessmentId == attempt.AssessmentId && q.IsActive
                && (wantedStage == null || aq.Stage == wantedStage)
            orderby aq.Order
            select new { aq, q })
            .ToListAsync(cancellationToken);

        var options = await _context.QuestionOptions.AsNoTracking()
            .Where(o => questions.Select(x => x.q.Id).Contains(o.QuestionId))
            .OrderBy(o => o.Order)
            .Select(o => new { o.QuestionId, o.Id, o.Content, o.Order })
            .ToListAsync(cancellationToken);

        var dtos = AttemptShuffler.Shuffle(attempt.Id, questions.Select(x => new AttemptQuestionDto(
            x.q.Id, x.q.SkillAreaId, x.q.Type, x.q.Content,
            x.aq.PointsOverride ?? x.q.Points, x.aq.Order,
            x.q.AudioStorageKey != null, x.q.AllowedPlays,
            options.Where(o => o.QuestionId == x.q.Id)
                .Select(o => new AssessmentOptionDto(o.Id, o.Content, o.Order))
                .ToList(),
            Array.Empty<long>())).ToList());

        var stage = attempt.IsStaged ? attempt.CurrentStage : (short)1;
        return new AttemptStageDto(
            attempt.Id, attempt.AssessmentId, stage,
            !attempt.IsStaged || AssessmentStaging.IsLastStage(attempt.CurrentStage),
            attempt.IsStaged ? AssessmentStaging.TotalStages : (short)1,
            dtos);
    }
}
