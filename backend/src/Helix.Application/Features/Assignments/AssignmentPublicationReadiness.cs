using System.Security.Cryptography;
using System.Text.Json;
using System.Globalization;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Exercises;
using Helix.Domain.Entities;

namespace Helix.Application.Features.Assignments;

internal static class AssignmentPublicationReadiness
{
    public static void Require(Assignment assignment, DateTimeOffset now)
    {
        if (string.IsNullOrWhiteSpace(assignment.Title) || assignment.Deadline <= now || assignment.MaxScore <= 0)
            throw new ConflictException("The assignment needs a title, a score and a future deadline before publishing.");
        if (assignment.Exercise is not { } exercise) return;
        try
        {
            var errors = ExerciseRules.PublicationErrors(ExerciseJson.Draft(exercise.DraftJson),
                ExerciseJson.Pages(exercise.PagesJson).Count, assignment.MaxScore);
            if (exercise.Status == "approved" && exercise.ApprovedAt is not null && errors.Count == 0) return;
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException)
        {
            throw new ConflictException("Finish importing the exercise and provide valid questions and answers before publishing.", e);
        }
        throw new ConflictException("Finish importing the exercise and provide valid questions and answers before publishing.");
    }

    // A schedule authorizes this revision only. Later edits must be scheduled again.
    public static string Fingerprint(Assignment a) => Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new
    {
        a.Title, a.Instructions, a.ClassId, a.SessionId, a.SkillAreaId, Deadline = a.Deadline.UtcTicks,
        MaxScore = a.MaxScore.ToString("G29", CultureInfo.InvariantCulture),
        a.AllowLateSubmission, LatePenalty = a.LatePenaltyPercent.ToString("G29", CultureInfo.InvariantCulture), a.AllowResubmission, a.MaxResubmissionCount, a.MaxSubmissionFiles,
        Exercise = a.Exercise is null ? null : new { a.Exercise.Status, ApprovedAt = a.Exercise.ApprovedAt?.UtcTicks, UpdatedAt = a.Exercise.UpdatedAt.UtcTicks,
            a.Exercise.DraftJson, a.Exercise.SourceKey, a.Exercise.PagesJson, a.Exercise.QuestionImagesJson },
        Files = a.Attachments.OrderBy(f => f.Id).Select(f => new { f.Id, f.FileName, f.FileUrl }).ToArray()
    })));

    public static void ClearSchedule(Assignment a)
    {
        a.ScheduledPublishAt = null;
        a.ScheduledPublishBy = null;
        a.ScheduledContentHash = null;
        a.ScheduleFailure = null;
    }
}
