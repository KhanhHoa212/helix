using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.GenerateAiSkillWorkout;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Commands.GenerateMistakeWorkout;

public sealed record GenerateMistakeWorkoutCommand(
    string Mode = "adaptive_mix",
    long? FromSessionId = null
) : IRequest<IReadOnlyList<AiWorkoutQuestionDto>>;

public sealed class GenerateMistakeWorkoutCommandHandler
    : IRequestHandler<GenerateMistakeWorkoutCommand, IReadOnlyList<AiWorkoutQuestionDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IPracticeQuestionGenerator _aiService;
    private readonly ISender _sender;

    public GenerateMistakeWorkoutCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IPracticeQuestionGenerator aiService,
        ISender sender)
    {
        _context = context;
        _currentUser = currentUser;
        _aiService = aiService;
        _sender = sender;
    }

    public async Task<IReadOnlyList<AiWorkoutQuestionDto>> Handle(
        GenerateMistakeWorkoutCommand request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var studentContext = await _sender.Send(new GetStudentAiContextQuery(), cancellationToken);

        var memory = await _context.StudentAiMemories
            .AsNoTracking()
            .FirstOrDefaultAsync(m => m.StudentId == studentId, cancellationToken);

        var learningPayload = memory is not null && !string.IsNullOrWhiteSpace(memory.LearningMemoryJson)
            ? JsonSerializer.Deserialize<LearningMemoryPayload>(memory.LearningMemoryJson, new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
            : new LearningMemoryPayload();

        var recordedMistakes = learningPayload?.RecordedMistakes ?? [];

        // 1. Filter mistakes: prioritize unmastered mistakes
        var unmastered = recordedMistakes
            .Where(m => !string.Equals(m.MasteryStatus, "Mastered", StringComparison.OrdinalIgnoreCase))
            .ToList();

        // If fromSessionId is specified, prioritize those mistakes first
        if (request.FromSessionId.HasValue && request.FromSessionId.Value > 0)
        {
            var sessionMistakes = unmastered
                .Where(m => m.SessionId == request.FromSessionId.Value)
                .ToList();

            var otherMistakes = unmastered
                .Where(m => m.SessionId != request.FromSessionId.Value)
                .ToList();

            unmastered = sessionMistakes.Concat(otherMistakes).ToList();
        }

        var targetMistakes = unmastered.Take(10).ToList();

        // If no unmastered recorded mistakes, fallback to standard personalized skill workout
        if (targetMistakes.Count == 0)
        {
            return await _sender.Send(new GenerateAiSkillWorkoutCommand(SkillAreaId: null), cancellationToken);
        }

        // 2. Call AI service to generate personalized questions
        var questions = await _aiService.GenerateMistakeWorkoutAsync(
            studentContext,
            request.Mode ?? "adaptive_mix",
            targetMistakes,
            cancellationToken);

        if (questions is null || questions.Count == 0)
        {
            return await _sender.Send(new GenerateAiSkillWorkoutCommand(SkillAreaId: null), cancellationToken);
        }

        // 3. Ensure SourceSessionCreatedAt is populated if mistakeId matches a recorded mistake
        var questionsWithMeta = questions.Select(q =>
        {
            if (string.IsNullOrWhiteSpace(q.MistakeId)) return q;

            var match = recordedMistakes.FirstOrDefault(m => string.Equals(m.Id, q.MistakeId, StringComparison.OrdinalIgnoreCase));
            if (match is not null)
            {
                return q with
                {
                    GrammarRuleTag = string.IsNullOrWhiteSpace(q.GrammarRuleTag) ? match.GrammarRuleTag : q.GrammarRuleTag,
                    SourceSessionCreatedAt = match.CreatedAt
                };
            }
            return q;
        }).ToList();

        return questionsWithMeta;
    }
}
