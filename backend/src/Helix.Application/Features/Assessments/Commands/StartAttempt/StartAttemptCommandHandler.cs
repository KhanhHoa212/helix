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

        var assessment = await _context.Assessments.AsNoTracking()
            .Where(a => a.Id == request.AssessmentId)
            .Select(a => new { a.Id, a.Purpose, a.Status, a.TimeLimitMinutes, a.MaxAttempts })
            .SingleOrDefaultAsync(cancellationToken);

        if (assessment is null)
        {
            throw new NotFoundException("Assessment", request.AssessmentId);
        }

        if (assessment.Status != AssessmentStatus.Published)
        {
            throw new ConflictException("This assessment is not available.");
        }

        var maxScore = await (
            from aq in _context.AssessmentQuestions.AsNoTracking()
            join q in _context.Questions.AsNoTracking() on aq.QuestionId equals q.Id
            where aq.AssessmentId == request.AssessmentId && q.IsActive
            select aq.PointsOverride ?? q.Points)
            .SumAsync(cancellationToken);

        // Resume in-progress attempt if any.
        var inProgress = await _context.AssessmentAttempts
            .Where(t => t.AssessmentId == request.AssessmentId && t.StudentId == actor.Id && t.Status == AttemptStatus.InProgress)
            .SingleOrDefaultAsync(cancellationToken);

        if (inProgress is not null)
        {
            var expires = inProgress.StartedAt.AddMinutes(assessment.TimeLimitMinutes);
            if (expires > DateTimeOffset.UtcNow)
            {
                return new StartAttemptResult(inProgress.Id, inProgress.AttemptNumber, inProgress.StartedAt, expires);
            }

            inProgress.Status = AttemptStatus.Expired;
            await _context.SaveChangesAsync(cancellationToken);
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
            attempt.StartedAt.AddMinutes(assessment.TimeLimitMinutes));
    }
}
