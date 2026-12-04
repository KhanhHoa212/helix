using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.AiPractice.Commands.SendAiPracticeTurn;

public sealed record SendAiPracticeTurnCommand(
    long SessionId,
    string? Text,
    Stream? AudioStream,
    string? AudioFileName,
    string? AudioContentType,
    long? AudioFileSize,
    bool UsedHint = false,
    // Set by the streaming endpoint: runs as soon as the reply text is ready, before the feedback
    // and the database write, so the client can start speaking it.
    Func<AiTurnPreviewDto, CancellationToken, Task>? OnReplyReady = null) : IRequest<IReadOnlyList<AiConversationTurnDto>>;

public sealed class SendAiPracticeTurnCommandValidator : AbstractValidator<SendAiPracticeTurnCommand>
{
    public SendAiPracticeTurnCommandValidator()
    {
        RuleFor(x => x.SessionId).GreaterThan(0);
        RuleFor(x => x)
            .Must(x => !string.IsNullOrWhiteSpace(x.Text) || (x.AudioStream is not null && x.AudioFileSize > 0))
            .WithMessage("Please provide either a spoken recording or a text message.");
        RuleFor(x => x.Text).MaximumLength(1000);
        RuleFor(x => x.AudioFileSize)
            .LessThanOrEqualTo(10 * 1024 * 1024)
            .When(x => x.AudioFileSize.HasValue)
            .WithMessage("Audio recording exceeds the 10 MB limit.");
    }
}

public sealed class SendAiPracticeTurnCommandHandler
    : IRequestHandler<SendAiPracticeTurnCommand, IReadOnlyList<AiConversationTurnDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IFileStorageService _storage;
    private readonly IAiPersonalizationService _aiService;
    private readonly IPronunciationScoringQueue _scoringQueue;
    private readonly IStudentAiContextCache _studentContext;
    private readonly ILogger<SendAiPracticeTurnCommandHandler> _logger;

    public SendAiPracticeTurnCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IFileStorageService storage,
        IAiPersonalizationService aiService,
        IPronunciationScoringQueue scoringQueue,
        IStudentAiContextCache studentContext,
        ILogger<SendAiPracticeTurnCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _storage = storage;
        _aiService = aiService;
        _scoringQueue = scoringQueue;
        _studentContext = studentContext;
        _logger = logger;
    }

    /// <summary>
    /// One turn per call at a time. A retry sent while the first request is still running (slow
    /// Gemini, flaky network) would otherwise store the turn twice, pay Gemini twice and get past
    /// the turn limit. In memory, like the report lock: the API runs as one instance.
    /// </summary>
    private static readonly ConcurrentDictionary<(long StudentId, long SessionId), byte> InFlight = new();

    public async Task<IReadOnlyList<AiConversationTurnDto>> Handle(
        SendAiPracticeTurnCommand request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var key = (studentId, request.SessionId);
        if (!InFlight.TryAdd(key, 0))
            throw new ConflictException("Lượt nói trước vẫn đang được xử lý, bạn chờ một chút nhé.", "AI_TURN_IN_PROGRESS");
        try
        {
            return await HandleTurnAsync(request, studentId, cancellationToken);
        }
        finally
        {
            InFlight.TryRemove(key, out _);
        }
    }

    private async Task<IReadOnlyList<AiConversationTurnDto>> HandleTurnAsync(
        SendAiPracticeTurnCommand request,
        long studentId,
        CancellationToken cancellationToken)
    {
        var totalWatch = Stopwatch.StartNew();
        var session = await _context.AiPracticeSessions
            .Include(s => s.Turns.OrderBy(t => t.CreatedAt))
            .FirstOrDefaultAsync(s => s.Id == request.SessionId && s.StudentId == studentId, cancellationToken)
            ?? throw new NotFoundException("AI practice session not found.");

        if (!string.Equals(session.Status, "Active", StringComparison.OrdinalIgnoreCase))
            throw new ConflictException("Phiên hội thoại đã kết thúc.");

        // Mission state: goals so far and turns used. A call that reached its natural end
        // accepts no more turns until the learner chooses "Keep talking".
        var objectives = AiCallPlan.ParseObjectives(session.ObjectivesJson);
        var userTurnsBefore = AiCallPlan.CountUserTurns(session.Turns);
        if (AiCallPlan.HasEnded(session, objectives, userTurnsBefore))
            throw new ConflictException("Cuộc trò chuyện đã kết thúc. Hãy xem báo cáo hoặc chọn nói tiếp.", "AI_CALL_ENDED");

        var loadSessionMs = totalWatch.ElapsedMilliseconds;

        var contextWatch = Stopwatch.StartNew();
        // Prefetched when the call started, so normally already loaded (see IStudentAiContextCache).
        var studentContext = await _studentContext.GetAsync(studentId, session.Id, cancellationToken);
        var contextMs = contextWatch.ElapsedMilliseconds;

        byte[]? audioBytes = null;
        string? uploadedStorageKey = null;
        Task<string?>? uploadTask = null;
        long uploadMs = 0;

        if (request.AudioStream is not null)
        {
            using var memoryStream = new MemoryStream();
            await request.AudioStream.CopyToAsync(memoryStream, cancellationToken);
            audioBytes = memoryStream.ToArray();

            var bytesToUpload = audioBytes;
            uploadTask = TimedAsync(
                () => UploadAudioAsync(
                    bytesToUpload,
                    request.AudioFileName ?? "speech.webm",
                    request.AudioContentType ?? "audio/webm",
                    cancellationToken),
                ms => uploadMs = ms);
        }

        // The whole call (a call is at most a few dozen short messages): with only the last few turns
        // the partner forgot what the student had already told it and asked again.
        var isFreeChat = FreeChat.Is(session.ScenarioId);
        var recentHistory = session.Turns
            .TakeLast(isFreeChat ? FreeChat.MaxHistoryMessages : AiCallPlan.MaxHistoryMessages)
            .Select(t => (t.Role, t.Content))
            .ToList();

        var promptContext = new AiRoleplayPromptContext(
            CefrLevel: session.CefrLevel,
            ScenarioTitle: session.ScenarioTitle,
            AiRole: session.AiRole,
            WeakSkillName: studentContext.WeakestSkill?.Name ?? "Speaking",
            LearningGoals: studentContext.LearningGoals,
            ActiveWeaknesses: studentContext.ActiveWeaknesses,
            RecentTurns: recentHistory,
            Objectives: AiCallPlan.ToDtos(objectives),
            TurnsLeftAfterThis: session.MaxUserTurns > 0 ? Math.Max(0, session.MaxUserTurns - userTurnsBefore - 1) : null,
            CloseWhenGoalsDone: !session.IsExtended,
            IsGuided: AiCallPlan.IsGuided(session.CefrLevel),
            CurrentTurn: userTurnsBefore + 1,
            Persona: ScenarioPersonas.Find(session.ScenarioId),
            StuckTurns: AiCallPlan.StuckTurns(session.Turns),
            IsFreeChat: isFreeChat,
            MemoryNotes: studentContext.MemoryNotes);

        // Upload to storage concurrently while Gemini evaluates turn
        long geminiMs = 0;
        var evaluationTask = TimedAsync(
            () => _aiService.EvaluateAndReplyTurnAsync(
                promptContext,
                request.Text?.Trim(),
                audioBytes,
                request.AudioContentType ?? "audio/webm",
                request.OnReplyReady,
                cancellationToken),
            ms => geminiMs = ms);

        if (uploadTask is not null)
        {
            await Task.WhenAll(uploadTask, evaluationTask);
            uploadedStorageKey = await uploadTask;
        }

        var evaluation = await evaluationTask;
        // A hint on screen means the sentence may have been read out: it is kept, but not judged for grammar.
        if (request.UsedHint && evaluation.Feedback is { } hinted) evaluation = evaluation with { Feedback = hinted with { UsedHint = true } };

        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);

        var isLanguageBridge = AiCallPlan.IsLanguageBridge(evaluation.Feedback);

        var isNoSpeech = !isLanguageBridge &&
                         (string.IsNullOrWhiteSpace(evaluation.StudentTranscript) ||
                          evaluation.StudentTranscript.Contains("[Silence", StringComparison.OrdinalIgnoreCase) ||
                          evaluation.StudentTranscript.Contains("[No speech", StringComparison.OrdinalIgnoreCase));

        var transcriptToStore = isNoSpeech ? AiCallPlan.NoSpeechTranscript : evaluation.StudentTranscript;

        var userTurn = new AiPracticeTurn
        {
            SessionId = session.Id,
            Role = "user",
            Content = transcriptToStore,
            AudioStorageKey = uploadedStorageKey,
            FeedbackJson = JsonSerializer.Serialize(evaluation.Feedback),
            CreatedAt = now
        };

        var assistantTurn = new AiPracticeTurn
        {
            SessionId = session.Id,
            Role = "assistant",
            Content = evaluation.AiReplyText,
            SuggestedRepliesJson = JsonSerializer.Serialize(evaluation.SuggestedReplies),
            CreatedAt = now.AddMilliseconds(100)
        };

        _context.AiPracticeTurns.AddRange(userTurn, assistantTurn);
        session.UpdatedAt = now;

        var userTurnsAfter = isNoSpeech ? userTurnsBefore : userTurnsBefore + 1;
        // Goals are reached in English only: a Vietnamese (or mixed) turn is answered with the English
        // phrase to say, but it still uses a turn, so a call cannot be finished in Vietnamese.
        if (!isNoSpeech && !isLanguageBridge &&
            AiCallPlan.MarkCompleted(objectives, evaluation.CompletedObjectives, userTurnsAfter) > 0)
            session.ObjectivesJson = AiCallPlan.SerializeObjectives(objectives);
        var callState = AiCallPlan.BuildState(session, objectives, userTurnsAfter);

        // Track newly detected weakness in student memory. (The mentor's feedback is no longer copied here: the
        // context reads it from the current grade each time.)
        StudentAiMemory? trackedMemory = null;
        void TrackWeakness(StudentAiMemory row)
        {
            var learningPayload = AiPracticeJson.Memory(row.LearningMemoryJson);
            learningPayload.ActiveWeaknesses = learningPayload.ActiveWeaknesses
                .Prepend(evaluation.DetectedWeaknessToTrack!.Trim())
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Take(MistakeMastery.MaxActiveWeaknesses)
                .ToList();
            row.LearningMemoryJson = JsonSerializer.Serialize(learningPayload);
            row.UpdatedAt = now;
        }

        if (!isNoSpeech && !string.IsNullOrWhiteSpace(evaluation.DetectedWeaknessToTrack))
        {
            trackedMemory = await StudentAiMemoryStore.GetOrCreateAsync(_context, studentId, now, cancellationToken);
            TrackWeakness(trackedMemory);
        }

        var saveWatch = Stopwatch.StartNew();
        if (trackedMemory is not null)
            await StudentAiMemoryStore.SaveAsync(_context, trackedMemory, TrackWeakness, cancellationToken);
        else
            await _context.SaveChangesAsync(cancellationToken);
        var saveMs = saveWatch.ElapsedMilliseconds;

        // 6. Chấm phát âm GOP chạy nền; kết quả được ghi vào FeedbackJson của lượt này.
        var queuedForScoring = audioBytes is not null && !isNoSpeech && PronunciationFeedbackMerger.ShouldAssess(evaluation);
        if (queuedForScoring)
        {
            _scoringQueue.Enqueue(new PronunciationScoringJob(
                session.Id,
                userTurn.Id,
                audioBytes!,
                request.AudioFileName ?? "speech.webm",
                request.AudioContentType ?? "audio/webm",
                evaluation.StudentTranscript));
        }

        var presignedAudioUrl = await GetPlaybackUrlAsync(uploadedStorageKey, cancellationToken);

        _logger.LogInformation(
            "AI turn timings (session {SessionId}, turn {UserTurn}/{MaxTurns}): total={TotalMs}ms loadSession={LoadMs}ms context={ContextMs}ms gemini={GeminiMs}ms upload={UploadMs}ms save={SaveMs}ms audio={AudioKb}KB gopQueued={GopQueued}",
            session.Id,
            userTurnsAfter,
            session.MaxUserTurns,
            totalWatch.ElapsedMilliseconds,
            loadSessionMs,
            contextMs,
            geminiMs,
            uploadMs,
            saveMs,
            (audioBytes?.Length ?? 0) / 1024,
            queuedForScoring);

        return
        [
            new AiConversationTurnDto(
                userTurn.Id.ToString(),
                "user",
                userTurn.Content,
                userTurn.CreatedAt,
                presignedAudioUrl,
                evaluation.Feedback,
                null),
            new AiConversationTurnDto(
                assistantTurn.Id.ToString(),
                "assistant",
                assistantTurn.Content,
                assistantTurn.CreatedAt,
                null,
                null,
                evaluation.SuggestedReplies,
                CallState: callState,
                ContentVi: string.IsNullOrWhiteSpace(evaluation.AiReplyVi) ? null : evaluation.AiReplyVi,
                SuggestedRepliesVi: evaluation.SuggestedRepliesVi is { Count: > 0 } vi ? vi : null)
        ];
    }

    private static async Task<T> TimedAsync<T>(Func<Task<T>> action, Action<long> onElapsed)
    {
        var watch = Stopwatch.StartNew();
        try
        {
            return await action();
        }
        finally
        {
            onElapsed(watch.ElapsedMilliseconds);
        }
    }

    /// <summary>
    /// The turn is already saved when this runs: failing here would make the client drop the turn and
    /// send it again, storing it twice. The playback link is optional (the client plays its own copy).
    /// </summary>
    private async Task<string?> GetPlaybackUrlAsync(string? storageKey, CancellationToken cancellationToken)
    {
        if (storageKey is null)
            return null;
        try
        {
            return await _storage.GetPresignedUrlAsync(storageKey, TimeSpan.FromMinutes(15), cancellationToken);
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "Playback link for turn recording {StorageKey} could not be created.", storageKey);
            return null;
        }
    }

    /// <summary>
    /// The recording is only kept for playback in the transcript. Storage failing must not fail the
    /// turn: by then the reply may already be streamed and spoken to the learner.
    /// </summary>
    private async Task<string?> UploadAudioAsync(
        byte[] audioBytes,
        string fileName,
        string contentType,
        CancellationToken cancellationToken)
    {
        try
        {
            using var uploadStream = new MemoryStream(audioBytes);
            return await _storage.UploadFileAsync(
                uploadStream,
                fileName,
                contentType,
                cancellationToken);
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "Turn recording could not be stored; the turn is saved without playback.");
            return null;
        }
    }
}
