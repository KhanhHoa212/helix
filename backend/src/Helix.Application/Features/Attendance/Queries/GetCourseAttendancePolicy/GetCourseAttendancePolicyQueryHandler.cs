using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Attendance.Queries.GetCourseAttendancePolicy;

public sealed class GetCourseAttendancePolicyQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<GetCourseAttendancePolicyQuery, CourseAttendancePolicyDto>
{
    public async Task<CourseAttendancePolicyDto> Handle(GetCourseAttendancePolicyQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        var course = await AttendancePolicyAccess.GetCourseAsync(context, actor, request.CourseId, false, cancellationToken);
        var policy = await context.CourseAttendancePolicies.AsNoTracking()
            .SingleOrDefaultAsync(item => item.CourseId == course.Id, cancellationToken);
        return new(course.Id, course.Name, policy?.MaxAbsences, policy?.UpdatedAt);
    }
}
