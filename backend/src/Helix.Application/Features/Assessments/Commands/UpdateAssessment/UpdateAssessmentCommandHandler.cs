using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.UpdateAssessment;

public class UpdateAssessmentCommandHandler : IRequestHandler<UpdateAssessmentCommand, AssessmentDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public UpdateAssessmentCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<AssessmentDto> Handle(UpdateAssessmentCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var assessment = await _context.Assessments
            .FirstOrDefaultAsync(a => a.Id == request.AssessmentId, cancellationToken);

        if (assessment is null)
        {
            throw new NotFoundException("Assessment", request.AssessmentId);
        }

        if (assessment.Status != AssessmentStatus.Draft)
        {
            throw new ConflictException("Only draft assessments can be updated.", "ASSESSMENT_DRAFT_ONLY");
        }

        if (assessment.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The assessment was modified by another user. Please reload and retry.", "ASSESSMENT_CHANGED");
        }

        switch (assessment.Purpose)
        {
            case AssessmentPurpose.Placement:
                AssessmentAccess.RequireCoordinator(actor);
                break;
            case AssessmentPurpose.ClassTest:
                var mentorId = await _context.Classes.AsNoTracking()
                    .Where(c => c.Id == assessment.ClassId)
                    .Select(c => (long?)c.MentorId)
                    .SingleOrDefaultAsync(cancellationToken);
                AssessmentAccess.RequireMentorOfClass(actor, mentorId);
                break;
            default:
                AssessmentAccess.RequireStudent(actor);
                break;
        }

        if (assessment.Purpose == AssessmentPurpose.Placement && request.IsStaged)
        {
            throw new ConflictException("Placement assessments use a fixed question set and cannot be staged.");
        }

        assessment.Title = request.Title.Trim();
        assessment.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
        assessment.TimeLimitMinutes = request.TimeLimitMinutes;
        assessment.ElementaryThreshold = request.ElementaryThreshold;
        assessment.IntermediateThreshold = request.IntermediateThreshold;
        assessment.IsStaged = assessment.Purpose != AssessmentPurpose.Placement && request.IsStaged;
        assessment.BranchThreshold = request.BranchThreshold;
        assessment.Deadline = request.Deadline;

        await _context.SaveChangesAsync(cancellationToken);

        var count = await _context.AssessmentQuestions.AsNoTracking()
            .CountAsync(aq => aq.AssessmentId == assessment.Id, cancellationToken);

        return new AssessmentDto(assessment.Id, assessment.Title, assessment.Purpose, assessment.Status,
            assessment.BankId, assessment.ClassId, assessment.TimeLimitMinutes,
            assessment.MaxAttempts, count, assessment.IsStaged, assessment.CreatedAt, assessment.UpdatedAt);
    }
}
