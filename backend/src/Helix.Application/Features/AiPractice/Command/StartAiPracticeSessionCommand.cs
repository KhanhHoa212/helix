using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Commands.StartAiPracticeSession;

/// <summary>
/// Opens a call for a scenario. The scenario catalog lives in the frontend, which sends the
/// scenario's title, persona, opening line and goals; the level comes from the student's speaking level. An unfinished call of the same
/// scenario is resumed unless <see cref="ForceNew"/> ("Start over").
/// </summary>
public sealed record StartAiPracticeSessionCommand(
    string ScenarioId,
    string? ScenarioTitle = null,
    string? AiRole = null,
    string? CefrLevel = null,
    string? OpeningPrompt = null,
    IReadOnlyList<string>? SuggestedStarters = null,
    bool ForceNew = false,
    IReadOnlyList<string>? Objectives = null) : IRequest<AiPracticeSessionDto>;

public sealed class StartAiPracticeSessionCommandValidator : AbstractValidator<StartAiPracticeSessionCommand>
{
    public StartAiPracticeSessionCommandValidator()
    {
        RuleFor(x => x.ScenarioId).NotEmpty().MaximumLength(100);
        RuleFor(x => x.ScenarioTitle).NotEmpty().MaximumLength(200);
        RuleFor(x => x.AiRole).NotEmpty().MaximumLength(100);
        RuleFor(x => x.OpeningPrompt).NotEmpty().MaximumLength(1000);
        RuleFor(x => x.Objectives)
            .Must(o => o is null || o.Count <= AiCallPlan.MaxObjectives)
            .WithMessage($"A scenario can have at most {AiCallPlan.MaxObjectives} goals.");
        RuleForEach(x => x.Objectives).NotEmpty().MaximumLength(150);
    }
}

public sealed class StartAiPracticeSessionCommandHandler
    : IRequestHandler<StartAiPracticeSessionCommand, AiPracticeSessionDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IFileStorageService _storage;
    private readonly IStudentAiContextCache _studentContext;

    public StartAiPracticeSessionCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IFileStorageService storage,
        IStudentAiContextCache studentContext)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _storage = storage;
        _studentContext = studentContext;
    }

    public async Task<AiPracticeSessionDto> Handle(StartAiPracticeSessionCommand request, CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var student = await _context.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == studentId, cancellationToken)
            ?? throw new NotFoundException("Student account not found.");

        if (student.Role != UserRole.Student || student.Status != UserStatus.Active)
            throw new ForbiddenAccessException();

        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);

        var activeSessions = await _context.AiPracticeSessions
            .Include(s => s.Turns)
            .Where(s => s.StudentId == studentId && s.ScenarioId == request.ScenarioId && s.Status == "Active")
            .ToListAsync(cancellationToken);

        // Resume the latest unfinished call of this scenario (older duplicates are retired).
        var latest = activeSessions.MaxBy(s => s.CreatedAt);
        if (latest is not null && !request.ForceNew)
        {
            await RetireAsync(activeSessions.Where(s => s.Id != latest.Id).ToList(), now, cancellationToken);
            _studentContext.Prefetch(studentId, latest.Id);
            return ToDto(latest, await AiTurnMapper.ToDtosAsync(latest.Turns, _storage, _clock, cancellationToken));
        }

        await RetireAsync(activeSessions, now, cancellationToken);

        // The call is held at the student's speaking level; a level sent with the request (older clients send the scenario's) is ignored.
        var cefr = await SpeakingProgression.LevelAsync(_context, studentId, cancellationToken);
        // A free chat has no goals and no turn limit, whatever the request says (MaxUserTurns 0 = no limit).
        var isFreeChat = FreeChat.Is(request.ScenarioId);
        var session = new AiPracticeSession
        {
            StudentId = studentId,
            ScenarioId = isFreeChat ? FreeChat.ScenarioId : request.ScenarioId,
            ScenarioTitle = request.ScenarioTitle?.Trim() ?? request.ScenarioId,
            AiRole = request.AiRole?.Trim() ?? "English partner",
            CefrLevel = cefr,
            ObjectivesJson = isFreeChat
                ? null
                : AiCallPlan.SerializeObjectives(
                    AiCallPlan.CreateObjectives(request.Objectives, AiCallPlan.BaseTurnsForLevel(cefr))),
            MaxUserTurns = isFreeChat ? 0 : AiCallPlan.BaseTurnsForLevel(cefr),
            CreatedAt = now,
            UpdatedAt = now
        };
        _context.AiPracticeSessions.Add(session);
        await _context.SaveChangesAsync(cancellationToken);

        var starters = request.SuggestedStarters ?? [];
        var openingTurn = new AiPracticeTurn
        {
            SessionId = session.Id,
            Role = "assistant",
            Content = request.OpeningPrompt?.Trim() ?? "Hi! Let's practice English together.",
            SuggestedRepliesJson = JsonSerializer.Serialize(starters),
            CreatedAt = now
        };
        _context.AiPracticeTurns.Add(openingTurn);
        await _context.SaveChangesAsync(cancellationToken);

        // Loaded while the partner's greeting plays, so the learner's first turn does not wait on it.
        _studentContext.Prefetch(studentId, session.Id);

        return ToDto(session,
        [
            new AiConversationTurnDto(openingTurn.Id.ToString(), openingTurn.Role, openingTurn.Content, openingTurn.CreatedAt, null, null, starters)
        ]);
    }

    /// <summary>Unfinished calls being replaced: empty ones are deleted, others kept as Abandoned.</summary>
    private async Task RetireAsync(IReadOnlyList<AiPracticeSession> sessions, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (sessions.Count == 0)
            return;

        foreach (var old in sessions)
        {
            if (old.Turns.Any(t => t.Role == "user"))
            {
                old.Status = "Abandoned";
                old.UpdatedAt = now;
            }
            else
            {
                _context.AiPracticeSessions.Remove(old);
            }
        }
        await _context.SaveChangesAsync(cancellationToken);
    }

    private static AiPracticeSessionDto ToDto(AiPracticeSession session, IReadOnlyList<AiConversationTurnDto> turns) =>
        new(
            session.Id,
            session.ScenarioId,
            session.ScenarioTitle,
            session.CefrLevel,
            turns,
            session.Status,
            session.OverallScore,
            session.CompletedAt,
            AiCallPlan.BuildState(session));
}
