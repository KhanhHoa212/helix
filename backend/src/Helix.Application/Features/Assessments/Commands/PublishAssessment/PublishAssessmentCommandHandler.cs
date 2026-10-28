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
            throw new ConflictException("The assessment was modified by another user. Please reload and retry.", "ASSESSMENT_CHANGED");
        }

        if (assessment.Purpose == AssessmentPurpose.Placement)
        {
            AssessmentAccess.RequireCoordinator(actor);
            if (assessment.IsStaged)
            {
                throw new ConflictException("Placement assessments use a fixed question set and cannot be staged.");
            }
        }
        else if (assessment.Purpose == AssessmentPurpose.ClassTest)
        {
            var mentorId = await _context.Classes.AsNoTracking()
                .Where(c => c.Id == assessment.ClassId)
                .Select(c => (long?)c.MentorId)
                .SingleOrDefaultAsync(cancellationToken);
            AssessmentAccess.RequireMentorOfClass(actor, mentorId);
        }

        var questionRows = await (
            from aq in _context.AssessmentQuestions.AsNoTracking()
            join q in _context.Questions.AsNoTracking() on aq.QuestionId equals q.Id
            where aq.AssessmentId == assessment.Id && q.IsActive
            select new { q.Id, q.IsActive, q.Type }
        ).ToListAsync(cancellationToken);

        var questionIds = questionRows.Select(q => q.Id).ToList();
        var optionRows = await _context.QuestionOptions.AsNoTracking()
            .Where(o => questionIds.Contains(o.QuestionId))
            .Select(o => new { o.QuestionId, o.IsCorrect })
            .ToListAsync(cancellationToken);

        var invalidQuestion = questionRows.FirstOrDefault(q =>
            !optionRows.Any(o => o.QuestionId == q.Id)
            || !optionRows.Any(o => o.QuestionId == q.Id && o.IsCorrect)
            || (q.Type == QuestionType.SingleChoice
                && optionRows.Count(o => o.QuestionId == q.Id && o.IsCorrect) != 1));

        if (invalidQuestion is not null)
        {
            throw new ConflictException("Every question must be active and have valid answer options before publishing.");
        }

        var questionCount = questionRows.Count(q => q.IsActive);

        if (questionCount == 0)
        {
            throw new ConflictException("Cannot publish an assessment without questions.");
        }

        if (assessment.IsStaged)
        {
            var stages = await _context.AssessmentQuestions.AsNoTracking()
                .Where(aq => aq.AssessmentId == assessment.Id && aq.Question.IsActive)
                .GroupBy(aq => aq.Stage)
                .Select(g => new { Stage = g.Key, Count = g.Count() })
                .ToListAsync(cancellationToken);

            foreach (var required in new[] { AssessmentStaging.RoutingStage, AssessmentStaging.EasyBranchStage, AssessmentStaging.HardBranchStage })
            {
                if (stages.All(s => s.Stage != required || s.Count == 0))
                {
                    throw new ConflictException($"Staged assessments need at least one question in stage {required}.");
                }
            }
        }

        assessment.Status = AssessmentStatus.Published;
        await _context.SaveChangesAsync(cancellationToken);

        return new AssessmentDto(assessment.Id, assessment.Title, assessment.Purpose, assessment.Status,
            assessment.BankId, assessment.ClassId, assessment.TimeLimitMinutes,
            assessment.MaxAttempts, questionCount, assessment.IsStaged, assessment.CreatedAt, assessment.UpdatedAt);
    }
}
