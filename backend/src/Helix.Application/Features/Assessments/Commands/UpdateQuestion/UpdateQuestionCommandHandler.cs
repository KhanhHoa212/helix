using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.UpdateQuestion;

public class UpdateQuestionCommandHandler : IRequestHandler<UpdateQuestionCommand, Unit>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public UpdateQuestionCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<Unit> Handle(UpdateQuestionCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var question = await _context.Questions
            .Include(q => q.Options)
            .FirstOrDefaultAsync(q => q.Id == request.QuestionId, cancellationToken);

        if (question is null || !question.IsActive)
        {
            throw new NotFoundException(nameof(Question), request.QuestionId);
        }

        var bank = await _context.QuestionBanks.AsNoTracking()
            .Where(b => b.Id == question.BankId)
            .Select(b => new { b.Type, b.ClassId })
            .SingleOrDefaultAsync(cancellationToken);

        if (bank is null)
        {
            throw new NotFoundException(nameof(QuestionBank), question.BankId);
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
            throw new ConflictException("Questions used by a published assessment cannot be edited.", "QUESTION_PUBLISHED_EDIT");
        }

        // Optimistic concurrency: reject stale edits (BR-28 style).
        if (question.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The question was modified by another user. Please reload and retry.", "QUESTION_CHANGED");
        }

        if (string.IsNullOrWhiteSpace(request.Content)
            || request.Points <= 0
            || request.AllowedPlays < 0
            || request.Options.Count < 2
            || request.Options.Any(o => string.IsNullOrWhiteSpace(o.Content))
            || request.Options.All(o => !o.IsCorrect)
            || (request.Type == QuestionType.SingleChoice && request.Options.Count(o => o.IsCorrect) != 1))
        {
            throw new ValidationException("Question", "A question needs content, positive points, at least 2 non-empty options and valid correct answers.");
        }

        question.Content = request.Content.Trim();
        question.Points = request.Points;
        question.Type = request.Type;
        question.AllowPracticeReuse = request.AllowPracticeReuse;
        question.AudioStorageKey = string.IsNullOrWhiteSpace(request.AudioStorageKey) ? null : request.AudioStorageKey.Trim();
        question.AudioTranscript = string.IsNullOrWhiteSpace(request.AudioTranscript) ? null : request.AudioTranscript.Trim();
        question.AllowedPlays = request.AllowedPlays;

        // Soft-replace options: remove missing, update existing, add new.
        var incomingIds = request.Options.Where(o => o.OptionId.HasValue).Select(o => o.OptionId!.Value).ToHashSet();
        var existingIds = question.Options.Select(o => o.Id).ToHashSet();
        if (incomingIds.Any(optionId => !existingIds.Contains(optionId)))
        {
            throw new ValidationException("Options", "One or more options do not belong to this question.");
        }

        var toRemove = question.Options.Where(o => !incomingIds.Contains(o.Id)).ToList();
        foreach (var dead in toRemove)
        {
            _context.QuestionOptions.Remove(dead);
        }

        var order = 0;
        foreach (var input in request.Options)
        {
            if (input.OptionId.HasValue)
            {
                var existing = question.Options.FirstOrDefault(o => o.Id == input.OptionId.Value);
                if (existing is not null)
                {
                    existing.Content = input.Content.Trim();
                    existing.IsCorrect = input.IsCorrect;
                    existing.Order = order++;
                }
            }
            else
            {
                question.Options.Add(new QuestionOption
                {
                    Content = input.Content.Trim(),
                    IsCorrect = input.IsCorrect,
                    Order = order++
                });
            }
        }

        await _context.SaveChangesAsync(cancellationToken);
        return Unit.Value;
    }
}
