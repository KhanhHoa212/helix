using Helix.Application.Contracts.Services;
using Microsoft.Extensions.Caching.Memory;

namespace Helix.Infrastructure.Services;

/// <summary>
/// In-memory <see cref="IWorkoutFirstAnswers"/>: one entry per checked question, kept as long as a set's token lives. In memory, like
/// the speaking call's caches: the API runs as one instance.
/// </summary>
public sealed class WorkoutFirstAnswers(IMemoryCache cache) : IWorkoutFirstAnswers
{
    private readonly object _gate = new();

    public string Remember(string workoutId, string questionId, string optionId)
    {
        var key = Key(workoutId, questionId);
        // Two checks of the same question at once keep one choice: the first to get here.
        lock (_gate)
        {
            if (cache.TryGetValue(key, out string? kept) && kept is not null) return kept;
            cache.Set(key, optionId, new MemoryCacheEntryOptions
            {
                AbsoluteExpirationRelativeToNow = WorkoutAnswerKeyProtector.Lifetime,
                Size = 1,
            });
            return optionId;
        }
    }

    public string? FirstChoice(string workoutId, string questionId) =>
        cache.TryGetValue(Key(workoutId, questionId), out string? kept) ? kept : null;

    private static string Key(string workoutId, string questionId) =>
        $"workout-first-answer:{workoutId}:{questionId.Trim().ToUpperInvariant()}";
}
