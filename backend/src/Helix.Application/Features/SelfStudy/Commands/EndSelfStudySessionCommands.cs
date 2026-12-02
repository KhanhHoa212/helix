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
    IRequestHandler<AbandonSelfStudySessionCommand, SelfStudySessionDto>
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
            if (session.Items.All(i => i.AnsweredAt is null))
            {
                SelfStudyLifecycle.Abandon(session, now);
                return true;
            }
            await SelfStudyLifecycle.CompleteAsync(_context, session, now, token);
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
