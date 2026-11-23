using Helix.Application.Features.Exercises;
using Helix.Domain.Entities;

namespace Helix.Application.Features.Assignments.Commands.DeleteAssignment;

/// <summary>
/// Every storage object an assignment's exercise owns: the source file, the rendered page images and the
/// per-question images. Shared by every delete that must queue those objects for cleanup, so a new kind of
/// exercise file is added in one place.
/// </summary>
public static class AssignmentFileKeys
{
    public static IEnumerable<string> OfExercise(AssignmentExercise exercise)
    {
        yield return exercise.SourceKey;
        foreach (var page in ExerciseJson.Pages(exercise.PagesJson))
            yield return page.ImageKey;
        if (exercise.QuestionImagesJson is not null)
            foreach (var key in ExerciseJson.Read<Dictionary<string, string>>(exercise.QuestionImagesJson).Values)
                yield return key;
    }
}
