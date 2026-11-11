using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.ReorderAssessmentQuestions;

public class ReorderAssessmentQuestionsCommandHandler : IRequestHandler<ReorderAssessmentQuestionsCommand, Unit>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public ReorderAssessmentQuestionsCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<Unit> Handle(ReorderAssessmentQuestionsCommand request, CancellationToken cancellationToken)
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
            throw new ConflictException("Questions can only be reordered in draft assessments.");
        }

        if (assessment.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The assessment was modified by another user. Please reload and retry.");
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
        else
        {
            throw new ForbiddenAccessException("This assessment cannot be reordered by the current user.");
        }

        if (request.QuestionIds.Count != request.QuestionIds.Distinct().Count())
        {
            throw new ValidationException("QuestionIds", "Question order contains duplicates.");
        }

        var links = await _context.AssessmentQuestions
            .Where(aq => aq.AssessmentId == request.AssessmentId && aq.Question.IsActive)
            .ToListAsync(cancellationToken);
        var linkedIds = links.Select(aq => aq.QuestionId).ToHashSet();
        if (!linkedIds.SetEquals(request.QuestionIds))
        {
            throw new ValidationException("QuestionIds", "Question order must contain every active question in the assessment exactly once.");
        }

        var linkByQuestion = links.ToDictionary(aq => aq.QuestionId);
        for (var order = 0; order < request.QuestionIds.Count; order++)
        {
            linkByQuestion[request.QuestionIds[order]].Order = order;
        }

        await _context.SaveChangesAsync(cancellationToken);
        return Unit.Value;
    }
}
