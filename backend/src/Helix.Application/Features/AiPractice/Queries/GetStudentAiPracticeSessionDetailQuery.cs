using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Queries.GetStudentAiPracticeSessionDetail;

public sealed record GetStudentAiPracticeSessionDetailQuery(long SessionId)
    : IRequest<StudentAiPracticeSessionDetailDto>;

public sealed class GetStudentAiPracticeSessionDetailQueryValidator : AbstractValidator<GetStudentAiPracticeSessionDetailQuery>
{
    public GetStudentAiPracticeSessionDetailQueryValidator()
    {
        RuleFor(x => x.SessionId).GreaterThan(0);
    }
}

public sealed class GetStudentAiPracticeSessionDetailQueryHandler
    : IRequestHandler<GetStudentAiPracticeSessionDetailQuery, StudentAiPracticeSessionDetailDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;
    private readonly IDateTimeService _clock;

    public GetStudentAiPracticeSessionDetailQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService storage,
        IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
        _clock = clock;
    }

    public async Task<StudentAiPracticeSessionDetailDto> Handle(
        GetStudentAiPracticeSessionDetailQuery request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var session = await _context.AiPracticeSessions
            .AsNoTracking()
            .Include(s => s.Turns.OrderBy(t => t.CreatedAt))
            .FirstOrDefaultAsync(s => s.Id == request.SessionId && s.StudentId == studentId, cancellationToken)
            ?? throw new NotFoundException("AI practice session not found.");

        var turnDtos = await AiTurnMapper.ToDtosAsync(session.Turns, _storage, _clock, cancellationToken);

        // Report of a finished call. Its mistakes come from its own stored report, one per sentence, each with the practice state of its
        // topic's mistake in the student's memory and an id "Fix it" can follow back to it (SessionMistakes). A topic that has since left
        // the memory is shown for reading only.
        AiSessionSummaryDto? summaryDto = null;
        if (AiPracticeJson.Read<GeminiSessionSummaryResult>(session.SummaryFeedbackJson) is { } summary)
        {
            var memoryJson = await _context.StudentAiMemories
                .AsNoTracking()
                .Where(m => m.StudentId == studentId)
                .Select(m => m.LearningMemoryJson)
                .FirstOrDefaultAsync(cancellationToken);
            var stored = AiPracticeJson.Memory(memoryJson).RecordedMistakes;

            var mistakes = SessionMistakes.Of(session.Id, summary.ExtractedMistakes, stored, session.CompletedAt ?? session.CreatedAt);

            summaryDto = new AiSessionSummaryDto(
                SessionId: session.Id,
                IsAbandoned: string.Equals(session.Status, "Abandoned", StringComparison.OrdinalIgnoreCase),
                OverallScore: summary.OverallScore,
                FluencyScore: summary.FluencyScore,
                AccuracyScore: summary.AccuracyScore,
                EncouragingFeedback: summary.EncouragingFeedback,
                NewMistakes: mistakes,
                AllUnmasteredMistakes: stored.Where(m => !MistakeMastery.IsMastered(m)).ToList(),
                // Frozen at completion (see CompleteAiPracticeSessionCommand): only a report saved before scores were measured is rebuilt from its turns.
                Pronunciation: summary.ScoresMeasured
                    ? summary.Pronunciation
                    : PronunciationSessionStats.Build(turnDtos.Where(t => t.Role == "user").Select(t => t.Feedback)),
                Objectives: AiCallPlan.ObjectiveDtos(session.ObjectivesJson),
                GoalsScore: summary.GoalsScore,
                ScoresMeasured: summary.ScoresMeasured);
        }

        return new StudentAiPracticeSessionDetailDto(
            Id: session.Id,
            ScenarioId: session.ScenarioId,
            ScenarioTitle: session.ScenarioTitle,
            AiRole: session.AiRole,
            CefrLevel: session.CefrLevel,
            Status: session.Status,
            OverallScore: session.OverallScore,
            CreatedAt: session.CreatedAt,
            CompletedAt: session.CompletedAt,
            Turns: turnDtos,
            Summary: summaryDto);
    }
}
