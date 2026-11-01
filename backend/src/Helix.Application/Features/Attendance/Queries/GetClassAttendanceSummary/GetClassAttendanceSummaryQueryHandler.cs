using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Attendance.Queries.GetClassAttendanceSummary;

public sealed class GetClassAttendanceSummaryQueryHandler(IApplicationDbContext context,
    ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetClassAttendanceSummaryQuery, ClassAttendanceSummaryDto>
{
    public async Task<ClassAttendanceSummaryDto> Handle(GetClassAttendanceSummaryQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        var classItem = await context.Classes.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == request.ClassId, cancellationToken)
            ?? throw new NotFoundException(nameof(Class), request.ClassId);
        if (actor.Role is not (UserRole.Admin or UserRole.Coordinator)
            && !(actor.Role == UserRole.Mentor && classItem.MentorId == actor.Id))
            throw new ForbiddenAccessException("Attendance summary is outside the user's assigned classes.");

        var course = await context.Courses.AsNoTracking().SingleAsync(item => item.Id == classItem.CourseId, cancellationToken);
        var policy = await context.CourseAttendancePolicies.AsNoTracking()
            .SingleOrDefaultAsync(item => item.CourseId == course.Id, cancellationToken);
        var roster = context.Users.AsNoTracking().Where(student =>
            context.Enrollments.Any(enrollment => enrollment.ClassId == request.ClassId && enrollment.StudentId == student.Id)
            || context.AttendanceRecords.Any(record => record.StudentId == student.Id
                && context.Sessions.Any(session => session.Id == record.SessionId && session.ClassId == request.ClassId)));
        var total = await roster.CountAsync(cancellationToken);
        var students = await roster.OrderBy(student => student.FullName).ThenBy(student => student.Id)
            .Skip((request.PageNumber - 1) * request.PageSize).Take(request.PageSize)
            .Select(student => new { student.Id, student.FullName }).ToListAsync(cancellationToken);
        var ids = students.Select(student => student.Id).ToArray();
        var utcNow = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        var localNow = utcNow.ToOffset(TimeSpan.FromHours(7));
        var today = DateOnly.FromDateTime(localNow.DateTime);
        var time = TimeOnly.FromDateTime(localNow.DateTime);
        var sessions = await context.Sessions.AsNoTracking().Where(session => session.ClassId == request.ClassId
            && session.Status != SessionStatus.Cancelled && (session.SessionDate < today
                || session.SessionDate == today && session.EndTime <= time))
            .Select(session => new { session.Id, session.SessionDate, session.StartTime }).ToListAsync(cancellationToken);
        var sessionIds = sessions.Select(session => session.Id).ToArray();
        var enrollments = await context.Enrollments.AsNoTracking().Where(enrollment => enrollment.ClassId == request.ClassId
            && ids.Contains(enrollment.StudentId)).ToListAsync(cancellationToken);
        var records = await context.AttendanceRecords.AsNoTracking().Where(record => ids.Contains(record.StudentId)
            && sessionIds.Contains(record.SessionId)).ToListAsync(cancellationToken);
        var enrollmentLookup = enrollments.ToLookup(enrollment => enrollment.StudentId);
        var recordLookup = records.ToLookup(record => record.StudentId);
        var items = students.Select(student =>
        {
            var retained = recordLookup[student.Id].ToDictionary(record => record.SessionId);
            var decisions = retained.Where(pair => pair.Value.ConfirmationState == AttendanceConfirmationState.Confirmed)
                .ToDictionary(pair => pair.Key, pair => pair.Value);
            var eligible = sessions.Count(session => retained.TryGetValue(session.Id, out var history) && history.ConfirmationState != AttendanceConfirmationState.Voided
                || enrollmentLookup[student.Id].Any(enrollment =>
                    AttendanceRoster.Includes(enrollment, AttendanceWindow.StartsAt(session.SessionDate, session.StartTime))));
            var present = decisions.Values.Count(record => record.Status == AttendanceStatus.Present);
            var absent = decisions.Values.Count(record => record.Status == AttendanceStatus.Absent);
            var legacy = decisions.Count - present - absent;
            var warning = decisions.Count == 0 ? "NoConfirmedData"
                : policy?.MaxAbsences is not int limit ? "NotConfigured"
                : absent > limit ? "Exceeded" : limit > 0 && absent == limit ? "AtLimit" : "WithinLimit";
            return new StudentAttendanceSummaryDto(student.Id, student.FullName, present, absent,
                eligible - decisions.Count, legacy, eligible, warning)
                { NeedsReviewCount = retained.Values.Count(record => record.ConfirmationState == AttendanceConfirmationState.NeedsReview) };
        }).ToList();
        return new(classItem.Id, classItem.Name, new(course.Id, course.Name, policy?.MaxAbsences, policy?.UpdatedAt),
            new PagedResponse<StudentAttendanceSummaryDto>
            { Items = items, TotalCount = total, PageNumber = request.PageNumber, PageSize = request.PageSize });
    }
}
