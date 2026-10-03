using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Exercises;

internal static class ExerciseResponseState
{
    // Submission and withdrawal participate in the same optimistic concurrency
    // boundary as autosave. The unique student/assignment index protects first insert.
    public static async Task StageAsync(IApplicationDbContext context, long assignmentId,
        long studentId, string answersJson, CancellationToken cancellationToken)
    {
        var draft = await context.ExerciseResponseDrafts.SingleOrDefaultAsync(
            d => d.AssignmentId == assignmentId && d.StudentId == studentId, cancellationToken);
        if (draft is null)
        {
            draft = new ExerciseResponseDraft { AssignmentId = assignmentId, StudentId = studentId };
            context.ExerciseResponseDrafts.Add(draft);
        }
        draft.AnswersJson = answersJson;
        // Force an UPDATE even when the saved answers are identical.
        draft.UpdatedAt = DateTimeOffset.UtcNow;
    }
}
