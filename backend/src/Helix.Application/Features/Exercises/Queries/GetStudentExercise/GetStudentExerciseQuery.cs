using FluentValidation;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Exercises.Queries.GetStudentExercise;

public record StudentExerciseDto(long AssignmentId, string Title, string? Instructions, DateTimeOffset Deadline,
    bool AcceptingAnswers, IReadOnlyList<StudentExerciseQuestionDto> Questions, IReadOnlyDictionary<string, string> ImageUrls,
    IReadOnlyList<ExerciseAnswerDto> Answers, DateTimeOffset? DraftUpdatedAt, long? SubmissionId, string? SubmissionStatus,
    DateTimeOffset? SubmissionUpdatedAt, DateTimeOffset ServerNow, bool CanWithdraw = false);
public record GetStudentExerciseQuery(long AssignmentId) : IRequest<StudentExerciseDto>;
public class GetStudentExerciseQueryValidator : AbstractValidator<GetStudentExerciseQuery>
{
    public GetStudentExerciseQueryValidator() => RuleFor(x => x.AssignmentId).GreaterThan(0);
}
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
        var draft = await context.ExerciseResponseDrafts.AsNoTracking()
            .SingleOrDefaultAsync(d => d.AssignmentId == assignment.Id && d.StudentId == studentId, cancellationToken);
        var submitted = submission is not null && submission.Status != Domain.Enums.SubmissionStatus.NotSubmitted;
        var answers = submitted ? submission!.ExerciseAnswersJson : draft?.AnswersJson;
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        var remaining = submission is null || submission.AttemptNumber < (assignment.AllowResubmission ? 1 + assignment.MaxResubmissionCount : 1);
        return new(assignment.Id, assignment.Title, assignment.Instructions, assignment.Deadline,
            !submitted && remaining && assignment.Status != AssignmentStatus.Closed && now < assignment.Deadline,
            questions.Select(ExerciseRules.ForStudent).ToList(), urls,
            answers is null ? [] : ExerciseJson.Read<List<ExerciseAnswerDto>>(answers), draft?.UpdatedAt,
            submitted ? submission!.Id : null, submitted ? submission!.Status.ToString() : null,
            submitted ? submission!.UpdatedAt : null, now,
            submission is { Status: SubmissionStatus.Submitted or SubmissionStatus.Late } &&
            remaining && assignment.AllowResubmission && assignment.Status != AssignmentStatus.Closed && now < assignment.Deadline);
    }
}
