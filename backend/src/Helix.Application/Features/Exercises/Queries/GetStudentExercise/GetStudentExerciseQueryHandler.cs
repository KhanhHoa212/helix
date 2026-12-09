using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Exercises.Queries.GetStudentExercise;

public class GetStudentExerciseQueryHandler(IApplicationDbContext context, ICurrentUserService user,
    IFileStorageService storage, IDateTimeService clock) : IRequestHandler<GetStudentExerciseQuery, StudentExerciseDto>
{
    public async Task<StudentExerciseDto> Handle(GetStudentExerciseQuery request, CancellationToken cancellationToken)
    {
        var (assignment, studentId) = await ExerciseAccess.StudentAsync(context, user, request.AssignmentId, cancellationToken);
        var exercise = assignment.Exercise!;
        var questions = ExerciseJson.Draft(exercise.DraftJson).Questions;
        var urls = new Dictionary<string, string>();
        var images = exercise.QuestionImagesJson is null ? new Dictionary<string, string>() : ExerciseJson.Read<Dictionary<string, string>>(exercise.QuestionImagesJson);
        foreach (var question in questions)
            if (images.TryGetValue(question.Id, out var key))
                urls.Add(question.Id, await storage.GetPresignedUrlAsync(key, TimeSpan.FromMinutes(15), cancellationToken));
        var submission = await context.Submissions.AsNoTracking()
            .Where(s => s.AssignmentId == assignment.Id && s.StudentId == studentId)
            .OrderByDescending(s => s.AttemptNumber).FirstOrDefaultAsync(cancellationToken);
        var submitted = submission is not null && submission.Status != Domain.Enums.SubmissionStatus.NotSubmitted;
        var draft = submitted
            ? null
            : await context.ExerciseResponseDrafts.AsNoTracking()
                .SingleOrDefaultAsync(d => d.AssignmentId == assignment.Id && d.StudentId == studentId, cancellationToken);
        var answers = submitted ? submission!.ExerciseAnswersJson : draft?.AnswersJson;
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        var remaining = submission is null || submission.AttemptNumber < (assignment.AllowResubmission ? 1 + assignment.MaxResubmissionCount : 1);
        var acceptingAnswers = !submitted && remaining && assignment.Status != AssignmentStatus.Closed && now < assignment.Deadline;
        var canWithdraw = submission is { Status: SubmissionStatus.Submitted or SubmissionStatus.Late } &&
            remaining && assignment.AllowResubmission && assignment.Status != AssignmentStatus.Closed && now < assignment.Deadline;
        var isReturned = submission?.Status == SubmissionStatus.Returned;
        var scoreVisible = assignment.ShowScoreImmediately || isReturned;
        var revealAnswers = ((submitted && !canWithdraw) || (!submitted && !acceptingAnswers)) && scoreVisible;
        return new(assignment.Id, assignment.Title, assignment.Instructions, assignment.Deadline,
            acceptingAnswers,
            questions.Select(q => ExerciseRules.ForStudent(q, revealAnswers)).ToList(), urls,
            answers is null ? [] : ExerciseJson.Read<List<ExerciseAnswerDto>>(answers), draft?.UpdatedAt,
            submitted ? submission!.Id : null, submitted ? submission!.Status.ToString() : null,
            submitted ? submission!.UpdatedAt : null, now,
            canWithdraw,
            assignment.ShowScoreImmediately,
            assignment.ShowFeedbackImmediately);
    }
}
