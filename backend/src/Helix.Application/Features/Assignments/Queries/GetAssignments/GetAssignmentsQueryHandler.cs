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

public class GetAssignmentsQueryHandler : IRequestHandler<GetAssignmentsQuery, PagedResponse<AssignmentDto>>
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

    public async Task<PagedResponse<AssignmentDto>> Handle(GetAssignmentsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var query = _context.Assignments.AsNoTracking();
        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));

        query = actor.Role switch
        {
            UserRole.Mentor => query.Where(item => item.Class.MentorId == actor.Id),
            UserRole.Student => query.Where(item =>
                item.Status != AssignmentStatus.Draft
                && item.Class.Enrollments.Any(enrollment =>
                    enrollment.StudentId == actor.Id && enrollment.Status == EnrollmentStatus.Active)),
            _ => throw new ForbiddenAccessException("Only mentors and students may list assignments.")
        };

        if (request.ClassId.HasValue)
        {
            query = query.Where(item => item.ClassId == request.ClassId.Value);
        }
        if (request.AssignmentId.HasValue)
        {
            query = query.Where(item => item.Id == request.AssignmentId.Value);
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

        var totalCount = await query.CountAsync(cancellationToken);
        var rows = await query
            .OrderBy(item => item.Deadline)
            .ThenBy(item => item.Id)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(item => new { Assignment = item, ClassName = item.Class.Name, SkillName = item.SkillArea.Name, HasExercise = item.Exercise != null })
            .ToListAsync(cancellationToken);
        var items = rows
            .Select(row => AssignmentMapping.ToDto(row.Assignment, row.ClassName, row.SkillName, now) with { HasInteractiveExercise = row.HasExercise })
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

        return new PagedResponse<AssignmentDto>
        {
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }
}
