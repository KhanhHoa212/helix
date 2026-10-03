using Helix.Application.Contracts.Persistence;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetPlacementOverview;

/// <summary>
/// Coordinator view of the placement pipeline. It intentionally includes active
/// students without an attempt so the coordinator can see who still needs to act.
/// </summary>
public class GetPlacementOverviewQueryHandler : IRequestHandler<GetPlacementOverviewQuery, PlacementOverviewResponse>
{
    private readonly IApplicationDbContext _context;

    public GetPlacementOverviewQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<PlacementOverviewResponse> Handle(GetPlacementOverviewQuery request, CancellationToken cancellationToken)
    {
        var page = Math.Max(1, request.PageNumber);
        var size = Math.Clamp(request.PageSize, 1, 100);

        var studentsQuery = _context.Users.AsNoTracking()
            .Where(u => u.Role == UserRole.Student && u.Status == UserStatus.Active);

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToLower();
            studentsQuery = studentsQuery.Where(u =>
                u.FullName.ToLower().Contains(term) || u.Email.ToLower().Contains(term));
        }

        if (request.ProgramId.HasValue)
        {
            var pid = request.ProgramId.Value;
            studentsQuery = studentsQuery.Where(u =>
                _context.Enrollments.Any(e => e.StudentId == u.Id && e.Status == EnrollmentStatus.Active && e.Class.Course.ProgramId == pid)
                || _context.AssessmentAttempts.Any(t => t.StudentId == u.Id && t.Assessment.ProgramId == pid));
        }

        var students = await studentsQuery
            .Select(u => new { u.Id, u.FullName, u.Email })
            .OrderBy(u => u.FullName)
            .ToListAsync(cancellationToken);

        if (students.Count == 0)
        {
            return EmptyResponse(page, size);
        }

        var studentIds = students.Select(s => s.Id).ToList();
        var attemptsQuery = _context.AssessmentAttempts.AsNoTracking()
            .Where(t => studentIds.Contains(t.StudentId)
                && t.Assessment.Purpose == AssessmentPurpose.Placement);

        if (request.ProgramId.HasValue)
        {
            attemptsQuery = attemptsQuery.Where(t => t.Assessment.ProgramId == request.ProgramId.Value);
        }

        var attempts = await attemptsQuery
            .Select(t => new
            {
                t.Id,
                t.StudentId,
                t.AssessmentId,
                AssessmentTitle = t.Assessment.Title,
                t.Status,
                t.StartedAt,
                t.SubmittedAt,
                t.CreatedAt
            })
            .OrderByDescending(t => t.CreatedAt)
            .ToListAsync(cancellationToken);

        var latestAttemptByStudent = attempts
            .GroupBy(t => t.StudentId)
            .ToDictionary(g => g.Key, g => g.First());

        var attemptIds = attempts.Select(t => t.Id).ToList();
        var results = await _context.AssessmentResults.AsNoTracking()
            .Where(r => attemptIds.Contains(r.AttemptId))
            .Select(r => new
            {
                r.AttemptId,
                r.Percent,
                r.SuggestedLevel,
                r.CefrLevel,
                r.CreatedAt
            })
            .ToListAsync(cancellationToken);
        var resultByAttempt = results.ToDictionary(r => r.AttemptId);

        var allRows = students
            .Select(student =>
            {
                if (!latestAttemptByStudent.TryGetValue(student.Id, out var attempt))
                {
                    return new PlacementOverviewRow(
                        student.Id, student.FullName, student.Email,
                        PlacementProgressStatus.NotStarted, null, null, null,
                        null, null, null, null);
                }

                var status = attempt.Status switch
                {
                    AttemptStatus.InProgress => PlacementProgressStatus.InProgress,
                    AttemptStatus.Expired => PlacementProgressStatus.Expired,
                    _ => PlacementProgressStatus.Completed
                };

                resultByAttempt.TryGetValue(attempt.Id, out var result);
                return new PlacementOverviewRow(
                    student.Id, student.FullName, student.Email,
                    status, attempt.Id, attempt.AssessmentId, attempt.AssessmentTitle,
                    result?.Percent,
                    result?.SuggestedLevel,
                    result?.CefrLevel,
                    result?.CreatedAt ?? attempt.SubmittedAt ?? attempt.StartedAt);
            })
            .Where(row => !request.Level.HasValue || row.SuggestedLevel == request.Level.Value)
            .Where(row => !request.Status.HasValue || row.Status == request.Status.Value)
            .ToList();

        var summary = new PlacementOverviewSummary(
            TotalStudents: allRows.Count,
            NotStartedCount: allRows.Count(x => x.Status == PlacementProgressStatus.NotStarted),
            InProgressCount: allRows.Count(x => x.Status == PlacementProgressStatus.InProgress),
            CompletedCount: allRows.Count(x => x.Status == PlacementProgressStatus.Completed),
            ExpiredCount: allRows.Count(x => x.Status == PlacementProgressStatus.Expired),
            BeginnerCount: allRows.Count(x => x.SuggestedLevel == CourseLevel.Beginner),
            ElementaryCount: allRows.Count(x => x.SuggestedLevel == CourseLevel.Elementary),
            IntermediateCount: allRows.Count(x => x.SuggestedLevel == CourseLevel.Intermediate),
            AveragePercent: allRows.Where(x => x.Percent.HasValue).Select(x => x.Percent!.Value).DefaultIfEmpty().Average());

        var total = allRows.Count;
        var items = allRows
            .OrderByDescending(x => x.TestedAt.HasValue)
            .ThenByDescending(x => x.TestedAt)
            .ThenBy(x => x.FullName)
            .Skip((page - 1) * size)
            .Take(size)
            .ToList();

        return new PlacementOverviewResponse(
            items, summary, page, size, total,
            (int)Math.Ceiling(total / (double)size));
    }

    private static PlacementOverviewResponse EmptyResponse(int page, int size) =>
        new(
            [],
            new PlacementOverviewSummary(0, 0, 0, 0, 0, 0, 0, 0, 0),
            page, size, 0, 0);
}
