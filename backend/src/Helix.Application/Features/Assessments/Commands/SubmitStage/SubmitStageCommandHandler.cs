using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Application.Features.Assessments.Queries.GetAttemptStage;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.SubmitStage;

/// <summary>
/// Submits the current stage. Classic assessments finalize immediately.
/// Staged assessments: stage 1 decides the branch and returns the next stage;
/// the final stage finalizes the attempt.
/// </summary>
public class SubmitStageCommandHandler : IRequestHandler<SubmitStageCommand, SubmitStageResult>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public SubmitStageCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<SubmitStageResult> Handle(SubmitStageCommand request, CancellationToken cancellationToken)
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

        if (attempt.Status is AttemptStatus.Graded or AttemptStatus.Submitted or AttemptStatus.Expired)
        {
            throw new ConflictException("This attempt has already been submitted.");
        }

        var assessment = await _context.Assessments.AsNoTracking()
            .Where(a => a.Id == attempt.AssessmentId)
            .Select(a => new
            {
                a.Id, a.Purpose, a.ElementaryThreshold, a.IntermediateThreshold,
                a.TimeLimitMinutes, a.RevealAnswersAfter, a.IsStaged, a.BranchThreshold, a.Deadline
            })
            .SingleAsync(cancellationToken);

        var policy = new GradePolicy(
            assessment.ElementaryThreshold, assessment.IntermediateThreshold,
            assessment.Purpose, assessment.RevealAnswersAfter, assessment.TimeLimitMinutes);

        var isStaged = assessment.Purpose != AssessmentPurpose.Placement && assessment.IsStaged;

        var expired = AssessmentTimePolicy.IsAttemptExpired(
            DateTimeOffset.UtcNow,
            attempt.StartedAt,
            assessment.TimeLimitMinutes,
            assessment.Deadline);

        if (expired)
        {
            HashSet<long>? administered = null;
            if (isStaged)
            {
                administered = await AdministeredIdsAsync(
                    attempt.AssessmentId,
                    attempt.BranchStage,
                    attempt.Answers.Select(a => a.QuestionId),
                    cancellationToken);
            }

            var items = await AttemptGrader.LoadItemsAsync(
                _context,
                attempt.AssessmentId,
                administered,
                cancellationToken);
            var result = await AttemptGrader.FinalizeAsync(
                _context,
                attempt,
                items,
                policy,
                cancellationToken,
                expired: true);
            return new SubmitStageResult(true, null, result);
        }

        if (!isStaged)
        {
            var all = await AttemptGrader.LoadItemsAsync(_context, attempt.AssessmentId, null, cancellationToken);
            var result = await AttemptGrader.FinalizeAsync(_context, attempt, all, policy, cancellationToken);
            return new SubmitStageResult(true, null, result);
        }

        if (AssessmentStaging.IsLastStage(attempt.CurrentStage))
        {
            var administered = await AdministeredIdsAsync(
                attempt.AssessmentId, attempt.BranchStage,
                attempt.Answers.Select(a => a.QuestionId),
                cancellationToken);
            var items = await AttemptGrader.LoadItemsAsync(_context, attempt.AssessmentId, administered, cancellationToken);
            var result = await AttemptGrader.FinalizeAsync(_context, attempt, items, policy, cancellationToken);
            return new SubmitStageResult(true, null, result);
        }

        // Stage 1: grade routing answers (read-only), decide branch, advance.
        var stageItems = await AttemptGrader.LoadItemsAsync(
            _context, attempt.AssessmentId, await StageIdsAsync(attempt.AssessmentId, AssessmentStaging.RoutingStage, cancellationToken),
            cancellationToken);

        var selected = attempt.Answers.ToDictionary(
            a => a.QuestionId,
            a => AttemptGrader.ParseSelected(a.SelectedOptionIds));

        var stagePercent = AttemptGrader.StagePercent(stageItems, selected);
        attempt.BranchStage = AssessmentStaging.PickBranch(stagePercent, assessment.BranchThreshold);
        attempt.CurrentStage = 2;
        await _context.SaveChangesAsync(cancellationToken);

        var next = await LoadStageAsync(attempt, attempt.BranchStage.Value, cancellationToken);
        return new SubmitStageResult(false, next, null);
    }

    private async Task<HashSet<long>> StageIdsAsync(long assessmentId, short stage, CancellationToken cancellationToken) =>
        (await _context.AssessmentQuestions.AsNoTracking()
            .Where(aq => aq.AssessmentId == assessmentId && aq.Stage == stage)
            .Select(aq => aq.QuestionId)
            .ToListAsync(cancellationToken)).ToHashSet();

    private async Task<HashSet<long>> AdministeredIdsAsync(
        long assessmentId, short? branchStage, IEnumerable<long> answeredIds, CancellationToken cancellationToken)
    {
        var stageIds = await _context.AssessmentQuestions.AsNoTracking()
            .Where(aq => aq.AssessmentId == assessmentId
                && (aq.Stage == AssessmentStaging.RoutingStage
                    || (branchStage != null && aq.Stage == branchStage)))
            .Select(aq => aq.QuestionId)
            .ToListAsync(cancellationToken);

        return stageIds.Concat(answeredIds).ToHashSet();
    }

    private async Task<AttemptStageDto> LoadStageAsync(
        Domain.Entities.AssessmentAttempt attempt, short stage, CancellationToken cancellationToken)
    {
        var questions = await (
            from aq in _context.AssessmentQuestions.AsNoTracking()
            join q in _context.Questions.AsNoTracking() on aq.QuestionId equals q.Id
            where aq.AssessmentId == attempt.AssessmentId && q.IsActive && aq.Stage == stage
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

        return new AttemptStageDto(
            attempt.Id, attempt.AssessmentId, attempt.CurrentStage, true,
            AssessmentStaging.TotalStages, dtos);
    }
}
