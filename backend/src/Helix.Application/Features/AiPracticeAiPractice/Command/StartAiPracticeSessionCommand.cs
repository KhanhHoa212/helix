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
    string? CustomTopic) : IRequest<AiPracticeSessionDto>;

public sealed class StartAiPracticeSessionCommandValidator : AbstractValidator<StartAiPracticeSessionCommand>
{
    public StartAiPracticeSessionCommandValidator()
    {
        RuleFor(x => x.ScenarioId).NotEmpty().MaximumLength(100);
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

    public StartAiPracticeSessionCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        ISender sender)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _sender = sender;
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

        // 1. Lấy ngữ cảnh năng lực của học sinh (CEFR, Weak Skill, Mục tiêu)
        var studentContext = await _sender.Send(new GetStudentAiContextQuery(), cancellationToken);

        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);

        // 2. Xác định tiêu đề và vai trò AI dựa theo ScenarioId từ Frontend
        var (scenarioTitle, aiRole, openingPrompt, targetSkill) = request.ScenarioId switch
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
                !string.IsNullOrWhiteSpace(request.CustomTopic) ? request.CustomTopic : "Custom Practice Session",
                "HELIX Personal AI Tutor",
                $"Hello! Let's practice English together based on your target level ({studentContext.EffectiveCefrLevel}). What would you like to talk about?",
                "General Communication"
            )
        };

        // 3. Khởi tạo phiên luyện tập mới trong Database
        var session = new AiPracticeSession
        {
            StudentId = studentId,
            ScenarioId = request.ScenarioId,
            ScenarioTitle = scenarioTitle,
            AiRole = aiRole,
            CefrLevel = studentContext.EffectiveCefrLevel,
            TargetSkillName = targetSkill,
            CreatedAt = now,
            UpdatedAt = now
        };

        _context.AiPracticeSessions.Add(session);
        await _context.SaveChangesAsync(cancellationToken);

        // 4. Tạo lượt mở đầu (Turn đầu tiên từ AI)
        var openingTurn = new AiPracticeTurn
        {
            SessionId = session.Id,
            Role = "assistant",
            Content = openingPrompt,
            SuggestedRepliesJson = JsonSerializer.Serialize(new[]
            {
                "My week was great! Yesterday I practiced English with my friends.",
                "I am working on improving my listening and speaking skills."
            }),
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
                    SuggestedReplies: ["My week was great! Yesterday I practiced English with my friends.", "I am working on improving my listening and speaking skills."]
                )
            ]);
    }
}