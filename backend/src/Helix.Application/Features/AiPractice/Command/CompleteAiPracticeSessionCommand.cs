using System.Collections.Concurrent;
using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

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
    private readonly ILogger<CompleteAiPracticeSessionCommandHandler>? _logger;

    /// <summary>Longest the report waits for background GOP scoring of the last turns.</summary>
    private static readonly TimeSpan PronunciationWaitTimeout = TimeSpan.FromSeconds(15);

    private static readonly ConcurrentDictionary<(long StudentId, long SessionId), byte> InProgress = new();

    public CompleteAiPracticeSessionCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IAiPersonalizationService aiService,
        ISender sender,
        IPronunciationScoringQueue scoringQueue,
        ILogger<CompleteAiPracticeSessionCommandHandler>? logger = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _aiService = aiService;
        _sender = sender;
        _scoringQueue = scoringQueue;
        _logger = logger;
    }

    public async Task<AiSessionSummaryDto> Handle(
        CompleteAiPracticeSessionCommand request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        // A second "End call" while the report is being made would call Gemini again and record
        // the mistakes twice. One report per call at a time (single API instance, like the GOP queue).
        var key = (studentId, request.SessionId);
        if (!InProgress.TryAdd(key, 0))
            throw new ConflictException("Báo cáo đang được tạo, bạn chờ một chút nhé.", "AI_REPORT_IN_PROGRESS");
        try
        {
            return await CompleteAsync(request, studentId, cancellationToken);
        }
        finally
        {
            InProgress.TryRemove(key, out _);
        }
    }

    private async Task<AiSessionSummaryDto> CompleteAsync(
        CompleteAiPracticeSessionCommand request,
        long studentId,
        CancellationToken cancellationToken)
    {
        // Let background pronunciation scoring of the last turns land first, so the report
        // (and the summary prompt) see the acoustic scores. Best-effort: bounded wait.
        await _scoringQueue.WaitForSessionAsync(request.SessionId, PronunciationWaitTimeout, cancellationToken);

        var session = await _context.AiPracticeSessions
            .Include(s => s.Turns.OrderBy(t => t.CreatedAt))
            .FirstOrDefaultAsync(s => s.Id == request.SessionId && s.StudentId == studentId, cancellationToken)
            ?? throw new NotFoundException("AI practice session not found.");

        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);

        // Acoustic (GOP) stats come straight from the stored turn feedback.
        var allTurns = session.Turns.Select(t => (t.Id, t.Role, t.Content, Feedback: AiPracticeJson.Read<AiTurnFeedbackDto>(t.FeedbackJson))).ToList();
        var userTurns = allTurns.Where(t => t.Role == "user").ToList();
        var pronunciation = PronunciationSessionStats.Build(userTurns.Select(t => t.Feedback));

        // Idempotent: return stored report if already completed.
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
                NewMistakes: SessionMistakes.Of(session.Id, existingSummary.ExtractedMistakes, stored, session.CompletedAt ?? now),
                AllUnmasteredMistakes: stored.Where(m => !MistakeMastery.IsMastered(m)).ToList(),
                // Frozen at completion: GOP results that land later must not change a finished report. A report saved before
                // scores were measured stored no stats, so it shows those of its turns.
                Pronunciation: existingSummary.ScoresMeasured ? existingSummary.Pronunciation : pronunciation,
                Objectives: AiCallPlan.ObjectiveDtos(session.ObjectivesJson),
                GoalsScore: existingSummary.GoalsScore,
                ScoresMeasured: existingSummary.ScoresMeasured,
                LevelProgress: existingSummary.LevelProgress);
        }

        // A call without one heard turn ("[No speech detected]" only) is Abandoned without calling AI:
        // a report would grade nothing.
        if (AiCallPlan.CountUserTurns(session.Turns) == 0)
        {
            session.Status = "Abandoned";
            session.CompletedAt = now;
            session.UpdatedAt = now;
            await _context.SaveChangesAsync(cancellationToken);

            return new AiSessionSummaryDto(
                SessionId: session.Id,
                IsAbandoned: true,
                OverallScore: 0,
                FluencyScore: null,
                AccuracyScore: null,
                EncouragingFeedback: "Cuộc gọi kết thúc mà chưa có lượt nói nào được nghe rõ.",
                NewMistakes: [],
                AllUnmasteredMistakes: []);
        }

        // Pronunciation, fluency and goals are measured from audio and objectives;
        // Gemini scores grammar (accuracyScore 0-100) and writes the feedback and mistakes.
        // A free chat is practice without pressure: it gets feedback and its mistakes are kept, but no score and no level change.
        var isFreeChat = FreeChat.Is(session.ScenarioId);
        var objectives = AiCallPlan.ParseObjectives(session.ObjectivesJson);
        var userTurnPairs = userTurns.Select(t => (t.Content, t.Feedback)).ToList();
        var preSummaryScores = isFreeChat
            ? null
            : SessionScoreCalculator.Compute(pronunciation, userTurnPairs, objectives);

        var studentContext = await _sender.Send(new GetStudentAiContextQuery(), cancellationToken);
        var promptContext = new AiRoleplayPromptContext(
            CefrLevel: session.CefrLevel,
            ScenarioTitle: session.ScenarioTitle,
            AiRole: session.AiRole,
            WeakSkillName: studentContext.WeakestSkill?.Name ?? "Speaking",
            LearningGoals: studentContext.LearningGoals,
            ActiveWeaknesses: studentContext.ActiveWeaknesses,
            RecentTurns: allTurns.TakeLast(8).Select(t => (t.Role, t.Content)).ToList(),
            MeasuredScores: preSummaryScores,
            IsFreeChat: isFreeChat);

        var summaryResult = await _aiService.AnalyzeSessionSummaryAsync(
            promptContext, allTurns.Select(t => (t.Role, t.Content, t.Feedback)).ToList(), cancellationToken);

        var scores = isFreeChat
            ? null
            : SessionScoreCalculator.Compute(pronunciation, userTurnPairs, objectives, summaryResult.AccuracyScore);

        // Pronunciation mistakes come only from measured GOP scores: a transcript says nothing about
        // how a word sounded, so any the LLM still returns are dropped, scored or not.
        summaryResult = summaryResult with
        {
            OverallScore = scores?.Overall ?? 0,
            FluencyScore = scores?.Fluency,
            AccuracyScore = scores?.Grammar,
            GoalsScore = scores?.Goals,
            Pronunciation = pronunciation,
            // "Measured" also freezes the report at completion (see the idempotent path above and the detail query): a free chat has
            // no numbers to show, but its pronunciation stats must not change after it ended either.
            ScoresMeasured = true,
            ExtractedMistakes = summaryResult.ExtractedMistakes
                .Where(m => !string.Equals(m.MistakeType, "Pronunciation", StringComparison.OrdinalIgnoreCase))
                .Concat(pronunciation is not null ? PronunciationSessionStats.ToMistakes(pronunciation) : [])
                .ToList()
        };

        // The memory row is created here when the student has none yet (reading the context no longer creates it).
        var memory = await StudentAiMemoryStore.GetOrCreateAsync(_context, studentId, now, cancellationToken);

        LearningMemoryPayload learningPayload = null!;
        void RecordSessionMistakes(StudentAiMemory row)
        {
            learningPayload = AiPracticeJson.Memory(row.LearningMemoryJson);
            RecordMistakes(learningPayload, summaryResult.ExtractedMistakes, session.Id, now);
            learningPayload.MemoryNotes = MemoryNotes.Merge(learningPayload.MemoryNotes, summaryResult.MemoryNotes);
            row.LearningMemoryJson = JsonSerializer.Serialize(learningPayload);
            row.UpdatedAt = now;
        }
        RecordSessionMistakes(memory);

        // The speaking level is judged and saved under the student's lock, so two calls ending together cannot both move it up.
        SpeakingLevelProgressDto? levelProgress;
        var gate = await SpeakingProgression.EnterAsync(studentId, cancellationToken);
        try
        {
            levelProgress = scores is null
                ? null
                : await SpeakingProgression.AssessAsync(_context, session, scores, pronunciation, userTurns.Select(t => t.Feedback).ToList(), now, cancellationToken);
            summaryResult = summaryResult with { LevelProgress = levelProgress };

            session.Status = "Completed";
            session.CompletedAt = now;
            // No score for a free chat: it stays null, which also keeps it out of the pond's practice coins.
            session.OverallScore = isFreeChat ? null : summaryResult.OverallScore;
            session.SummaryFeedbackJson = JsonSerializer.Serialize(summaryResult);
            session.UpdatedAt = now;

            await StudentAiMemoryStore.SaveAsync(_context, memory, RecordSessionMistakes, cancellationToken);
        }
        finally
        {
            gate.Release();
        }

        // Use the same snapshot as the report. Jobs can finish while the summary is being generated.
        _logger?.LogInformation(
            "Pronunciation report session={SessionId} userTurns={UserTurns} assessed={AssessedTurns} scored={ScoredTurns} missing={MissingTurnIds}",
            session.Id, userTurns.Count, userTurns.Count(t => t.Feedback?.PronunciationScores is not null),
            pronunciation?.ScoredTurns ?? 0,
            string.Join(",", userTurns.Where(t => t.Feedback?.PronunciationScores is null).Select(t => t.Id)));

        // The skill state shown on the profile is rebuilt from the ledger (best effort: a failure leaves the ledger, the truth, intact).
        if (levelProgress is not null)
            await LearningStateWriter.RefreshAsync(_context, studentId, now, cancellationToken);

        var allUnmasteredMistakes = learningPayload.RecordedMistakes.Where(m => !MistakeMastery.IsMastered(m)).ToList();

        return new AiSessionSummaryDto(
            SessionId: session.Id,
            IsAbandoned: false,
            OverallScore: summaryResult.OverallScore,
            FluencyScore: summaryResult.FluencyScore,
            AccuracyScore: summaryResult.AccuracyScore,
            EncouragingFeedback: summaryResult.EncouragingFeedback,
            // Every mistake of this call, one per sentence (the memory keeps one per topic): see SessionMistakes.
            NewMistakes: SessionMistakes.Of(session.Id, summaryResult.ExtractedMistakes, learningPayload.RecordedMistakes, now),
            AllUnmasteredMistakes: allUnmasteredMistakes,
            Pronunciation: pronunciation,
            Objectives: AiCallPlan.ObjectiveDtos(session.ObjectivesJson),
            GoalsScore: scores?.Goals,
            ScoresMeasured: true,
            LevelProgress: levelProgress);
    }

    /// <summary>How long a mastered mistake nobody made or practised again stays in memory (plan 3.5). Its history stays in the ledger.</summary>
    internal const int MasteredKeptDays = 90;

    /// <summary>Most example sentences kept with a mistake.</summary>
    internal const int MaxExamples = 3;

    /// <summary>Most times kept in <see cref="AiRecordedMistakeItem.SeenAt"/>: enough to read "twice in the last 30 days" and a little more.</summary>
    internal const int MaxSeenTimes = 5;

    /// <summary>
    /// Adds a report's mistakes to the student's memory, one mistake per topic (<see cref="MistakeTopic"/>, plan 3.5): a topic made again
    /// counts one more time and gets the new sentence as its example; a mastered topic made again is reopened (counting from one again)
    /// instead of added twice. A topic appears once per report, showing its first example. Mastered mistakes left alone for
    /// <see cref="MasteredKeptDays"/> days are cleaned out. Returns the report's mistakes as stored (with their memory ids).
    /// </summary>
    internal static List<AiRecordedMistakeItem> RecordMistakes(
        LearningMemoryPayload payload,
        IEnumerable<GeminiExtractedMistake> extractedMistakes,
        long sessionId,
        DateTimeOffset now)
    {
        var recorded = new List<AiRecordedMistakeItem>();
        payload.RecordedMistakes.RemoveAll(m => m is null);

        foreach (var extracted in extractedMistakes)
        {
            var topic = MistakeTopic.Of(extracted.MistakeType, extracted.TopicCode, extracted.GrammarRuleTag);
            var example = new AiMistakeExample(
                StudentAiMemoryHelper.Truncate(extracted.OriginalExcerpt, 250),
                StudentAiMemoryHelper.Truncate(extracted.CorrectedExcerpt, 250));

            // The topic again in the same report: made once more, with one more example; the first example stays the one shown.
            var listed = recorded.FirstOrDefault(m => m.TopicCode == topic);
            if (listed is not null)
            {
                if (listed.Examples.Any(e => SameExample(e, example))) continue;
                listed.OccurrenceCount++;
                MadeAt(listed, now);
                listed.Examples.Insert(Math.Min(1, listed.Examples.Count), example);
                KeepNewestExamples(listed);
                continue;
            }

            // The open mistake of the topic, else the mastered one, which the student just made again.
            var ofTopic = payload.RecordedMistakes.Where(m => MistakeTopic.Of(m) == topic).OrderByDescending(MistakeMastery.LastSeen).ToList();
            var mistake = ofTopic.FirstOrDefault(m => !MistakeMastery.IsMastered(m)) ?? ofTopic.FirstOrDefault();
            if (mistake is null)
            {
                mistake = new AiRecordedMistakeItem { OccurrenceCount = 0, FirstSeenAt = now };
                payload.RecordedMistakes.Insert(0, mistake);
            }
            else
            {
                if (MistakeMastery.IsMastered(mistake))
                {
                    // Back to review: its run of right answers starts again, and so does its count. Mastering it closed the earlier
                    // times, so one slip does not bring them back as if they were recent (agreed 2026-12-12).
                    mistake.MasteryStatus = "Reviewing";
                    mistake.ConsecutiveCorrectCount = 0;
                    mistake.OccurrenceCount = 0;
                    mistake.SeenAt = [];
                }
                else if ((mistake.SeenAt ??= []).Count == 0)
                {
                    // Recorded before its times were kept (or by a version that drops them): the last time it was made is known.
                    mistake.SeenAt.Add(MistakeMastery.LastSeen(mistake));
                }

                // A mistake recorded before topics: first made when it was recorded, and its sentence is its first example.
                mistake.FirstSeenAt ??= mistake.CreatedAt;
                if (mistake.Examples.Count == 0 && !string.IsNullOrWhiteSpace(mistake.OriginalExcerpt))
                    mistake.Examples.Add(new AiMistakeExample(mistake.OriginalExcerpt, mistake.CorrectedExcerpt));
            }

            mistake.TopicCode = topic;
            // The topic decides the type, so a mistake and its topic never name different skills.
            mistake.MistakeType = LearningTopics.Find(topic)?.Skill ?? CompanionSkills.Grammar;
            mistake.OccurrenceCount++;
            MadeAt(mistake, now);
            mistake.LastSeenAt = now;
            mistake.SessionId = sessionId;
            mistake.GrammarRuleTag = StudentAiMemoryHelper.Truncate(extracted.GrammarRuleTag, 60);
            mistake.OriginalExcerpt = example.Original;
            mistake.CorrectedExcerpt = example.Corrected;
            mistake.Explanation = StudentAiMemoryHelper.Truncate(extracted.Explanation, 300);
            mistake.CreatedAt = now;
            mistake.Examples = [example, .. mistake.Examples.Where(e => !SameExample(e, example))];
            KeepNewestExamples(mistake);
            recorded.Add(mistake);
        }

        payload.RecordedMistakes.RemoveAll(m => MistakeMastery.IsMastered(m) && LastTouched(m) < now.AddDays(-MasteredKeptDays));
        StudentAiMemoryHelper.SmartEvictMistakes(payload.RecordedMistakes, 30);
        return recorded;
    }

    private static bool SameExample(AiMistakeExample a, AiMistakeExample b) =>
        string.Equals(a.Original, b.Original, StringComparison.OrdinalIgnoreCase) &&
        string.Equals(a.Corrected, b.Corrected, StringComparison.OrdinalIgnoreCase);

    private static void MadeAt(AiRecordedMistakeItem mistake, DateTimeOffset at)
    {
        mistake.SeenAt = [at, .. (mistake.SeenAt ?? []).OrderByDescending(time => time).Take(MaxSeenTimes - 1)];
    }

    private static void KeepNewestExamples(AiRecordedMistakeItem mistake)
    {
        if (mistake.Examples.Count > MaxExamples)
            mistake.Examples.RemoveRange(MaxExamples, mistake.Examples.Count - MaxExamples);
    }

    /// <summary>The last time the mistake was made or practised.</summary>
    private static DateTimeOffset LastTouched(AiRecordedMistakeItem mistake) =>
        mistake.LastPracticedAt is { } practised && practised > MistakeMastery.LastSeen(mistake) ? practised : MistakeMastery.LastSeen(mistake);
}
