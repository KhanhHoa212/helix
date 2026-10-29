using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Commands.SendAiPracticeTurn;

public sealed record SendAiPracticeTurnCommand(
    long SessionId,
    string? Text,
    Stream? AudioStream,
    string? AudioFileName,
    string? AudioContentType,
    long? AudioFileSize,
    long? RetryOfTurnId = null) : IRequest<IReadOnlyList<AiConversationTurnDto>>;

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
    private readonly ISender _sender;

    public SendAiPracticeTurnCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IFileStorageService storage,
        IAiPersonalizationService aiService,
        ISender sender)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _storage = storage;
        _aiService = aiService;
        _sender = sender;
    }

    public async Task<IReadOnlyList<AiConversationTurnDto>> Handle(
        SendAiPracticeTurnCommand request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var session = await _context.AiPracticeSessions
            .Include(s => s.Turns.OrderBy(t => t.CreatedAt))
            .FirstOrDefaultAsync(s => s.Id == request.SessionId && s.StudentId == studentId, cancellationToken)
            ?? throw new NotFoundException("AI practice session not found.");

        if (!string.Equals(session.Status, "Active", StringComparison.OrdinalIgnoreCase))
            throw new ConflictException("Phiên hội thoại đã kết thúc.");

        // 1. Lấy ngữ cảnh cá nhân hóa hiện tại của học sinh
        var studentContext = await _sender.Send(new GetStudentAiContextQuery(), cancellationToken);

        // 2. Đọc bytes âm thanh (để truyền trực tiếp cho Gemini 2.5 Flash) và upload lên Cloudflare R2
        byte[]? audioBytes = null;
        string? uploadedStorageKey = null;
        Task<string>? uploadTask = null;

        if (request.AudioStream is not null)
        {
            using var memoryStream = new MemoryStream();
            await request.AudioStream.CopyToAsync(memoryStream, cancellationToken);
            audioBytes = memoryStream.ToArray();

            uploadTask = UploadAudioAsync(
                audioBytes,
                request.AudioFileName ?? "speech.webm",
                request.AudioContentType ?? "audio/webm",
                cancellationToken);
        }

        // 3. Chuẩn bị lịch sử 8 lượt hội thoại gần nhất để giữ mạch đối thoại
        var recentHistory = session.Turns
            .TakeLast(8)
            .Select(t => (t.Role, t.Content))
            .ToList();

        // Kiểm tra xem lượt này có phải là thử lại (retry) lượt phát âm trước đó không
        string? targetSentenceForRetry = null;
        string? previousMistakeNote = null;
        if (request.RetryOfTurnId.HasValue)
        {
            var previousTurn = session.Turns.FirstOrDefault(t => t.Id == request.RetryOfTurnId.Value);
            if (previousTurn is not null)
            {
                targetSentenceForRetry = previousTurn.Content;
                if (!string.IsNullOrWhiteSpace(previousTurn.FeedbackJson))
                {
                    try
                    {
                        var prevFeedback = JsonSerializer.Deserialize<AiTurnFeedbackDto>(
                            previousTurn.FeedbackJson,
                            new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                        previousMistakeNote = prevFeedback?.PronunciationNote ?? prevFeedback?.GrammarNote;
                    }
                    catch { }
                }
            }
        }

        var promptContext = new AiRoleplayPromptContext(
            CefrLevel: studentContext.EffectiveCefrLevel,
            ScenarioTitle: session.ScenarioTitle,
            AiRole: session.AiRole,
            WeakSkillName: studentContext.WeakestSkill?.Name ?? "Speaking",
            LearningGoals: studentContext.LearningGoals,
            ActiveWeaknesses: studentContext.ActiveWeaknesses,
            RecentTurns: recentHistory,
            IsRetry: request.RetryOfTurnId.HasValue,
            TargetSentenceForRetry: targetSentenceForRetry,
            PreviousMistakeNote: previousMistakeNote);

        // 4. Upload R2 và gọi Gemini song song: Gemini xử lý âm thanh native và phân tích âm vị từng từ
        var evaluationTask = _aiService.EvaluateAndReplyTurnAsync(
            promptContext,
            request.Text?.Trim(),
            audioBytes,
            request.AudioContentType ?? "audio/webm",
            cancellationToken);

        if (uploadTask is not null)
        {
            await Task.WhenAll(uploadTask, evaluationTask);
            uploadedStorageKey = await uploadTask;
        }

        var evaluation = await evaluationTask;

        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);

        var isLanguageBridge = string.Equals(evaluation.Feedback.DetectedLanguage, "vi", StringComparison.OrdinalIgnoreCase) ||
                               string.Equals(evaluation.Feedback.DetectedLanguage, "mixed", StringComparison.OrdinalIgnoreCase);

        var isNoSpeech = !isLanguageBridge &&
                         (evaluation.Feedback.Score == 0 ||
                          string.IsNullOrWhiteSpace(evaluation.StudentTranscript) ||
                          evaluation.StudentTranscript.Contains("[Silence", StringComparison.OrdinalIgnoreCase) ||
                          evaluation.StudentTranscript.Contains("[No speech", StringComparison.OrdinalIgnoreCase));

        var transcriptToStore = isNoSpeech ? "[No speech detected]" : evaluation.StudentTranscript;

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

        // 5. Cập nhật cuốn chiếu vào StudentAiMemory nếu phát hiện lỗi sai mới cần theo dõi
        // Giữ an toàn toàn bộ mảng RecordedMistakes đã tích lũy, không bao giờ ghi đè làm mất lịch sử
        if (!isNoSpeech && !string.IsNullOrWhiteSpace(evaluation.DetectedWeaknessToTrack))
        {
            var memory = await _context.StudentAiMemories
                .FirstOrDefaultAsync(m => m.StudentId == studentId, cancellationToken);

            if (memory is not null)
            {
                var learningPayload = !string.IsNullOrWhiteSpace(memory.LearningMemoryJson)
                    ? JsonSerializer.Deserialize<LearningMemoryPayload>(memory.LearningMemoryJson, new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
                    : new LearningMemoryPayload();

                learningPayload ??= new LearningMemoryPayload();

                learningPayload.ActiveWeaknesses = learningPayload.ActiveWeaknesses
                    .Prepend(evaluation.DetectedWeaknessToTrack.Trim())
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .Take(8)
                    .ToList();

                if (!string.IsNullOrWhiteSpace(studentContext.LastMentorFeedback))
                {
                    learningPayload.LastMentorFeedback = studentContext.LastMentorFeedback;
                }

                memory.LearningMemoryJson = JsonSerializer.Serialize(learningPayload);
                memory.UpdatedAt = now;
            }
        }

        await _context.SaveChangesAsync(cancellationToken);

        string? presignedAudioUrl = uploadedStorageKey is not null
            ? await _storage.GetPresignedUrlAsync(uploadedStorageKey, TimeSpan.FromMinutes(15), cancellationToken)
            : null;

        return
        [
            new AiConversationTurnDto(
                userTurn.Id.ToString(),
                "user",
                userTurn.Content,
                userTurn.CreatedAt,
                presignedAudioUrl,
                evaluation.Feedback,
                null,
                request.RetryOfTurnId),
            new AiConversationTurnDto(
                assistantTurn.Id.ToString(),
                "assistant",
                assistantTurn.Content,
                assistantTurn.CreatedAt,
                null,
                null,
                evaluation.SuggestedReplies)
        ];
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
