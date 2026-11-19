using Helix.Application.Features.AdaptivePlacement;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.SaveAnswers;

public class SaveAnswersCommandHandler : IRequestHandler<SaveAnswersCommand, Unit>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public SaveAnswersCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<Unit> Handle(SaveAnswersCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var attempt = await _context.AssessmentAttempts
            .Include(t => t.Assessment)
            .FirstOrDefaultAsync(t => t.Id == request.AttemptId, cancellationToken);

        if (attempt is null)
        {
            throw new NotFoundException("Attempt", request.AttemptId);
        }

        if (attempt.StudentId != actor.Id)
        {
            throw new ForbiddenAccessException("You may only save your own answers.");
        }

        await VersionedAssessmentAccess.RequireLegacyAttemptAsync(_context,request.AttemptId,cancellationToken);

        if (attempt.Status != AttemptStatus.InProgress)
        {
            throw new ConflictException("This attempt is no longer in progress.");
        }

        AssessmentTimePolicy.RequireAttemptOpen(
            DateTimeOffset.UtcNow,
            attempt.StartedAt,
            attempt.Assessment.TimeLimitMinutes,
            attempt.Assessment.Deadline);

        var validQuestionIds = await _context.AssessmentQuestions.AsNoTracking()
            .Where(aq => aq.AssessmentId == attempt.AssessmentId)
            .Select(aq => aq.QuestionId)
            .ToListAsync(cancellationToken);
        var valid = validQuestionIds.ToHashSet();

        var optionRows = await _context.QuestionOptions.AsNoTracking()
            .Where(o => valid.Contains(o.QuestionId))
            .Select(o => new { o.QuestionId, o.Id })
            .ToListAsync(cancellationToken);
        var validOptions = optionRows
            .GroupBy(o => o.QuestionId)
            .ToDictionary(g => g.Key, g => g.Select(o => o.Id).ToHashSet());

        foreach (var input in request.Answers)
        {
            if (!valid.Contains(input.QuestionId))
            {
                throw new ValidationException("Answers", $"Question {input.QuestionId} is not part of this assessment.");
            }

            var selectedOptionIds = input.SelectedOptionIds.Distinct().ToList();
            if (!validOptions.TryGetValue(input.QuestionId, out var optionsForQuestion)
                || selectedOptionIds.Any(id => !optionsForQuestion.Contains(id)))
            {
                throw new ValidationException("Answers", $"One or more options are not valid for question {input.QuestionId}.");
            }

            var existing = await _context.AttemptAnswers
                .FirstOrDefaultAsync(a => a.AttemptId == attempt.Id && a.QuestionId == input.QuestionId, cancellationToken);

            var payload = JsonSerializer.Serialize(selectedOptionIds.OrderBy(x => x));

            if (existing is null)
            {
                _context.AttemptAnswers.Add(new AttemptAnswer
                {
                    AttemptId = attempt.Id,
                    QuestionId = input.QuestionId,
                    SelectedOptionIds = payload
                });
            }
            else
            {
                existing.SelectedOptionIds = payload;
            }
        }

        await _context.SaveChangesAsync(cancellationToken);
        return Unit.Value;
    }
}
