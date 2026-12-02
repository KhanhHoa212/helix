using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.SelfStudy.Queries;

/// <summary>One of the student's own sessions, open or finished.</summary>
public sealed record GetSelfStudySessionQuery(long SessionId) : IRequest<SelfStudySessionDto>;

/// <summary>The student's finished sessions, newest first.</summary>
public sealed record GetSelfStudyHistoryQuery(int PageNumber = 1, int PageSize = 10)
    : IRequest<PagedResponse<SelfStudyHistoryItemDto>>;

public sealed record SelfStudyHistoryItemDto(
    long Id,
    string Skill,
    string PracticeLevel,
    int QuestionCount,
    int AnsweredCount,
    int CorrectCount,
    DateTimeOffset EndedAt);

public sealed class GetSelfStudyHistoryQueryValidator : AbstractValidator<GetSelfStudyHistoryQuery>
{
    public GetSelfStudyHistoryQueryValidator()
    {
        RuleFor(x => x.PageNumber).GreaterThan(0);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 100);
    }
}

public sealed class SelfStudyQueryHandler :
    IRequestHandler<GetSelfStudySessionQuery, SelfStudySessionDto>,
    IRequestHandler<GetSelfStudyHistoryQuery, PagedResponse<SelfStudyHistoryItemDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public SelfStudyQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService? clock = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock ?? new SystemClock();
    }

    private sealed class SystemClock : IDateTimeService { public DateTime UtcNow => DateTime.UtcNow; }

    public async Task<SelfStudySessionDto> Handle(GetSelfStudySessionQuery request, CancellationToken cancellationToken)
    {
        var studentId = await SelfStudyAccess.StudentIdAsync(_context, _currentUser, cancellationToken);
        // Another student's session is "not found", so nothing can be learnt from the id.
        var session = await _context.SelfStudySessions.AsNoTracking().Include(s => s.Items)
            .FirstOrDefaultAsync(s => s.Id == request.SessionId && s.StudentId == studentId, cancellationToken)
            ?? throw new NotFoundException("Practice session not found.");
        var reported = await SelfStudyViews.ReportedAsync(_context, studentId, session.Items.Select(i => i.QuestionVersionId),
            cancellationToken);
        // An ended session shows where practice stands now: two more reads, only for the result screen.
        var level = session.Status == SelfStudyStatuses.InProgress
            ? null
            : await SelfStudyHistory.LevelProgressAsync(_context, studentId, session.Skill, SelfStudyAccess.Now(_clock),
                SelfStudyPolicy.Default, cancellationToken);
        return SelfStudyViews.Session(session, reported, level);
    }

    public async Task<PagedResponse<SelfStudyHistoryItemDto>> Handle(GetSelfStudyHistoryQuery request,
        CancellationToken cancellationToken)
    {
        var studentId = await SelfStudyAccess.StudentIdAsync(_context, _currentUser, cancellationToken);
        var finished = _context.SelfStudySessions.AsNoTracking()
            .Where(s => s.StudentId == studentId && s.Status == SelfStudyStatuses.Completed);
        var total = await finished.CountAsync(cancellationToken);
        var rows = await finished
            .OrderByDescending(s => s.EndedAt).ThenByDescending(s => s.Id)
            .Skip((request.PageNumber - 1) * request.PageSize).Take(request.PageSize)
            .Select(s => new
            {
                s.Id, s.Skill, s.PracticeLevel, s.QuestionCount, s.CorrectCount, s.EndedAt,
                Answered = s.Items.Count(i => i.AnsweredAt != null),
            })
            .ToListAsync(cancellationToken);

        return new PagedResponse<SelfStudyHistoryItemDto>
        {
            Items = rows.Select(r => new SelfStudyHistoryItemDto(r.Id, r.Skill, r.PracticeLevel, r.QuestionCount, r.Answered,
                r.CorrectCount, r.EndedAt!.Value)).ToList(),
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = total,
        };
    }
}
