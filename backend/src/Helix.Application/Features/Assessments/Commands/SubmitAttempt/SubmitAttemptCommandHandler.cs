using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Helix.Application.Features.Assessments.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.SubmitAttempt;

public class SubmitAttemptCommandHandler : IRequestHandler<SubmitAttemptCommand, AttemptResultDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public SubmitAttemptCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<AttemptResultDto> Handle(SubmitAttemptCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var attempt = await _context.AssessmentAttempts
            .Include(t => t.Answers)
            .FirstOrDefaultAsync(t => t.Id == request.AttemptId, cancellationToken);

        if (attempt is null)
        {
            throw new NotFoundException("Attempt", request.AttemptId);
        }

        if (attempt.StudentId != actor.Id)
        {
            throw new ForbiddenAccessException("You may only submit your own attempt.");
        }

        await VersionedAssessmentAccess.RequireLegacyAttemptAsync(_context,request.AttemptId,cancellationToken);

        if (attempt.Status is AttemptStatus.Graded or AttemptStatus.Submitted or AttemptStatus.Expired)
        {
            throw new ConflictException("This attempt has already been submitted.");
        }

        var assessment = await _context.Assessments.AsNoTracking()
            .Where(a => a.Id == attempt.AssessmentId)
            .Select(a => new
            {
                a.Id, a.Purpose, a.ElementaryThreshold, a.IntermediateThreshold,
                a.TimeLimitMinutes, a.RevealAnswersAfter, a.IsStaged, a.Deadline
            })
            .SingleAsync(cancellationToken);

        var expired = AssessmentTimePolicy.IsAttemptExpired(
            DateTimeOffset.UtcNow,
            attempt.StartedAt,
            assessment.TimeLimitMinutes,
            assessment.Deadline);

        HashSet<long>? onlyIds = null;
        var isStaged = assessment.Purpose != AssessmentPurpose.Placement && assessment.IsStaged;
        if (isStaged)
        {
            onlyIds = await AdministeredIdsAsync(
                attempt.AssessmentId, attempt.BranchStage,
                attempt.Answers.Select(a => a.QuestionId),
                cancellationToken);
        }

        var items = await AttemptGrader.LoadItemsAsync(_context, attempt.AssessmentId, onlyIds, cancellationToken);

        return await AttemptGrader.FinalizeAsync(
            _context,
            attempt,
            items,
            new GradePolicy(
                assessment.ElementaryThreshold, assessment.IntermediateThreshold,
                assessment.Purpose, assessment.RevealAnswersAfter, assessment.TimeLimitMinutes),
            cancellationToken,
            expired);
    }

    /// <summary>
    /// Staged attempts grade only administered questions:
    /// routing stage + decided branch + anything the student actually answered.
    /// </summary>
    internal async Task<HashSet<long>> AdministeredIdsAsync(
        long assessmentId,
        short? branchStage,
        IEnumerable<long> answeredIds,
        CancellationToken cancellationToken)
    {
        var stageIds = await _context.AssessmentQuestions.AsNoTracking()
            .Where(aq => aq.AssessmentId == assessmentId
                && (aq.Stage == AssessmentStaging.RoutingStage
                    || (branchStage != null && aq.Stage == branchStage)))
            .Select(aq => aq.QuestionId)
            .ToListAsync(cancellationToken);

        return stageIds.Concat(answeredIds).ToHashSet();
    }
}
