using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.DeactivateQuestion;

public class DeactivateQuestionCommandHandler : IRequestHandler<DeactivateQuestionCommand, Unit>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public DeactivateQuestionCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<Unit> Handle(DeactivateQuestionCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var question = await _context.Questions
            .FirstOrDefaultAsync(q => q.Id == request.QuestionId, cancellationToken);

        if (question is null)
        {
            throw new NotFoundException("Question", request.QuestionId);
        }

        var bank = await _context.QuestionBanks.AsNoTracking()
            .Where(b => b.Id == question.BankId)
            .Select(b => new { b.Type, b.ClassId })
            .SingleOrDefaultAsync(cancellationToken);

        if (bank is null)
        {
            throw new NotFoundException("QuestionBank", question.BankId);
        }

        if (bank.Type == BankType.Placement)
        {
            throw AssessmentAccess.LegacyPlacementRetired();
        }
        else if (bank.Type == BankType.Class)
        {
            var mentorId = await _context.Classes.AsNoTracking()
                .Where(c => c.Id == bank.ClassId)
                .Select(c => (long?)c.MentorId)
                .SingleOrDefaultAsync(cancellationToken);
            AssessmentAccess.RequireMentorOfClass(actor, mentorId);
        }
        else
        {
            throw new ForbiddenAccessException("This question bank is not editable by the current user.");
        }

        var isUsedByPublishedAssessment = await (
            from aq in _context.AssessmentQuestions.AsNoTracking()
            join assessment in _context.Assessments.AsNoTracking()
                on aq.AssessmentId equals assessment.Id
            where aq.QuestionId == request.QuestionId
                && assessment.Status == AssessmentStatus.Published
            select aq.AssessmentId).AnyAsync(cancellationToken);

        if (isUsedByPublishedAssessment)
        {
            throw new ConflictException("Questions used by a published assessment cannot be deactivated.", "QUESTION_PUBLISHED_DEACTIVATE");
        }

        if (question.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The question was modified by another user. Please reload and retry.", "QUESTION_CHANGED");
        }

        question.IsActive = false;
        await _context.SaveChangesAsync(cancellationToken);
        return Unit.Value;
    }
}
