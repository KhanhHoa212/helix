using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.ArchiveAssessment;

public class ArchiveAssessmentCommandHandler : IRequestHandler<ArchiveAssessmentCommand, AssessmentDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public ArchiveAssessmentCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<AssessmentDto> Handle(ArchiveAssessmentCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var assessment = await _context.Assessments
            .FirstOrDefaultAsync(a => a.Id == request.AssessmentId, cancellationToken);

        if (assessment is null)
        {
            throw new NotFoundException("Assessment", request.AssessmentId);
        }

        if (assessment.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The assessment was modified by another user. Please reload and retry.", "ASSESSMENT_CHANGED");
        }

        if (assessment.Purpose == AssessmentPurpose.Placement)
        {
            AssessmentAccess.RequireCoordinator(actor);
        }
        else if (assessment.Purpose == AssessmentPurpose.ClassTest)
        {
            var mentorId = await _context.Classes.AsNoTracking()
                .Where(c => c.Id == assessment.ClassId)
                .Select(c => (long?)c.MentorId)
                .SingleOrDefaultAsync(cancellationToken);
            AssessmentAccess.RequireMentorOfClass(actor, mentorId);
        }

        await VersionedAssessmentAccess.RequireLegacyAssessmentAsync(_context,assessment.Id,cancellationToken);
        assessment.Status = AssessmentStatus.Archived;
        await _context.SaveChangesAsync(cancellationToken);

        var count = await _context.AssessmentQuestions.AsNoTracking()
            .CountAsync(aq => aq.AssessmentId == assessment.Id, cancellationToken);

        return new AssessmentDto(assessment.Id, assessment.Title, assessment.Purpose, assessment.Status,
            assessment.BankId, assessment.ClassId, assessment.TimeLimitMinutes,
            assessment.MaxAttempts, count, assessment.IsStaged, assessment.CreatedAt, assessment.UpdatedAt);
    }
}
