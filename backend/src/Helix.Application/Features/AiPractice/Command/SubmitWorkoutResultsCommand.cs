using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;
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

        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);
        LearningMemoryPayload learningPayload = null!;
        List<string> newlyMasteredTags = [];

        void ApplyResults(StudentAiMemory row)
        {
            learningPayload = AiPracticeJson.Memory(row.LearningMemoryJson);
            newlyMasteredTags = [];

            foreach (var item in request.Results)
            {
                if (string.IsNullOrWhiteSpace(item.MistakeId)) continue;

                var mistake = learningPayload.RecordedMistakes
                    .FirstOrDefault(m => string.Equals(m.Id, item.MistakeId, StringComparison.OrdinalIgnoreCase));

                // A multiple-choice answer says nothing about how a sound is pronounced: only the spoken drill may change it.
                if (mistake is null || MistakeMastery.IsSound(mistake)) continue;

                if (MistakeMastery.Apply(mistake, item.IsCorrect, now) && !string.IsNullOrWhiteSpace(mistake.GrammarRuleTag))
                {
                    newlyMasteredTags.Add(mistake.GrammarRuleTag);
                }
            }

            MistakeMastery.ForgetWeaknesses(learningPayload.ActiveWeaknesses, newlyMasteredTags);

            row.LearningMemoryJson = JsonSerializer.Serialize(learningPayload);
            row.UpdatedAt = now;
        }

        ApplyResults(memory);
        await StudentAiMemoryStore.SaveAsync(_context, memory, ApplyResults, cancellationToken);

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
