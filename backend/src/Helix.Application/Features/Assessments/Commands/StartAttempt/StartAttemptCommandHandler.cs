using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.QuestionCatalog;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.StartAttempt;

public class StartAttemptCommandHandler : IRequestHandler<StartAttemptCommand, StartAttemptResult>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public StartAttemptCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<StartAttemptResult> Handle(StartAttemptCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        AssessmentAccess.RequireStudent(actor);
        await VersionedAssessmentAccess.RequireLegacyAssessmentAsync(_context,request.AssessmentId,cancellationToken);

        var assessment = await _context.Assessments.AsNoTracking()
            .Where(a => a.Id == request.AssessmentId)
            .Select(a => new
            {
                a.Id,
                a.Purpose,
                a.Status,
                a.TimeLimitMinutes,
                a.MaxAttempts,
                a.IsStaged,
                a.ClassId,
                a.Deadline,
                a.CreatedBy
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (assessment is null)
        {
            throw new NotFoundException("Assessment", request.AssessmentId);
        }

        if (assessment.Status != AssessmentStatus.Published)
        {
            throw new ConflictException("This assessment is not available.");
        }

        if (assessment.Purpose == AssessmentPurpose.ClassTest)
        {
            if (assessment.ClassId is null)
            {
                throw new ConflictException("This class test is not linked to a class.");
            }

            var isEnrolled = await _context.Enrollments.AsNoTracking()
                .AnyAsync(e => e.ClassId == assessment.ClassId.Value
                    && e.StudentId == actor.Id
                    && e.Status == EnrollmentStatus.Active, cancellationToken);

            if (!isEnrolled)
            {
                throw new ForbiddenAccessException("You are not enrolled in this class.");
            }
        }
        else if (assessment.Purpose == AssessmentPurpose.Practice && assessment.CreatedBy != actor.Id)
        {
            throw new ForbiddenAccessException("You may only take your own practice assessment.");
        }

        var isStaged = assessment.Purpose != AssessmentPurpose.Placement && assessment.IsStaged;

        // An existing attempt may need to be finalized after the assessment
        // deadline. Only a brand-new attempt must be rejected at the deadline.
        var inProgress = await _context.AssessmentAttempts
            .Where(t => t.AssessmentId == request.AssessmentId
                && t.StudentId == actor.Id
                && t.Status == AttemptStatus.InProgress)
            .SingleOrDefaultAsync(cancellationToken);

        if (inProgress is null)
        {
            if(assessment.Purpose==AssessmentPurpose.Placement && await CatalogLegacySelectionPolicy.PlacementRetiredAsync(_context,cancellationToken))
                throw new ConflictException("This older Placement test no longer accepts new attempts. Previous answers and results are kept.","CATALOG_LEGACY_PLACEMENT_RETIRED");
            AssessmentTimePolicy.RequireAssessmentOpen(DateTimeOffset.UtcNow, assessment.Deadline);
        }

        var maxScore = await (
            from aq in _context.AssessmentQuestions.AsNoTracking()
            join q in _context.Questions.AsNoTracking() on aq.QuestionId equals q.Id
            where aq.AssessmentId == request.AssessmentId && q.IsActive
                && (!isStaged || aq.Stage == AssessmentStaging.RoutingStage)
            select aq.PointsOverride ?? q.Points)
            .SumAsync(cancellationToken);

        if (isStaged && maxScore <= 0)
        {
            throw new ConflictException("This staged assessment has no routing stage yet.");
        }

        if (inProgress is not null)
        {
            var expires = AssessmentTimePolicy.GetEffectiveExpiresAt(
                inProgress.StartedAt,
                assessment.TimeLimitMinutes,
                assessment.Deadline);
            // Keep an expired attempt resumable until SubmitAttempt finalizes it.
            // This prevents a student who closed the browser from losing the only
            // Placement attempt without receiving a result.
            return new StartAttemptResult(inProgress.Id, inProgress.AttemptNumber, inProgress.StartedAt, expires);
        }

        var gradedCount = await _context.AssessmentAttempts.AsNoTracking()
            .CountAsync(t => t.AssessmentId == request.AssessmentId && t.StudentId == actor.Id
                && (t.Status == AttemptStatus.Graded || t.Status == AttemptStatus.Submitted || t.Status == AttemptStatus.Expired),
                cancellationToken);

        if (gradedCount >= assessment.MaxAttempts)
        {
            throw new ConflictException("No attempts remaining for this assessment.");
        }

        var attempt = new AssessmentAttempt
        {
            AssessmentId = request.AssessmentId,
            StudentId = actor.Id,
            AttemptNumber = (short)(gradedCount + 1),
            Status = AttemptStatus.InProgress,
            StartedAt = DateTimeOffset.UtcNow,
            MaxScore = maxScore
        };

        _context.AssessmentAttempts.Add(attempt);
        await _context.SaveChangesAsync(cancellationToken);

        return new StartAttemptResult(
            attempt.Id, attempt.AttemptNumber, attempt.StartedAt,
            AssessmentTimePolicy.GetEffectiveExpiresAt(
                attempt.StartedAt,
                assessment.TimeLimitMinutes,
                assessment.Deadline));
    }
}
