using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.SelfStudy.Ai;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.SelfStudy.Commands;

/// <summary>
/// Finishes a session early. With at least one answer it counts like a finished one; with none it is just left. A session that
/// has already ended is returned as it is.
/// </summary>
public sealed record CompleteSelfStudySessionCommand(long SessionId) : IRequest<SelfStudySessionDto>;

/// <summary>Leaves a session without counting it. A finished session cannot be left.</summary>
public sealed record AbandonSelfStudySessionCommand(long SessionId) : IRequest<SelfStudySessionDto>;

/// <summary>
/// Ends the sessions the student left open, as <see cref="SelfStudyLifecycle.LeaveAsync"/> does, and returns how many were ended.
/// It also asks, in the background, for new AI questions where the student is running out, so they are ready before the next
/// session.
/// </summary>
/// <param name="KeepRecent">
/// Sent by the Learning Hub: only sessions nobody has touched for <see cref="SelfStudyPolicy.OpenSetIdleTime"/> are ended, so a set
/// the student walked away from waits for "Continue". Without it every open session is ended, as the old self-study home of the
/// live site still asks.
/// </param>
public sealed record LeaveOpenSelfStudySessionsCommand(bool KeepRecent = false) : IRequest<int>;

public sealed class CompleteSelfStudySessionCommandValidator : AbstractValidator<CompleteSelfStudySessionCommand>
{
    public CompleteSelfStudySessionCommandValidator() => RuleFor(x => x.SessionId).GreaterThan(0);
}

public sealed class AbandonSelfStudySessionCommandValidator : AbstractValidator<AbandonSelfStudySessionCommand>
{
    public AbandonSelfStudySessionCommandValidator() => RuleFor(x => x.SessionId).GreaterThan(0);
}

public sealed class EndSelfStudySessionCommandHandler :
    IRequestHandler<CompleteSelfStudySessionCommand, SelfStudySessionDto>,
    IRequestHandler<AbandonSelfStudySessionCommand, SelfStudySessionDto>,
    IRequestHandler<LeaveOpenSelfStudySessionsCommand, int>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly ILogger<EndSelfStudySessionCommandHandler>? _logger;
    private readonly SelfStudyAiPolicy? _ai;
    private readonly ISelfStudyAiQueue? _aiQueue;

    public EndSelfStudySessionCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock,
        ILogger<EndSelfStudySessionCommandHandler>? logger = null, SelfStudyAiPolicy? ai = null, ISelfStudyAiQueue? aiQueue = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _logger = logger;
        _ai = ai;
        _aiQueue = aiQueue;
    }

    public Task<SelfStudySessionDto> Handle(CompleteSelfStudySessionCommand request, CancellationToken cancellationToken) =>
        EndAsync(request.SessionId, async (session, now, token) =>
        {
            if (session.Status != SelfStudyStatuses.InProgress) return false;
            await SelfStudyLifecycle.LeaveAsync(_context, session, now, token);
            return true;
        }, cancellationToken);

    public Task<SelfStudySessionDto> Handle(AbandonSelfStudySessionCommand request, CancellationToken cancellationToken) =>
        EndAsync(request.SessionId, (session, now, _) =>
        {
            if (session.Status == SelfStudyStatuses.Completed)
                throw new ConflictException("A finished practice session cannot be left.", SelfStudyCodes.SessionClosed);
            if (session.Status == SelfStudyStatuses.Abandoned) return Task.FromResult(false);
            SelfStudyLifecycle.Abandon(session, now);
            return Task.FromResult(true);
        }, cancellationToken);

    public async Task<int> Handle(LeaveOpenSelfStudySessionsCommand request, CancellationToken cancellationToken)
    {
        if (!await _context.HasSelfStudySchemaAsync(cancellationToken)) return 0;
        var studentId = await SelfStudyAccess.StudentIdAsync(_context, _currentUser, cancellationToken);
        var now = SelfStudyAccess.Now(_clock);

        List<SelfStudySession> left = [];
        var counted = false;
        await _context.ExecuteSelfStudyAsync(studentId, async token =>
        {
            counted = false; // a retried transaction starts again
            // A session made a moment ago and not touched yet is left alone: the student has just started it, and this
            // request may have been sent a moment before the Start that made it. With KeepRecent, so is any session touched
            // within the idle time.
            left = (await _context.SelfStudySessions.Include(s => s.Items)
                    .Where(s => s.StudentId == studentId && s.Status == SelfStudyStatuses.InProgress)
                    .ToListAsync(token))
                .Where(s => !SelfStudyLifecycle.IsFreshAndUntouched(s, now))
                .Where(s => !request.KeepRecent || now - LastTouchedAt(s) >= SelfStudyPolicy.Default.OpenSetIdleTime)
                .ToList();
            foreach (var session in left)
                counted |= await SelfStudyLifecycle.LeaveAsync(_context, session, now, token);
            if (left.Count > 0) await _context.SaveChangesAsync(token);
        }, cancellationToken);

        if (counted) await LearningStateWriter.RefreshAsync(_context, studentId, now, cancellationToken, _logger);
        foreach (var session in left)
            SelfStudyAiTrigger.RequestCheck(_ai, _aiQueue, studentId, session.Skill, session.QuestionCount);
        // The student is back where sessions start: new questions should be ready before the next one.
        if (_ai is { Enabled: true } && _aiQueue is not null)
            foreach (var skill in SelfStudyAiPolicy.Skills.Where(skill => left.All(session => session.Skill != skill)))
                _aiQueue.RequestWarmUp(studentId, skill);
        return left.Count;
    }

    /// <summary>When the session was started or last answered in, whichever is later.</summary>
    private static DateTimeOffset LastTouchedAt(SelfStudySession session) =>
        session.Items.Max(i => i.AnsweredAt) is { } answered && answered > session.CreatedAt ? answered : session.CreatedAt;

    /// <param name="change">Changes the session and says whether there is something to save.</param>
    private async Task<SelfStudySessionDto> EndAsync(long sessionId,
        Func<SelfStudySession, DateTimeOffset, CancellationToken, Task<bool>> change, CancellationToken cancellationToken)
    {
        var studentId = await SelfStudyAccess.StudentIdAsync(_context, _currentUser, cancellationToken);
        var now = SelfStudyAccess.Now(_clock);

        SelfStudySession? session = null;
        var changed = false;
        await _context.ExecuteSelfStudyAsync(studentId, async token =>
        {
            session = await _context.SelfStudySessions.Include(s => s.Items)
                .FirstOrDefaultAsync(s => s.Id == sessionId && s.StudentId == studentId, token)
                ?? throw new NotFoundException("Practice session not found.");
            changed = await change(session, now, token);
            if (changed) await _context.SaveChangesAsync(token);
        }, cancellationToken);

        if (changed && session!.Status == SelfStudyStatuses.Completed)
            await LearningStateWriter.RefreshAsync(_context, studentId, now, cancellationToken, _logger);
        // The next session of this skill should find new questions waiting.
        if (changed) SelfStudyAiTrigger.RequestCheck(_ai, _aiQueue, studentId, session!.Skill, session.QuestionCount);

        var reported = await SelfStudyViews.ReportedAsync(_context, studentId, session!.Items.Select(i => i.QuestionVersionId),
            cancellationToken);
        var level = session.Status == SelfStudyStatuses.InProgress
            ? null
            : await SelfStudyHistory.LevelProgressAsync(_context, studentId, session.Skill, now, SelfStudyPolicy.Default, cancellationToken);
        return SelfStudyViews.Session(session, reported, level);
    }
}
