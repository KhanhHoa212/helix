using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Commands.StartAiPracticeSession;

public sealed record StartAiPracticeSessionCommand(
    string ScenarioId,
    string? ScenarioTitle = null,
    string? AiRole = null,
    string? CefrLevel = null,
    string? TargetSkillName = null,
    string? OpeningPrompt = null,
    IReadOnlyList<string>? SuggestedStarters = null,
    string? CustomTopic = null,
    bool ForceNew = false) : IRequest<AiPracticeSessionDto>;

public sealed class StartAiPracticeSessionCommandValidator : AbstractValidator<StartAiPracticeSessionCommand>
{
    public StartAiPracticeSessionCommandValidator()
    {
        RuleFor(x => x.ScenarioId).NotEmpty().MaximumLength(100);
        RuleFor(x => x.ScenarioTitle).MaximumLength(200);
        RuleFor(x => x.AiRole).MaximumLength(100);
        RuleFor(x => x.CefrLevel).MaximumLength(10);
        RuleFor(x => x.TargetSkillName).MaximumLength(100);
        RuleFor(x => x.OpeningPrompt).MaximumLength(1000);
        RuleFor(x => x.CustomTopic).MaximumLength(200);
    }
}

public sealed class StartAiPracticeSessionCommandHandler
    : IRequestHandler<StartAiPracticeSessionCommand, AiPracticeSessionDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly ISender _sender;
    private readonly IFileStorageService _storage;

    public StartAiPracticeSessionCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        ISender sender,
        IFileStorageService storage)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _sender = sender;
        _storage = storage;
    }

    public async Task<AiPracticeSessionDto> Handle(
        StartAiPracticeSessionCommand request,
        CancellationToken cancellationToken)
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

        // 1. Kiểm tra xem học sinh đã có phiên luyện tập nào đang Active cho Scenario này không
        var activeSessions = await _context.AiPracticeSessions
            .Include(s => s.Turns)
            .Where(s => s.StudentId == studentId
                && s.ScenarioId == request.ScenarioId
                && s.Status == "Active")
            .ToListAsync(cancellationToken);

        if (request.ScenarioId == "custom" && !string.IsNullOrWhiteSpace(request.CustomTopic))
        {
            var trimmedCustom = request.CustomTopic.Trim();
            activeSessions = activeSessions
                .Where(s => string.Equals(s.ScenarioTitle, trimmedCustom, StringComparison.OrdinalIgnoreCase))
                .ToList();
        }

        var latestActive = activeSessions.OrderByDescending(s => s.CreatedAt).FirstOrDefault();

        // 1.1 Nếu không yêu cầu ForceNew và đang có phiên Active -> Tiếp tục phiên đang dở (Resume)
        if (latestActive != null && !request.ForceNew)
        {
            // Tự động dọn dẹp các phiên Active trùng lặp cũ hơn (nếu có dữ liệu rác trong quá khứ)
            var olderDuplicates = activeSessions.Where(s => s.Id != latestActive.Id).ToList();
            if (olderDuplicates.Count > 0)
            {
                foreach (var old in olderDuplicates)
                {
                    if (!old.Turns.Any(t => t.Role == "user"))
                        _context.AiPracticeSessions.Remove(old);
                    else
                    {
                        old.Status = "Abandoned";
                        old.UpdatedAt = now;
                    }
                }
                await _context.SaveChangesAsync(cancellationToken);
            }

            var turnDtos = new List<AiConversationTurnDto>(latestActive.Turns.Count);
            foreach (var t in latestActive.Turns.OrderBy(t => t.CreatedAt))
            {
                AiTurnFeedbackDto? feedback = null;
                if (!string.IsNullOrWhiteSpace(t.FeedbackJson))
                {
                    try
                    {
                        feedback = JsonSerializer.Deserialize<AiTurnFeedbackDto>(
                            t.FeedbackJson,
                            new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                    }
                    catch { }
                }

                IReadOnlyList<string>? suggestedReplies = null;
                if (!string.IsNullOrWhiteSpace(t.SuggestedRepliesJson))
                {
                    try
                    {
                        suggestedReplies = JsonSerializer.Deserialize<List<string>>(
                            t.SuggestedRepliesJson,
                            new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                    }
                    catch { }
                }

                string? presignedAudioUrl = null;
                if (!string.IsNullOrWhiteSpace(t.AudioStorageKey))
                {
                    try
                    {
                        presignedAudioUrl = await _storage.GetPresignedUrlAsync(
                            t.AudioStorageKey,
                            TimeSpan.FromMinutes(15),
                            cancellationToken);
                    }
                    catch { }
                }

                turnDtos.Add(new AiConversationTurnDto(
                    Id: t.Id.ToString(),
                    Role: t.Role,
                    Content: t.Content,
                    CreatedAt: t.CreatedAt,
                    AudioUrl: presignedAudioUrl,
                    Feedback: feedback,
                    SuggestedReplies: suggestedReplies));
            }

            return new AiPracticeSessionDto(
                Id: latestActive.Id,
                ScenarioId: latestActive.ScenarioId,
                ScenarioTitle: latestActive.ScenarioTitle,
                CefrLevel: latestActive.CefrLevel,
                TargetSkillName: latestActive.TargetSkillName,
                Turns: turnDtos,
                Status: latestActive.Status,
                OverallScore: latestActive.OverallScore,
                CompletedAt: latestActive.CompletedAt);
        }

        // 1.2 Nếu yêu cầu ForceNew (Explicit Reset) -> Hủy bỏ hoặc xóa sạch các phiên Active cũ của kịch bản này
        if (activeSessions.Count > 0)
        {
            foreach (var old in activeSessions)
            {
                if (!old.Turns.Any(t => t.Role == "user"))
                    _context.AiPracticeSessions.Remove(old);
                else
                {
                    old.Status = "Abandoned";
                    old.UpdatedAt = now;
                }
            }
            await _context.SaveChangesAsync(cancellationToken);
        }

        // 2. Lấy ngữ cảnh năng lực của học sinh (CEFR, Weak Skill, Mục tiêu)
        var studentContext = await _sender.Send(new GetStudentAiContextQuery(), cancellationToken);

        // 2. Xác định tiêu đề, vai trò và lời chào mở đầu:
        // Ưu tiên dữ liệu phong phú gửi từ client/AI generator, sau đó fallback vào catalog chuẩn
        string scenarioTitle;
        string aiRole;
        string openingPrompt;
        string targetSkill;

        if (!string.IsNullOrWhiteSpace(request.ScenarioTitle) && !string.IsNullOrWhiteSpace(request.AiRole))
        {
            scenarioTitle = request.ScenarioTitle.Trim();
            aiRole = request.AiRole.Trim();
            openingPrompt = !string.IsNullOrWhiteSpace(request.OpeningPrompt)
                ? request.OpeningPrompt.Trim()
                : $"Hi! I am your {aiRole}. Let's practice English together at your {studentContext.EffectiveCefrLevel} level.";
            targetSkill = !string.IsNullOrWhiteSpace(request.TargetSkillName)
                ? request.TargetSkillName.Trim()
                : "Speaking & Listening";
        }
        else
        {
            (scenarioTitle, aiRole, openingPrompt, targetSkill) = request.ScenarioId switch
            {
                "everyday-intro" => (
                    "Daily Life & School Chat",
                    "Friendly Classmate at Hope School",
                    $"Hi there! I'm glad we're practicing together. Since your goal is to master {studentContext.LearningGoals.FirstOrDefault() ?? "English communication"}, how was your week at school?",
                    "Speaking & Listening"
                ),
                "music-movies" => (
                    "Favorite Music & Movies",
                    "Music & Film Club Partner",
                    "I love listening to English songs and watching films to learn new words! What kind of music or movies do you enjoy?",
                    "Vocabulary & Expressing Opinions"
                ),
                "school-grades" => (
                    "Grammar & Exam Reflex",
                    "HELIX AI Study Coach",
                    $"Let's build strong sentences at your {studentContext.EffectiveCefrLevel} level! Tell me about an English topic you want to master this semester.",
                    "Grammar & Sentence Accuracy"
                ),
                _ => (
                    !string.IsNullOrWhiteSpace(request.CustomTopic) ? request.CustomTopic.Trim() : "Custom Practice Session",
                    "HELIX Personal AI Tutor",
                    $"Hello! Let's practice English together based on your target level ({studentContext.EffectiveCefrLevel}). What would you like to talk about?",
                    "General Communication"
                )
            };
        }

        var effectiveCefr = !string.IsNullOrWhiteSpace(request.CefrLevel)
            ? request.CefrLevel.Trim()
            : studentContext.EffectiveCefrLevel;

        // 3. Khởi tạo phiên luyện tập mới trong Database
        var session = new AiPracticeSession
        {
            StudentId = studentId,
            ScenarioId = request.ScenarioId,
            ScenarioTitle = scenarioTitle,
            AiRole = aiRole,
            CefrLevel = effectiveCefr,
            TargetSkillName = targetSkill,
            CreatedAt = now,
            UpdatedAt = now
        };

        _context.AiPracticeSessions.Add(session);
        await _context.SaveChangesAsync(cancellationToken);

        // 4. Tạo lượt mở đầu (Turn đầu tiên từ AI)
        var defaultStarters = new[]
        {
            "My week was great! Yesterday I practiced English with my friends.",
            "I am working on improving my listening and speaking skills."
        };

        var starters = request.SuggestedStarters is { Count: > 0 }
            ? request.SuggestedStarters
            : defaultStarters;

        var openingTurn = new AiPracticeTurn
        {
            SessionId = session.Id,
            Role = "assistant",
            Content = openingPrompt,
            SuggestedRepliesJson = JsonSerializer.Serialize(starters),
            CreatedAt = now
        };

        _context.AiPracticeTurns.Add(openingTurn);
        await _context.SaveChangesAsync(cancellationToken);

        // 5. Trả về DTO cho Frontend
        return new AiPracticeSessionDto(
            Id: session.Id,
            ScenarioId: session.ScenarioId,
            ScenarioTitle: session.ScenarioTitle,
            CefrLevel: session.CefrLevel,
            TargetSkillName: session.TargetSkillName,
            Turns:
            [
                new AiConversationTurnDto(
                    Id: openingTurn.Id.ToString(),
                    Role: openingTurn.Role,
                    Content: openingTurn.Content,
                    CreatedAt: openingTurn.CreatedAt,
                    AudioUrl: null,
                    Feedback: null,
                    SuggestedReplies: starters
                )
            ]);
    }
}
