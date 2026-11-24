using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.DeleteAssessment;

public class DeleteAssessmentCommandHandler : IRequestHandler<DeleteAssessmentCommand, DeleteAssessmentResult>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IAuditScope? _auditScope;

    public DeleteAssessmentCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IAuditScope? auditScope = null)
    {
        _context = context;
        _currentUser = currentUser;
        _auditScope = auditScope;
    }

    public async Task<DeleteAssessmentResult> Handle(DeleteAssessmentCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var assessment = await _context.Assessments
            .Include(a => a.AssessmentQuestions)
            .FirstOrDefaultAsync(a => a.Id == request.AssessmentId, cancellationToken);

        if (assessment is null)
        {
            throw new NotFoundException("Assessment", request.AssessmentId);
        }

        if (assessment.Purpose == AssessmentPurpose.Placement)
        {
            throw AssessmentAccess.LegacyPlacementRetired();
        }
        else if (assessment.Purpose == AssessmentPurpose.ClassTest)
        {
            var mentorId = await _context.Classes.AsNoTracking()
                .Where(c => c.Id == assessment.ClassId)
                .Select(c => (long?)c.MentorId)
                .SingleOrDefaultAsync(cancellationToken);
            AssessmentAccess.RequireMentorOfClass(actor, mentorId);
        }
        else if (assessment.Purpose == AssessmentPurpose.Practice)
        {
            if (assessment.CreatedBy != actor.Id && actor.Role != UserRole.Admin)
            {
                throw new ForbiddenAccessException("You may only delete your own practice assessment.");
            }
        }

        await VersionedAssessmentAccess.RequireLegacyAssessmentAsync(_context,assessment.Id,cancellationToken);

        // BR-41: students' attempts, answers and results are business data and are never hard-deleted.
        // An assessment that has attempts is archived instead (the same state change as
        // ArchiveAssessmentCommandHandler); an already archived one is left as it is.
        var attemptCount = await _context.AssessmentAttempts
            .CountAsync(a => a.AssessmentId == assessment.Id, cancellationToken);

        if (attemptCount > 0)
        {
            assessment.Status = AssessmentStatus.Archived;
            _auditScope?.Enrich(null, $"Assessment \"{assessment.Title}\" has {attemptCount} attempt(s); archived instead of deleted, attempts, answers and results kept.");
            await _context.SaveChangesAsync(cancellationToken);
            return new DeleteAssessmentResult(true);
        }

        var assessmentQuestions = await _context.AssessmentQuestions
            .Where(aq => aq.AssessmentId == assessment.Id)
            .ToListAsync(cancellationToken);
        if (assessmentQuestions.Count > 0)
        {
            _context.AssessmentQuestions.RemoveRange(assessmentQuestions);
        }

        _auditScope?.Enrich(null, $"Assessment \"{assessment.Title}\" had no attempts and was deleted.");
        _context.Assessments.Remove(assessment);

        await _context.SaveChangesAsync(cancellationToken);
        return new DeleteAssessmentResult(false);
    }
}
