using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Commands.ExtendAiPracticeSession;

/// <summary>"Keep talking": once per call, add turns after the call reached (or neared) its end.</summary>
public sealed record ExtendAiPracticeSessionCommand(long SessionId) : IRequest<AiCallStateDto>;

public sealed class ExtendAiPracticeSessionCommandHandler
    : IRequestHandler<ExtendAiPracticeSessionCommand, AiCallStateDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public ExtendAiPracticeSessionCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<AiCallStateDto> Handle(ExtendAiPracticeSessionCommand request, CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var session = await _context.AiPracticeSessions
            .Include(s => s.Turns)
            .FirstOrDefaultAsync(s => s.Id == request.SessionId && s.StudentId == studentId, cancellationToken)
            ?? throw new NotFoundException("AI practice session not found.");

        if (!string.Equals(session.Status, "Active", StringComparison.OrdinalIgnoreCase))
            throw new ConflictException("Phiên hội thoại đã kết thúc.");

        if (session.MaxUserTurns <= 0)
            return AiCallPlan.BuildState(session); // legacy call without a limit: nothing to extend

        if (session.IsExtended)
            throw new ConflictException("Bạn đã chọn nói tiếp một lần cho cuộc gọi này.", "AI_CALL_ALREADY_EXTENDED");

        var userTurns = AiCallPlan.CountUserTurns(session.Turns);
        session.MaxUserTurns = Math.Max(session.MaxUserTurns, userTurns) + AiCallPlan.ExtensionTurns(session.CefrLevel);
        session.IsExtended = true;
        session.UpdatedAt = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);
        await _context.SaveChangesAsync(cancellationToken);

        return AiCallPlan.BuildState(session);
    }
}
