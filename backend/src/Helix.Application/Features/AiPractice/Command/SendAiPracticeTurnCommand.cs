using System.Diagnostics;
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
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.AiPractice.Commands.SendAiPracticeTurn;

public sealed record SendAiPracticeTurnCommand(
    long SessionId,
    string? Text,
    Stream? AudioStream,
    string? AudioFileName,
    string? AudioContentType,
    long? AudioFileSize) : IRequest<IReadOnlyList<AiConversationTurnDto>>;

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
    private readonly IMemoryCache _cache;
    private readonly ISender _sender;
    private readonly ILogger<SendAiPracticeTurnCommandHandler> _logger;

    /// <summary>The student's context barely changes during one call; reload it at most this often.</summary>
    private static readonly TimeSpan ContextCacheDuration = TimeSpan.FromMinutes(20);

    public SendAiPracticeTurnCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IFileStorageService storage,
        IAiPersonalizationService aiService,
        IPronunciationScoringQueue scoringQueue,
        IMemoryCache cache,
        ISender sender,
        ILogger<SendAiPracticeTurnCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _storage = storage;
        _aiService = aiService;
        _scoringQueue = scoringQueue;
        _cache = cache;
        _sender = sender;
        _logger = logger;
    }

    public async Task<IReadOnlyList<AiConversationTurnDto>> Handle(
        SendAiPracticeTurnCommand request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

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

        // 1. Lấy ngữ cảnh cá nhân hóa của học sinh (cache theo phiên: không đổi trong một cuộc gọi)
        var contextWatch = Stopwatch.StartNew();
        var studentContext = await GetStudentContextAsync(studentId, session.Id, cancellationToken);
        var contextMs = contextWatch.ElapsedMilliseconds;

        // 2. Đọc bytes âm thanh (để truyền trực tiếp cho Gemini 2.5 Flash) và upload lên Cloudflare R2
        byte[]? audioBytes = null;
        string? uploadedStorageKey = null;
        Task<string>? uploadTask = null;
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

        // 3. Chuẩn bị lịch sử 8 lượt hội thoại gần nhất để giữ mạch đối thoại
        var recentHistory = session.Turns
            .TakeLast(8)
            .Select(t => (t.Role, t.Content))
            .ToList();

        var promptContext = new AiRoleplayPromptContext(
            CefrLevel: studentContext.EffectiveCefrLevel,
            ScenarioTitle: session.ScenarioTitle,
            AiRole: session.AiRole,
            WeakSkillName: studentContext.WeakestSkill?.Name ?? "Speaking",
            LearningGoals: studentContext.LearningGoals,
            ActiveWeaknesses: studentContext.ActiveWeaknesses,
            RecentTurns: recentHistory,
            Objectives: AiCallPlan.ToDtos(objectives),
            TurnsLeftAfterThis: session.MaxUserTurns > 0 ? Math.Max(0, session.MaxUserTurns - userTurnsBefore - 1) : null,
            CloseWhenGoalsDone: !session.IsExtended,
            IsGuided: AiCallPlan.IsGuided(studentContext.EffectiveCefrLevel, session.CefrLevel),
            CurrentTurn: userTurnsBefore + 1);

        // 4. Upload R2 song song với Gemini (transcript + nhận xét + câu trả lời).
        //    Chấm GOP không nằm trên đường chờ: được xếp hàng sau khi lưu lượt nói (bước 6).
        long geminiMs = 0;
        var evaluationTask = TimedAsync(
            () => _aiService.EvaluateAndReplyTurnAsync(
                promptContext,
                request.Text?.Trim(),
                audioBytes,
                request.AudioContentType ?? "audio/webm",
                cancellationToken),
            ms => geminiMs = ms);

        if (uploadTask is not null)
        {
            await Task.WhenAll(uploadTask, evaluationTask);
            uploadedStorageKey = await uploadTask;
        }

        var evaluation = await evaluationTask;

        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);

        var isLanguageBridge = string.Equals(evaluation.Feedback?.DetectedLanguage, "vi", StringComparison.OrdinalIgnoreCase) ||
                               string.Equals(evaluation.Feedback?.DetectedLanguage, "mixed", StringComparison.OrdinalIgnoreCase);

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
        if (!isNoSpeech && AiCallPlan.MarkCompleted(objectives, evaluation.CompletedObjectives, userTurnsAfter) > 0)
            session.ObjectivesJson = AiCallPlan.SerializeObjectives(objectives);
        var callState = AiCallPlan.BuildState(session, objectives, userTurnsAfter);

        // 5. Cập nhật cuốn chiếu vào StudentAiMemory nếu phát hiện lỗi sai mới cần theo dõi
        // Giữ an toàn toàn bộ mảng RecordedMistakes đã tích lũy, không bao giờ ghi đè làm mất lịch sử
        if (!isNoSpeech && !string.IsNullOrWhiteSpace(evaluation.DetectedWeaknessToTrack))
        {
            var memory = await _context.StudentAiMemories
                .FirstOrDefaultAsync(m => m.StudentId == studentId, cancellationToken);

            if (memory is not null)
            {
                var learningPayload = AiPracticeJson.Memory(memory.LearningMemoryJson);

                learningPayload.ActiveWeaknesses = learningPayload.ActiveWeaknesses
                    .Prepend(evaluation.DetectedWeaknessToTrack.Trim())
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .Take(MistakeMastery.MaxActiveWeaknesses)
                    .ToList();

                if (!string.IsNullOrWhiteSpace(studentContext.LastMentorFeedback))
                {
                    learningPayload.LastMentorFeedback = studentContext.LastMentorFeedback;
                }

                memory.LearningMemoryJson = JsonSerializer.Serialize(learningPayload);
                memory.UpdatedAt = now;
            }
        }

        var saveWatch = Stopwatch.StartNew();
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

        string? presignedAudioUrl = uploadedStorageKey is not null
            ? await _storage.GetPresignedUrlAsync(uploadedStorageKey, TimeSpan.FromMinutes(15), cancellationToken)
            : null;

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

    private async Task<StudentAiContextSummaryDto> GetStudentContextAsync(
        long studentId,
        long sessionId,
        CancellationToken cancellationToken)
    {
        var cacheKey = $"ai-practice:context:{studentId}:{sessionId}";
        if (_cache.TryGetValue(cacheKey, out StudentAiContextSummaryDto? cached) && cached is not null)
            return cached;

        var fresh = await _sender.Send(new GetStudentAiContextQuery(), cancellationToken);
        _cache.Set(cacheKey, fresh, ContextCacheDuration);
        return fresh;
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

    private async Task<string> UploadAudioAsync(
        byte[] audioBytes,
        string fileName,
        string contentType,
        CancellationToken cancellationToken)
    {
        using var uploadStream = new MemoryStream(audioBytes);
        return await _storage.UploadFileAsync(
            uploadStream,
            fileName,
            contentType,
            cancellationToken);
    }
}
