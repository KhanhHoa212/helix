using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.HopeSchool.Reports;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Classes;

/// <summary>One assignment with each student's result, as shown to Hope School.</summary>
internal sealed record HopeAssignmentRow(
    long AssignmentId,
    string Title,
    string Kind,
    DateTimeOffset Deadline,
    decimal MaxScore,
    long? SessionId,
    int SubmittedCount,
    IReadOnlyList<HopeAssignmentResultDto> Results);

/// <summary>
/// Shared by the lesson view and the class-wide assignment list so both apply the same
/// visibility (published only), student scoping and score/feedback release rules.
/// </summary>
internal static class HopeAssignmentLoader
{
    /// <param name="sessionId">Limits the load to one lesson; null loads the whole class.</param>
    public static async Task<List<HopeAssignmentRow>> LoadAsync(
        IApplicationDbContext context, long classId, long? sessionId, HashSet<long> activeIds,
        List<Enrollment> enrollments, Dictionary<long, string> names, DateTimeOffset now, int maxRows,
        CancellationToken cancellationToken)
    {
        var assignments = await context.Assignments.AsNoTracking()
            .Where(a => a.ClassId == classId && (sessionId == null || a.SessionId == sessionId)
                && a.Status != AssignmentStatus.Draft)
            .OrderBy(a => a.Deadline).ThenBy(a => a.Id)
            .Take(maxRows)
            .Select(a => new
            {
                a.Id, a.Title, a.Deadline, a.MaxScore, a.ShowScoreImmediately, a.ShowFeedbackImmediately, a.SessionId,
                IsExercise = a.Exercise != null,
            })
            .ToListAsync(cancellationToken);
        if (assignments.Count == 0) return [];

        var assignmentIds = assignments.Select(a => a.Id).ToArray();
        var studentIds = activeIds.ToArray();
        var submissions = await context.Submissions.AsNoTracking()
            .Where(s => assignmentIds.Contains(s.AssignmentId) && studentIds.Contains(s.StudentId))
            .Select(s => new
            {
                s.AssignmentId, s.StudentId, s.AttemptNumber, s.Status, s.SubmittedAt,
                Grade = s.Grades.Where(g => g.IsCurrent).Select(g => new { g.Score, g.Feedback }).FirstOrDefault(),
            })
            .ToListAsync(cancellationToken);
        var joinedByStudent = enrollments
            .Where(e => activeIds.Contains(e.StudentId))
            .GroupBy(e => e.StudentId)
            .ToDictionary(g => g.Key, g => g.Min(e => e.EnrolledAt));

        var result = new List<HopeAssignmentRow>();
        foreach (var a in assignments)
        {
            var rows = new List<HopeAssignmentResultDto>();
            foreach (var studentId in studentIds)
            {
                // Latest attempt that counts as submitted; otherwise the latest attempt at all.
                var attempts = submissions
                    .Where(s => s.AssignmentId == a.Id && s.StudentId == studentId)
                    .OrderByDescending(s => s.AttemptNumber).ToList();
                var latest = attempts.FirstOrDefault(s =>
                        HopeSchoolProgramReportBuilder.CountedSubmissionStatuses.Contains(s.Status))
                    ?? attempts.FirstOrDefault();
                var counted = latest is not null
                    && HopeSchoolProgramReportBuilder.CountedSubmissionStatuses.Contains(latest.Status);

                // Closed before the student joined: not theirs (same rule as the report).
                if (!counted && joinedByStudent.TryGetValue(studentId, out var joined) && a.Deadline < joined)
                    continue;

                var returned = latest?.Status == SubmissionStatus.Returned;
                var grade = counted ? latest!.Grade : null;
                rows.Add(new HopeAssignmentResultDto(
                    studentId,
                    names.GetValueOrDefault(studentId, $"#{studentId}"),
                    counted ? latest!.Status.ToString() : a.Deadline <= now ? "Missing" : "Open",
                    counted ? latest!.SubmittedAt : null,
                    grade is not null && (a.ShowScoreImmediately || returned) ? grade.Score : null,
                    grade is not null && (a.ShowFeedbackImmediately || returned) && !string.IsNullOrWhiteSpace(grade.Feedback)
                        ? grade.Feedback
                        : null));
            }

            result.Add(new HopeAssignmentRow(
                a.Id, a.Title, a.IsExercise ? "Exercise" : "Submission", a.Deadline, a.MaxScore, a.SessionId,
                rows.Count(r => r.Status is not ("Missing" or "Open")),
                rows.OrderBy(r => r.FullName).ThenBy(r => r.StudentId).ToList()));
        }
        return result;
    }
}
