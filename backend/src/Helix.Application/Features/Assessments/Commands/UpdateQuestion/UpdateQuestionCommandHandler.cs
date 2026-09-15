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
        await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var question = await _context.Questions
            .Include(q => q.Options)
            .FirstOrDefaultAsync(q => q.Id == request.QuestionId, cancellationToken);

        if (question is null || !question.IsActive)
        {
            throw new NotFoundException(nameof(Question), request.QuestionId);
        }

        // Optimistic concurrency: reject stale edits (BR-28 style).
        if (question.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The question was modified by another user. Please reload and retry.");
        }

        if (request.Options.Count < 2 || request.Options.All(o => !o.IsCorrect))
        {
            throw new ValidationException("Options", "A question requires at least 2 options with one correct.");
        }

        question.Content = request.Content.Trim();
        question.Points = request.Points;
        question.Type = request.Type;
        question.AllowPracticeReuse = request.AllowPracticeReuse;

        // Soft-replace options: remove missing, update existing, add new.
        var incomingIds = request.Options.Where(o => o.OptionId.HasValue).Select(o => o.OptionId!.Value).ToHashSet();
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
