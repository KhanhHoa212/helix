using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Application.Features.Submissions.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Queries.GetAssignments;

public class GetAssignmentsQueryHandler : IRequestHandler<GetAssignmentsQuery, AssignmentPageDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public GetAssignmentsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<AssignmentPageDto> Handle(GetAssignmentsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var query = _context.Assignments.AsNoTracking();
        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));

        query = actor.Role switch
        {
            UserRole.Coordinator or UserRole.Admin => query,
            UserRole.Mentor => query.Where(item => item.Class.MentorId == actor.Id),
            UserRole.Student => query.Where(item =>
                item.Status != AssignmentStatus.Draft
                && item.Class.Enrollments.Any(enrollment =>
                    enrollment.StudentId == actor.Id && enrollment.Status == EnrollmentStatus.Active)),
            _ => throw new ForbiddenAccessException("Only coordinators, mentors and students may list assignments.")
        };

        if (request.ClassId.HasValue)
        {
            query = query.Where(item => item.ClassId == request.ClassId.Value);
        }
        if (request.AssignmentId.HasValue)
        {
            query = query.Where(item => item.Id == request.AssignmentId.Value);
        }

        if (request.SessionId.HasValue)
        {
            query = query.Where(item => item.SessionId == request.SessionId.Value);
        }
        else if (request.UnassignedOnly)
        {
            query = query.Where(item => item.SessionId == null);
        }

        if (request.Status.HasValue)
        {
            query = request.Status.Value switch
            {
                AssignmentStatus.PastDue => query.Where(item =>
                    item.Status == AssignmentStatus.Published && item.Deadline <= now),
                AssignmentStatus.Published => query.Where(item =>
                    item.Status == AssignmentStatus.Published && item.Deadline > now),
                _ => query.Where(item => item.Status == request.Status.Value)
            };
        }

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var search = request.Search.Trim().ToLowerInvariant();
            query = query.Where(item => item.Title.ToLower().Contains(search) ||
                item.Class.Name.ToLower().Contains(search) || item.SkillArea.Name.ToLower().Contains(search));
        }
        AssignmentCountsDto? counts = null;
        if (actor.Role == UserRole.Student)
        {
            var categorized = query.Select(item => new
            {
                Assignment = item,
                LatestStatus = _context.Submissions.Where(s => s.AssignmentId == item.Id && s.StudentId == actor.Id)
                    .OrderByDescending(s => s.AttemptNumber).Select(s => (SubmissionStatus?)s.Status).FirstOrDefault()
            });
            var all = await categorized.CountAsync(cancellationToken);
            var pending = await categorized.CountAsync(x => x.LatestStatus == null || x.LatestStatus == SubmissionStatus.NotSubmitted, cancellationToken);
            var graded = await categorized.CountAsync(x => x.LatestStatus == SubmissionStatus.Returned, cancellationToken);
            counts = new(all, pending, all - pending - graded, graded);
            categorized = request.SubmissionState switch
            {
                "pending" => categorized.Where(x => x.LatestStatus == null || x.LatestStatus == SubmissionStatus.NotSubmitted),
                "graded" => categorized.Where(x => x.LatestStatus == SubmissionStatus.Returned),
                "submitted" => categorized.Where(x => x.LatestStatus != null && x.LatestStatus != SubmissionStatus.NotSubmitted && x.LatestStatus != SubmissionStatus.Returned),
                _ => categorized
            };
            query = categorized.Select(x => x.Assignment);
        }
        else if (request.SubmissionState is not (null or "" or "all"))
        {
            throw new ForbiddenAccessException("Submission-state filtering is available only for students.");
        }
        else if (actor.Role != UserRole.Student)
        {
            var all = await query.CountAsync(cancellationToken);
            var assignmentIdQuery = query.Select(a => a.Id);
            var pendingGrading = await _context.Submissions
                .Where(s => assignmentIdQuery.Contains(s.AssignmentId) && s.Status != SubmissionStatus.NotSubmitted
                    && !_context.Submissions.Any(n => n.AssignmentId == s.AssignmentId && n.StudentId == s.StudentId && n.AttemptNumber > s.AttemptNumber) && s.Status == SubmissionStatus.Submitted)
                .CountAsync(cancellationToken);
            var graded = await _context.Submissions
                .Where(s => assignmentIdQuery.Contains(s.AssignmentId) && s.Status != SubmissionStatus.NotSubmitted
                    && !_context.Submissions.Any(n => n.AssignmentId == s.AssignmentId && n.StudentId == s.StudentId && n.AttemptNumber > s.AttemptNumber) && s.Status == SubmissionStatus.Returned)
                .CountAsync(cancellationToken);
            var submitted = await _context.Submissions
                .Where(s => assignmentIdQuery.Contains(s.AssignmentId) && s.Status != SubmissionStatus.NotSubmitted
                    && !_context.Submissions.Any(n => n.AssignmentId == s.AssignmentId && n.StudentId == s.StudentId && n.AttemptNumber > s.AttemptNumber))
                .CountAsync(cancellationToken);
            counts = new(all, pendingGrading, submitted, graded);
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var rows = await query
            .OrderBy(item => item.Deadline)
            .ThenBy(item => item.Id)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(item => new { Assignment = item, ClassName = item.Class.Name, SkillName = item.SkillArea.Name, HasExercise = item.Exercise != null, SessionTitle = item.Session != null ? item.Session.Title : null })
            .ToListAsync(cancellationToken);
        var items = rows
            .Select(row => AssignmentMapping.ToDto(row.Assignment, row.ClassName, row.SkillName, now, row.SessionTitle) with { HasInteractiveExercise = row.HasExercise })
            .ToList();

        if (actor.Role == UserRole.Student && items.Count > 0)
        {
            var assignmentIds = items.Select(item => item.Id).ToList();
            var submissions = await _context.Submissions.AsNoTracking()
                .Where(item => assignmentIds.Contains(item.AssignmentId) && item.StudentId == actor.Id)
                .OrderByDescending(item => item.AttemptNumber)
                .Select(item => new SubmissionDto(
                    item.Id,
                    item.AssignmentId,
                    item.Assignment.Title,
                    item.StudentId,
                    item.Student.FullName,
                    item.AttemptNumber,
                    item.TextResponse,
                    item.SubmittedAt,
                    item.Status,
                    item.Files.Select(file => new SubmissionFileDto(file.Id, file.FileName, file.FileSize)).ToList(),
                    item.Status == SubmissionStatus.Returned
                        ? item.Grades.Where(grade => grade.IsCurrent)
                            .Select(grade => new SubmissionGradeDto(
                                grade.Id, grade.Score, grade.Feedback, grade.ChangeReason, grade.GradedAt))
                            .SingleOrDefault()
                        : null,
                    item.CreatedAt,
                    item.UpdatedAt))
                .ToListAsync(cancellationToken);

            var latestByAssignment = submissions
                .GroupBy(item => item.AssignmentId)
                .ToDictionary(group => group.Key, group => group.First());
            items = items.Select(item => item with
            {
                CurrentSubmission = latestByAssignment.GetValueOrDefault(item.Id)
            }).ToList();
        }
        else if (actor.Role != UserRole.Student && items.Count > 0)
        {
            var assignmentIds = items.Select(item => item.Id).ToList();
            var submissionStats = await _context.Submissions.AsNoTracking()
                .Where(item => assignmentIds.Contains(item.AssignmentId) && item.Status != SubmissionStatus.NotSubmitted
                    && !_context.Submissions.Any(n => n.AssignmentId == item.AssignmentId && n.StudentId == item.StudentId && n.AttemptNumber > item.AttemptNumber))
                .GroupBy(item => item.AssignmentId)
                .Select(group => new
                {
                    AssignmentId = group.Key,
                    TotalCount = group.Count(),
                    PendingGrading = group.Count(s => s.Status == SubmissionStatus.Submitted)
                })
                .ToListAsync(cancellationToken);

            var statsMap = submissionStats.ToDictionary(s => s.AssignmentId);
            items = items.Select(item =>
            {
                if (statsMap.TryGetValue(item.Id, out var stat))
                {
                    return item with
                    {
                        SubmissionCount = stat.TotalCount,
                        PendingGradingCount = stat.PendingGrading
                    };
                }
                return item with { SubmissionCount = 0, PendingGradingCount = 0 };
            }).ToList();
        }

        return new AssignmentPageDto
        {
            Counts = counts,
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }
}
