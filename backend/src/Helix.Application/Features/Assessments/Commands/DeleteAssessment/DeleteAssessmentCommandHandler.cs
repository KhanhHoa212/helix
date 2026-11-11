using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.DeleteAssessment;

public class DeleteAssessmentCommandHandler : IRequestHandler<DeleteAssessmentCommand>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public DeleteAssessmentCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task Handle(DeleteAssessmentCommand request, CancellationToken cancellationToken)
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

        // Clean up attempts and results if any exist so that FK constraints don't block deletion
        var attempts = await _context.AssessmentAttempts
            .Where(a => a.AssessmentId == assessment.Id)
            .ToListAsync(cancellationToken);

        if (attempts.Count > 0)
        {
            var attemptIds = attempts.Select(a => a.Id).ToList();

            var results = await _context.AssessmentResults
                .Where(r => r.AssessmentId == assessment.Id || attemptIds.Contains(r.AttemptId))
                .ToListAsync(cancellationToken);
            _context.AssessmentResults.RemoveRange(results);

            var answers = await _context.AttemptAnswers
                .Where(ans => attemptIds.Contains(ans.AttemptId))
                .ToListAsync(cancellationToken);
            _context.AttemptAnswers.RemoveRange(answers);

            _context.AssessmentAttempts.RemoveRange(attempts);
        }

        var assessmentQuestions = await _context.AssessmentQuestions
            .Where(aq => aq.AssessmentId == assessment.Id)
            .ToListAsync(cancellationToken);
        if (assessmentQuestions.Count > 0)
        {
            _context.AssessmentQuestions.RemoveRange(assessmentQuestions);
        }

        _context.Assessments.Remove(assessment);

        await _context.SaveChangesAsync(cancellationToken);
    }
}
