using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Commands.CompleteAiPracticeSession;

public sealed record CompleteAiPracticeSessionCommand(long SessionId) : IRequest<AiSessionSummaryDto>;

public sealed class CompleteAiPracticeSessionCommandValidator : AbstractValidator<CompleteAiPracticeSessionCommand>
{
    public CompleteAiPracticeSessionCommandValidator()
    {
        RuleFor(x => x.SessionId).GreaterThan(0);
    }
}

public sealed class CompleteAiPracticeSessionCommandHandler
    : IRequestHandler<CompleteAiPracticeSessionCommand, AiSessionSummaryDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IAiPersonalizationService _aiService;
    private readonly ISender _sender;
    private readonly IPronunciationScoringQueue _scoringQueue;

    /// <summary>Longest the report waits for background GOP scoring of the last turns.</summary>
    private static readonly TimeSpan PronunciationWaitTimeout = TimeSpan.FromSeconds(15);

    public CompleteAiPracticeSessionCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IAiPersonalizationService aiService,
        ISender sender,
        IPronunciationScoringQueue scoringQueue)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _aiService = aiService;
        _sender = sender;
        _scoringQueue = scoringQueue;
    }

    public async Task<AiSessionSummaryDto> Handle(
        CompleteAiPracticeSessionCommand request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        // Let background pronunciation scoring of the last turns land first, so the report
        // (and the summary prompt) see the acoustic scores. Best-effort: bounded wait.
        await _scoringQueue.WaitForSessionAsync(request.SessionId, PronunciationWaitTimeout, cancellationToken);

        var session = await _context.AiPracticeSessions
            .Include(s => s.Turns.OrderBy(t => t.CreatedAt))
            .FirstOrDefaultAsync(s => s.Id == request.SessionId && s.StudentId == studentId, cancellationToken)
            ?? throw new NotFoundException("AI practice session not found.");

        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);

        // Acoustic (GOP) stats come straight from the stored turn feedback.
        var allTurns = session.Turns.Select(t => (t.Role, t.Content, Feedback: AiPracticeJson.Read<AiTurnFeedbackDto>(t.FeedbackJson))).ToList();
        var pronunciation = PronunciationSessionStats.Build(
            allTurns.Where(t => t.Role == "user").Select(t => t.Feedback));

        // 1. Already completed (idempotent): return the stored report.
        if (string.Equals(session.Status, "Completed", StringComparison.OrdinalIgnoreCase)
            && AiPracticeJson.Read<GeminiSessionSummaryResult>(session.SummaryFeedbackJson) is { } existingSummary)
        {
            var memoryJson = await _context.StudentAiMemories
                .AsNoTracking()
                .Where(m => m.StudentId == studentId)
                .Select(m => m.LearningMemoryJson)
                .FirstOrDefaultAsync(cancellationToken);
            var stored = AiPracticeJson.Memory(memoryJson).RecordedMistakes;

            return new AiSessionSummaryDto(
                SessionId: session.Id,
                IsAbandoned: false,
                OverallScore: existingSummary.OverallScore,
                FluencyScore: existingSummary.FluencyScore,
                AccuracyScore: existingSummary.AccuracyScore,
                EncouragingFeedback: existingSummary.EncouragingFeedback,
                NewMistakes: stored.Where(m => m.SessionId == session.Id).ToList(),
                AllUnmasteredMistakes: stored.Where(m => !MistakeMastery.IsMastered(m)).ToList(),
                Pronunciation: pronunciation,
                Objectives: AiCallPlan.ObjectiveDtos(session.ObjectivesJson));
        }

        // 2. Handle empty session (0 user turns): Mark Abandoned without calling AI
        var userTurns = session.Turns.Where(t => t.Role == "user").ToList();
        if (userTurns.Count == 0)
        {
            session.Status = "Abandoned";
            session.CompletedAt = now;
            session.UpdatedAt = now;
            await _context.SaveChangesAsync(cancellationToken);

            return new AiSessionSummaryDto(
                SessionId: session.Id,
                IsAbandoned: true,
                OverallScore: 0,
                FluencyScore: 0,
                AccuracyScore: 0,
                EncouragingFeedback: "Session ended without any spoken turns.",
                NewMistakes: [],
                AllUnmasteredMistakes: []);
        }

        // 4. Call Gemini AI outside DB transaction
        var studentContext = await _sender.Send(new GetStudentAiContextQuery(), cancellationToken);
        var promptContext = new AiRoleplayPromptContext(
            CefrLevel: studentContext.EffectiveCefrLevel,
            ScenarioTitle: session.ScenarioTitle,
            AiRole: session.AiRole,
            WeakSkillName: studentContext.WeakestSkill?.Name ?? "Speaking",
            LearningGoals: studentContext.LearningGoals,
            ActiveWeaknesses: studentContext.ActiveWeaknesses,
            RecentTurns: allTurns.TakeLast(8).Select(t => (t.Role, t.Content)).ToList());

        var summaryResult = await _aiService.AnalyzeSessionSummaryAsync(promptContext, allTurns, cancellationToken);

        // Pronunciation mistakes come from measured GOP scores, not from the LLM guessing from a
        // transcript. When acoustic stats exist they replace the LLM's pronunciation mistakes.
        if (pronunciation is not null)
        {
            summaryResult = summaryResult with
            {
                ExtractedMistakes = summaryResult.ExtractedMistakes
                    .Where(m => !string.Equals(m.MistakeType, "Pronunciation", StringComparison.OrdinalIgnoreCase))
                    .Concat(PronunciationSessionStats.ToMistakes(pronunciation))
                    .ToList()
            };
        }

        // 5. Update StudentAiMemory (append new mistakes with deduplication & smart eviction)
        var memory = await _context.StudentAiMemories
            .FirstOrDefaultAsync(m => m.StudentId == studentId, cancellationToken);

        var learningPayload = AiPracticeJson.Memory(memory?.LearningMemoryJson);

        var newlyAddedMistakes = new List<AiRecordedMistakeItem>();

        foreach (var extracted in summaryResult.ExtractedMistakes)
        {
            var ruleTag = StudentAiMemoryHelper.Truncate(extracted.GrammarRuleTag, 60);

            // Deduplication: check if same unmastered rule tag already exists
            var existing = learningPayload.RecordedMistakes.FirstOrDefault(m =>
                string.Equals(m.GrammarRuleTag, ruleTag, StringComparison.OrdinalIgnoreCase)
                && !MistakeMastery.IsMastered(m));

            if (existing is not null)
            {
                // Update with latest example
                existing.SessionId = session.Id;
                existing.OriginalExcerpt = StudentAiMemoryHelper.Truncate(extracted.OriginalExcerpt, 250);
                existing.CorrectedExcerpt = StudentAiMemoryHelper.Truncate(extracted.CorrectedExcerpt, 250);
                existing.Explanation = StudentAiMemoryHelper.Truncate(extracted.Explanation, 300);
                existing.CreatedAt = now;
                newlyAddedMistakes.Add(existing);
            }
            else
            {
                var newMistake = new AiRecordedMistakeItem
                {
                    SessionId = session.Id,
                    MistakeType = extracted.MistakeType,
                    OriginalExcerpt = StudentAiMemoryHelper.Truncate(extracted.OriginalExcerpt, 250),
                    CorrectedExcerpt = StudentAiMemoryHelper.Truncate(extracted.CorrectedExcerpt, 250),
                    Explanation = StudentAiMemoryHelper.Truncate(extracted.Explanation, 300),
                    GrammarRuleTag = ruleTag,
                    MasteryStatus = "New",
                    PracticeCount = 0,
                    CorrectCount = 0,
                    ConsecutiveCorrectCount = 0,
                    CreatedAt = now
                };
                learningPayload.RecordedMistakes.Insert(0, newMistake);
                newlyAddedMistakes.Add(newMistake);
            }
        }

        // Apply smart eviction: maximum 30 mistakes
        StudentAiMemoryHelper.SmartEvictMistakes(learningPayload.RecordedMistakes, 30);

        // Synchronize ActiveWeaknesses (max 12 items)
        var updatedWeaknesses = newlyAddedMistakes
            .Select(m => m.Explanation)
            .Concat(learningPayload.ActiveWeaknesses)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(12)
            .ToList();

        learningPayload.ActiveWeaknesses = updatedWeaknesses;

        if (memory is not null)
        {
            memory.LearningMemoryJson = JsonSerializer.Serialize(learningPayload);
            memory.UpdatedAt = now;
        }

        // 6. Update AiPracticeSession
        session.Status = "Completed";
        session.CompletedAt = now;
        session.OverallScore = summaryResult.OverallScore;
        session.SummaryFeedbackJson = JsonSerializer.Serialize(summaryResult);
        session.UpdatedAt = now;

        await _context.SaveChangesAsync(cancellationToken);

        var allUnmasteredMistakes = learningPayload.RecordedMistakes.Where(m => !MistakeMastery.IsMastered(m)).ToList();

        return new AiSessionSummaryDto(
            SessionId: session.Id,
            IsAbandoned: false,
            OverallScore: summaryResult.OverallScore,
            FluencyScore: summaryResult.FluencyScore,
            AccuracyScore: summaryResult.AccuracyScore,
            EncouragingFeedback: summaryResult.EncouragingFeedback,
            NewMistakes: newlyAddedMistakes,
            AllUnmasteredMistakes: allUnmasteredMistakes,
            Pronunciation: pronunciation,
            Objectives: AiCallPlan.ObjectiveDtos(session.ObjectivesJson));
    }
}
