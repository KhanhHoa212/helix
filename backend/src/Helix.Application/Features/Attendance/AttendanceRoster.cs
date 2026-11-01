using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Attendance;

internal static class AttendanceRoster
{
    public static bool Includes(Enrollment enrollment, DateTimeOffset sessionStart) =>
        enrollment.EnrolledAt <= sessionStart
        && (enrollment.Status != EnrollmentStatus.Transferred || enrollment.UnenrolledAt > sessionStart);

    public static IQueryable<User> ForSession(IApplicationDbContext context, long sessionId,
        long classId, DateOnly date, TimeOnly startTime)
    {
        var start = AttendanceWindow.StartsAt(date, startTime);
        // Self-withdrawal does not erase the student's attendance obligation.
        // A real pre-course transfer, unlike dropping out, ends that membership.
        // Existing attendance remains visible even for legacy enrollment data.
        return context.Users.AsNoTracking().Where(student =>
            context.Enrollments.Any(enrollment => enrollment.StudentId == student.Id
                && enrollment.ClassId == classId && enrollment.EnrolledAt <= start
                && (enrollment.Status != EnrollmentStatus.Transferred
                    || enrollment.UnenrolledAt > start))
            || context.AttendanceRecords.Any(record => record.SessionId == sessionId
                && record.StudentId == student.Id && record.ConfirmationState != AttendanceConfirmationState.Voided));
    }
}
