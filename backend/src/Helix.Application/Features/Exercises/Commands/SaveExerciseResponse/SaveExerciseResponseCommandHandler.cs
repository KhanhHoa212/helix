using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Exercises.Commands.SaveExerciseResponse;

public class SaveExerciseResponseCommandHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<SaveExerciseResponseCommand, DateTimeOffset>
{
    public async Task<DateTimeOffset> Handle(SaveExerciseResponseCommand request, CancellationToken cancellationToken)
    {
        var (assignment, studentId) = await ExerciseAccess.StudentAsync(context, user, request.AssignmentId, cancellationToken);
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        if (now >= assignment.Deadline || assignment.Status == AssignmentStatus.Closed) throw new ConflictException("The assignment is closed.");
        // Read the concurrency boundary BEFORE checking submission state. Otherwise
        // a submit between the state check and this read could legitimize a stale save.
        var draft = await context.ExerciseResponseDrafts.SingleOrDefaultAsync(d => d.AssignmentId == assignment.Id && d.StudentId == studentId, cancellationToken);
        if (draft?.UpdatedAt != request.ExpectedUpdatedAt) throw new ConflictException("The draft changed in another window. Refresh before saving.");
        var latest = await context.Submissions.AsNoTracking().Where(s => s.AssignmentId == assignment.Id && s.StudentId == studentId)
            .OrderByDescending(s => s.AttemptNumber).FirstOrDefaultAsync(cancellationToken);
        if (latest is not null && (latest.Status != SubmissionStatus.NotSubmitted ||
            latest.AttemptNumber >= (assignment.AllowResubmission ? 1 + assignment.MaxResubmissionCount : 1)))
            throw new ConflictException("No editable attempt remains.");
        ExerciseRules.ValidateAnswers(ExerciseJson.Draft(assignment.Exercise!.DraftJson).Questions, request.Answers);
        if (draft is null)
        {
            draft = new ExerciseResponseDraft { AssignmentId = assignment.Id, StudentId = studentId };
            context.ExerciseResponseDrafts.Add(draft);
        }
        draft.AnswersJson = ExerciseJson.Write(request.Answers); draft.UpdatedAt = now;
        await ExerciseAccess.SaveAsync(context, cancellationToken);
        return draft.UpdatedAt;
    }
}
