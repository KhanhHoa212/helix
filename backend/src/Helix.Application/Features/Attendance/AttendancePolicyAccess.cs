using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Attendance;

internal static class AttendancePolicyAccess
{
    public static async Task<Course> GetCourseAsync(IApplicationDbContext context, AuthenticatedActor actor,
        long courseId, bool writing, CancellationToken cancellationToken)
    {
        var manager = actor.Role is UserRole.Coordinator or UserRole.Admin;
        if (!manager && (writing || actor.Role != UserRole.Mentor))
            throw new ForbiddenAccessException("Only a Coordinator or Admin can manage course attendance limits.");
        if (!manager && !await context.Classes.AnyAsync(item => item.CourseId == courseId
                && item.MentorId == actor.Id, cancellationToken))
            throw new ForbiddenAccessException("The course is outside the mentor's assigned classes.");
        var course = await context.Courses.AsNoTracking().SingleOrDefaultAsync(item => item.Id == courseId, cancellationToken)
            ?? throw new NotFoundException(nameof(Course), courseId);
        if (writing && course.Status == CourseStatus.Archived)
            throw new ConflictException("Restore the course before changing its attendance limit.");
        return course;
    }
}
