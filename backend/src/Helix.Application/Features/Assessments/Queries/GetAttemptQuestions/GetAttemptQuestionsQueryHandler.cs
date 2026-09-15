using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetAttemptQuestions;

/// <summary>Returns questions WITHOUT correct answers (anti-cheating).</summary>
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
            .Select(t => new { t.Id, t.AssessmentId, t.StudentId })
            .SingleOrDefaultAsync(cancellationToken);

        if (attempt is null)
        {
            throw new NotFoundException("Attempt", request.AttemptId);
        }

        if (attempt.StudentId != actor.Id)
        {
            throw new ForbiddenAccessException("You may only view your own attempt.");
        }

        var questions = await (
            from aq in _context.AssessmentQuestions.AsNoTracking()
            join q in _context.Questions.AsNoTracking() on aq.QuestionId equals q.Id
            where aq.AssessmentId == attempt.AssessmentId && q.IsActive
            orderby aq.Order
            select new { aq, q })
            .ToListAsync(cancellationToken);

        var options = await _context.QuestionOptions.AsNoTracking()
            .Where(o => questions.Select(x => x.q.Id).Contains(o.QuestionId))
            .OrderBy(o => o.Order)
            .Select(o => new { o.QuestionId, o.Id, o.Content, o.Order })
            .ToListAsync(cancellationToken);

        return questions.Select(x => new AttemptQuestionDto(
            x.q.Id, x.q.SkillAreaId, x.q.Type, x.q.Content,
            x.aq.PointsOverride ?? x.q.Points, x.aq.Order,
            options.Where(o => o.QuestionId == x.q.Id)
                .Select(o => new AssessmentOptionDto(o.Id, o.Content, o.Order))
                .ToList())).ToList();
    }
}
