using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.PublishAssessment;

public class PublishAssessmentCommandHandler : IRequestHandler<PublishAssessmentCommand, AssessmentDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public PublishAssessmentCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<AssessmentDto> Handle(PublishAssessmentCommand request, CancellationToken cancellationToken)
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
            throw new ConflictException("Only draft assessments can be published.");
        }

        if (assessment.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The assessment was modified by another user. Please reload and retry.");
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

        var questionCount = await _context.AssessmentQuestions.AsNoTracking()
            .CountAsync(aq => aq.AssessmentId == assessment.Id, cancellationToken);

        if (questionCount == 0)
        {
            throw new ConflictException("Cannot publish an assessment without questions.");
        }

        assessment.Status = AssessmentStatus.Published;
        await _context.SaveChangesAsync(cancellationToken);

        return new AssessmentDto(assessment.Id, assessment.Title, assessment.Purpose, assessment.Status,
            assessment.BankId, assessment.ClassId, assessment.TimeLimitMinutes,
            assessment.MaxAttempts, questionCount, assessment.CreatedAt, assessment.UpdatedAt);
    }
}
