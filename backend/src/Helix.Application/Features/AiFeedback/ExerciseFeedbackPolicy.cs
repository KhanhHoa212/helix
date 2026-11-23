using Helix.Domain.Entities;

namespace Helix.Application.Features.AiFeedback;

public static class ExerciseFeedbackPolicy
{
    public const int MaxBatchSize = 30;
    public const int MaxConcurrency = 5;
    public const int RequestTimeoutSeconds = 90;

    public static bool CanGenerateFeedbackForExercise(AssignmentExercise? exercise) =>
        exercise is not null
        && (string.Equals(exercise.Status, "review", StringComparison.OrdinalIgnoreCase)
            || string.Equals(exercise.Status, "approved", StringComparison.OrdinalIgnoreCase));
}

