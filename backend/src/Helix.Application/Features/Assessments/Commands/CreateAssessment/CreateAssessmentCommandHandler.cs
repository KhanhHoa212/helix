using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.CreateAssessment;

public class CreateAssessmentCommandHandler : IRequestHandler<CreateAssessmentCommand, AssessmentDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public CreateAssessmentCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<AssessmentDto> Handle(CreateAssessmentCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var bank = await _context.QuestionBanks
            .AsNoTracking()
            .Where(b => b.Id == request.BankId)
            .Select(b => new { b.Id, b.Type, b.ClassId, b.IsLocked, b.OwnerId })
            .SingleOrDefaultAsync(cancellationToken);

        if (bank is null)
        {
            throw new NotFoundException(nameof(QuestionBank), request.BankId);
        }

        if (bank.IsLocked)
        {
            throw new ConflictException("The bank is locked and cannot accept new assessments.");
        }

        switch (request.Purpose)
        {
            case AssessmentPurpose.Placement:
                AssessmentAccess.RequireCoordinator(actor);
                if (bank.Type != BankType.Placement)
                {
                    throw new ValidationException("Bank", "Placement assessments must use a placement bank.");
                }

                break;
            case AssessmentPurpose.ClassTest:
                if (request.ClassId is null)
                {
                    throw new ValidationException("ClassId", "Class test requires a class.");
                }

                var mentorId = await _context.Classes
                    .AsNoTracking()
                    .Where(c => c.Id == request.ClassId.Value)
                    .Select(c => (long?)c.MentorId)
                    .SingleOrDefaultAsync(cancellationToken);
                if (mentorId is null)
                {
                    throw new NotFoundException(nameof(Class), request.ClassId.Value);
                }

                AssessmentAccess.RequireMentorOfClass(actor, mentorId);
                if (bank.Type != BankType.Class)
                {
                    throw new ValidationException("Bank", "Class tests must use a class bank.");
                }

                if (bank.ClassId != request.ClassId)
                {
                    throw new ValidationException("Bank", "The class test bank must belong to the selected class.");
                }

                if (bank.OwnerId != actor.Id)
                {
                    throw new ForbiddenAccessException("You may only use your own class question bank.");
                }

                break;
            case AssessmentPurpose.Practice:
                AssessmentAccess.RequireStudent(actor);
                if (bank.Type != BankType.Practice)
                {
                    throw new ValidationException("Bank", "Practice assessments must use a practice bank.");
                }

                if (bank.OwnerId != actor.Id)
                {
                    throw new ForbiddenAccessException("You may only use your own practice question bank.");
                }

                break;
            default:
                throw new ValidationException("Purpose", "Unknown assessment purpose.");
        }

        // Validate and assemble the complete graph before any write. One SaveChanges
        // uses EF's transaction for both the generated assessment key and its links.
        var pickedIds = new List<long>();
        if (request.QuestionCount is > 0)
        {
            var eligibleQuestionIds = await _context.Questions
                .AsNoTracking()
                .Where(q => q.BankId == request.BankId && q.IsActive)
                .Select(q => q.Id)
                .ToListAsync(cancellationToken);

            if (eligibleQuestionIds.Count == 0)
            {
                throw new ValidationException("QuestionCount", "The selected question bank does not have any active questions.");
            }

            if (request.QuestionCount.Value > eligibleQuestionIds.Count)
            {
                throw new ValidationException("QuestionCount", $"The selected bank only has {eligibleQuestionIds.Count} active question(s), which is fewer than the requested {request.QuestionCount.Value}.");
            }

            pickedIds = eligibleQuestionIds.OrderBy(_ => Guid.NewGuid()).Take(request.QuestionCount.Value).ToList();
        }

        string? programName = null;
        if (request.ProgramId.HasValue)
        {
            programName = await _context.Programs.AsNoTracking()
                .Where(p => p.Id == request.ProgramId.Value)
                .Select(p => p.Name)
                .FirstOrDefaultAsync(cancellationToken);
        }

        var assessment = new Assessment
        {
            Title = request.Title.Trim(),
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            Purpose = request.Purpose,
            Status = AssessmentStatus.Draft,
            BankId = request.BankId,
            ClassId = request.ClassId,
            ProgramId = request.ProgramId,
            TimeLimitMinutes = request.TimeLimitMinutes,
            MaxAttempts = request.Purpose == AssessmentPurpose.Placement ? 1 : request.MaxAttempts,
            ElementaryThreshold = request.ElementaryThreshold,
            IntermediateThreshold = request.IntermediateThreshold,
            IsStaged = request.Purpose != AssessmentPurpose.Placement && request.IsStaged,
            BranchThreshold = request.BranchThreshold,
            Deadline = request.Deadline,
            CreatedBy = actor.Id
        };

        for (var order = 0; order < pickedIds.Count; order++)
        {
            assessment.AssessmentQuestions.Add(new AssessmentQuestion
            {
                Assessment = assessment,
                QuestionId = pickedIds[order],
                Order = order,
                Stage = 1
            });
        }

        _context.Assessments.Add(assessment);
        await _context.SaveChangesAsync(cancellationToken);

        return new AssessmentDto(
            assessment.Id, assessment.Title, assessment.Purpose, assessment.Status,
            assessment.BankId, assessment.ClassId, assessment.TimeLimitMinutes,
            assessment.MaxAttempts, pickedIds.Count, assessment.IsStaged, assessment.CreatedAt, assessment.UpdatedAt,
            null, null, assessment.ProgramId, programName);
    }
}
