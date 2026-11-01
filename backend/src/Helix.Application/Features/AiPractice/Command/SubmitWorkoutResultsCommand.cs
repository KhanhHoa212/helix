using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Commands.SubmitWorkoutResults;

public sealed record SubmitWorkoutResultsCommand(
    IReadOnlyList<WorkoutAnswerResultItem> Results
) : IRequest<WorkoutMasteryUpdateSummaryDto>;

public sealed class SubmitWorkoutResultsCommandHandler
    : IRequestHandler<SubmitWorkoutResultsCommand, WorkoutMasteryUpdateSummaryDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public SubmitWorkoutResultsCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<WorkoutMasteryUpdateSummaryDto> Handle(
        SubmitWorkoutResultsCommand request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        if (request.Results is null || request.Results.Count == 0)
        {
            return new WorkoutMasteryUpdateSummaryDto(0, 0, 0, []);
        }

        var memory = await _context.StudentAiMemories
            .FirstOrDefaultAsync(m => m.StudentId == studentId, cancellationToken);

        if (memory is null)
        {
            return new WorkoutMasteryUpdateSummaryDto(request.Results.Count, 0, 0, []);
        }

        var learningPayload = !string.IsNullOrWhiteSpace(memory.LearningMemoryJson)
            ? JsonSerializer.Deserialize<LearningMemoryPayload>(memory.LearningMemoryJson, new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
            : new LearningMemoryPayload();

        learningPayload ??= new LearningMemoryPayload();

        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);
        var newlyMasteredTags = new List<string>();

        foreach (var item in request.Results)
        {
            if (string.IsNullOrWhiteSpace(item.MistakeId)) continue;

            var mistake = learningPayload.RecordedMistakes
                .FirstOrDefault(m => string.Equals(m.Id, item.MistakeId, StringComparison.OrdinalIgnoreCase));

            if (mistake is null) continue;

            mistake.PracticeCount++;
            mistake.LastPracticedAt = now;

            if (item.IsCorrect)
            {
                mistake.CorrectCount++;
                mistake.ConsecutiveCorrectCount++;

                if (mistake.ConsecutiveCorrectCount >= 2)
                {
                    mistake.MasteryStatus = "Mastered";
                    if (!string.IsNullOrWhiteSpace(mistake.GrammarRuleTag))
                    {
                        newlyMasteredTags.Add(mistake.GrammarRuleTag);
                    }
                }
                else
                {
                    mistake.MasteryStatus = "Reviewing";
                }
            }
            else
            {
                mistake.ConsecutiveCorrectCount = 0;
                mistake.MasteryStatus = "Reviewing";
            }
        }

        // If any tags were mastered, remove corresponding rule strings from ActiveWeaknesses
        if (newlyMasteredTags.Count > 0)
        {
            learningPayload.ActiveWeaknesses.RemoveAll(w =>
                newlyMasteredTags.Any(t => w.Contains(t, StringComparison.OrdinalIgnoreCase)));
        }

        memory.LearningMemoryJson = JsonSerializer.Serialize(learningPayload);
        memory.UpdatedAt = now;

        await _context.SaveChangesAsync(cancellationToken);

        var masteredCount = learningPayload.RecordedMistakes.Count(m =>
            string.Equals(m.MasteryStatus, "Mastered", StringComparison.OrdinalIgnoreCase));

        var reviewingCount = learningPayload.RecordedMistakes.Count(m =>
            string.Equals(m.MasteryStatus, "Reviewing", StringComparison.OrdinalIgnoreCase));

        return new WorkoutMasteryUpdateSummaryDto(
            TotalSubmitted: request.Results.Count,
            MasteredCount: masteredCount,
            ReviewingCount: reviewingCount,
            NewlyMasteredTags: newlyMasteredTags.Distinct().ToList());
    }
}
