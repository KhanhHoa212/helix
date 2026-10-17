using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Enrollments.DTOs;
using Helix.Application.Features.Dashboard;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Enrollments.Queries.GetClassEnrollments;

public class GetClassEnrollmentsQueryHandler : IRequestHandler<GetClassEnrollmentsQuery, PagedResponse<ClassEnrollmentDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public GetClassEnrollmentsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<PagedResponse<ClassEnrollmentDto>> Handle(GetClassEnrollmentsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Admin && actor.Role != UserRole.Coordinator && actor.Role != UserRole.Mentor)
        {
            throw new ForbiddenAccessException("You do not have permission to view class enrollments.");
        }

        var targetClass = await _context.Classes
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == request.ClassId, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        if (actor.Role == UserRole.Mentor && targetClass.MentorId != actor.Id)
        {
            throw new ForbiddenAccessException("Mentors can only view enrollments for their assigned classes.");
        }

        var query = _context.Enrollments
            .AsNoTracking()
            .Where(e => e.ClassId == request.ClassId);

        if (request.Status.HasValue)
        {
            query = query.Where(e => e.Status == request.Status.Value);
        }

        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var search = request.SearchTerm.Trim().ToLower();
            query = query.Where(e =>
                e.Student.FullName.ToLower().Contains(search) ||
                e.Student.Email.ToLower().Contains(search) ||
                (e.Student.Phone != null && e.Student.Phone.Contains(search)));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var pagedRows = await query
            .OrderBy(e => e.Status == EnrollmentStatus.Active ? 0 : 1)
            .ThenByDescending(e => e.EnrolledAt)
            .ThenBy(e => e.Id)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(e => new
            {
                e.Id,
                e.StudentId,
                StudentName = e.Student.FullName,
                StudentEmail = e.Student.Email,
                StudentPhone = e.Student.Phone,
                StudentStatus = e.Student.Status,
                e.ClassId,
                ClassName = e.Class.Name,
                e.Status,
                e.EnrolledAt,
                e.UnenrolledAt,
                e.TransferredToClassId,
                TransferredToClassName = e.TransferredToClass != null ? e.TransferredToClass.Name : null
            })
            .ToListAsync(cancellationToken);

        var items = new List<ClassEnrollmentDto>();

        if (pagedRows.Count > 0)
        {
            var studentIds = pagedRows.Select(r => r.StudentId).Distinct().ToList();

            var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
            var localNow = now.ToOffset(TimeSpan.FromHours(7));
            var classIds = _context.Classes.AsNoTracking().Where(c => c.Id == request.ClassId).Select(c => c.Id);
            // Reuse Monitoring's enrollment intervals, ended-session boundary and retained evidence rules.
            var attendanceList = await LearningMonitoringQueries.Attendance(_context, classIds,
                    DateOnly.MinValue, DateOnly.FromDateTime(localNow.DateTime), TimeOnly.FromDateTime(localNow.DateTime))
                .Where(a => studentIds.Contains(a.StudentId))
                .GroupBy(a => a.StudentId)
                .Select(g => new
                {
                    StudentId = g.Key,
                    TotalRecorded = g.Count(a => a.Status.HasValue),
                    Attended = g.Count(a => a.Status == AttendanceStatus.Present || a.Status == AttendanceStatus.Late),
                    Unrecorded = g.Count(a => !a.Status.HasValue),
                    Legacy = g.Count(a => a.HasLegacyRecord)
                })
                .ToListAsync(cancellationToken);
            var attendanceStats = attendanceList.ToDictionary(x => x.StudentId);

            // Include not-yet-due work, but never classify it as missing. Each student has their own denominator.
            var assignmentList = await LearningMonitoringQueries.Assignments(_context, classIds,
                    DateTimeOffset.MinValue, DateTimeOffset.MaxValue)
                .Where(a => studentIds.Contains(a.StudentId))
                .GroupBy(a => a.StudentId)
                .Select(g => new
                {
                    StudentId = g.Key,
                    Eligible = g.Count(),
                    Submitted = g.Count(a => !a.Missing),
                    Missing = g.Count(a => a.Missing && a.Deadline <= now),
                    Upcoming = g.Count(a => a.Missing && a.Deadline > now),
                    Returned = g.Count(a => a.Returned),
                    AverageScore = g.Average(a => a.ReturnedScorePercent)
                })
                .ToListAsync(cancellationToken);
            var assignmentStats = assignmentList.ToDictionary(x => x.StudentId);

            foreach (var row in pagedRows)
            {
                var att = attendanceStats.GetValueOrDefault(row.StudentId);
                var assignment = assignmentStats.GetValueOrDefault(row.StudentId);

                items.Add(new ClassEnrollmentDto(
                    row.Id,
                    row.StudentId,
                    row.StudentName,
                    row.StudentEmail,
                    row.StudentPhone,
                    row.StudentStatus,
                    row.ClassId,
                    row.ClassName,
                    row.Status,
                    row.EnrolledAt,
                    row.UnenrolledAt,
                    row.TransferredToClassId,
                    row.TransferredToClassName,
                    AttendedSessionsCount: att?.Attended ?? 0,
                    TotalRecordedSessionsCount: att?.TotalRecorded ?? 0,
                    SubmittedAssignmentsCount: assignment?.Submitted ?? 0,
                    TotalClassAssignmentsCount: assignment?.Eligible ?? 0,
                    AverageScore: assignment?.AverageScore is decimal score ? Math.Round(score, 1) : null,
                    UnrecordedSessionsCount: att?.Unrecorded ?? 0,
                    LegacyAttendanceRecordsCount: att?.Legacy ?? 0,
                    MissingAssignmentsCount: assignment?.Missing ?? 0,
                    UpcomingAssignmentsCount: assignment?.Upcoming ?? 0,
                    ReturnedAssignmentsCount: assignment?.Returned ?? 0
                ));
            }
        }

        return new PagedResponse<ClassEnrollmentDto>
        {
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }
}
