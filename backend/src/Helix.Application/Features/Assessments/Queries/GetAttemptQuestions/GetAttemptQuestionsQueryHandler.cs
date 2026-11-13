using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetAttemptQuestions;

/// <summary>
/// Returns questions WITHOUT correct answers (anti-cheating).
/// For staged assessments only the current stage is returned (no branch leak).
/// </summary>
public class GetAttemptQuestionsQueryHandler : IRequestHandler<GetAttemptQuestionsQuery, IReadOnlyList<AttemptQuestionDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetAttemptQuestionsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyList<AttemptQuestionDto>> Handle(GetAttemptQuestionsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var attempt = await _context.AssessmentAttempts.AsNoTracking()
            .Where(t => t.Id == request.AttemptId)
            .Select(t => new
            {
                t.Id,
                t.AssessmentId,
                t.StudentId,
                t.Status,
                t.CurrentStage,
                t.BranchStage,
                IsStaged = t.Assessment.Purpose != Domain.Enums.AssessmentPurpose.Placement
                    && t.Assessment.IsStaged
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (attempt is null)
        {
            throw new NotFoundException("Attempt", request.AttemptId);
        }

        if (attempt.StudentId != actor.Id)
        {
            throw new ForbiddenAccessException("You may only view your own attempt.");
        }

        await VersionedAssessmentAccess.RequireLegacyAttemptAsync(_context,request.AttemptId,cancellationToken);

        if (attempt.Status != AttemptStatus.InProgress)
        {
            throw new ConflictException("This attempt has already been submitted. Please view the result.");
        }

        var wantedStage = attempt.IsStaged ? AssessmentStaging.WantedStage(attempt.CurrentStage, attempt.BranchStage) : (short?)null;

        var questions = await (
            from aq in _context.AssessmentQuestions.AsNoTracking()
            join q in _context.Questions.AsNoTracking() on aq.QuestionId equals q.Id
            where aq.AssessmentId == attempt.AssessmentId && q.IsActive
                && (wantedStage == null || aq.Stage == wantedStage)
            orderby aq.Order
            select new { aq, q })
            .ToListAsync(cancellationToken);

        var options = await _context.QuestionOptions.AsNoTracking()
            .Where(o => questions.Select(x => x.q.Id).Contains(o.QuestionId))
            .OrderBy(o => o.Order)
            .Select(o => new { o.QuestionId, o.Id, o.Content, o.Order })
            .ToListAsync(cancellationToken);

        var savedAnswers = await _context.AttemptAnswers.AsNoTracking()
            .Where(a => a.AttemptId == attempt.Id)
            .Select(a => new { a.QuestionId, a.SelectedOptionIds })
            .ToListAsync(cancellationToken);
        var savedAnswerLookup = savedAnswers.ToDictionary(
            a => a.QuestionId,
            a => AttemptGrader.ParseSelected(a.SelectedOptionIds).ToList());

        return AttemptShuffler.Shuffle(attempt.Id, questions.Select(x => new AttemptQuestionDto(
            x.q.Id, x.q.SkillAreaId, x.q.Type, x.q.Content,
            x.aq.PointsOverride ?? x.q.Points, x.aq.Order,
            x.q.AudioStorageKey != null, x.q.AllowedPlays,
            options.Where(o => o.QuestionId == x.q.Id)
                .Select(o => new AssessmentOptionDto(o.Id, o.Content, o.Order))
                .ToList(),
            savedAnswerLookup.TryGetValue(x.q.Id, out var selected) ? selected : new List<long>())).ToList());
    }
}
