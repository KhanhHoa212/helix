using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Attendance.Commands.SetCourseAttendancePolicy;

public sealed class SetCourseAttendancePolicyCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<SetCourseAttendancePolicyCommand, CourseAttendancePolicyDto>
{
    public async Task<CourseAttendancePolicyDto> Handle(SetCourseAttendancePolicyCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        var course = await AttendancePolicyAccess.GetCourseAsync(context, actor, request.CourseId, true, cancellationToken);
        var policy = await context.CourseAttendancePolicies
            .SingleOrDefaultAsync(item => item.CourseId == course.Id, cancellationToken);
        if (policy?.UpdatedAt != request.ExpectedUpdatedAt)
            throw new ConflictException("The course attendance limit changed. Reload before saving.");
        if (policy is null)
        {
            policy = new CourseAttendancePolicy { CourseId = course.Id };
            context.CourseAttendancePolicies.Add(policy);
        }
        policy.MaxAbsences = request.MaxAbsences;
        policy.UpdatedBy = actor.Id;
        try
        {
            await context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The course attendance limit changed. Reload before saving.", exception);
        }
        return new(course.Id, course.Name, policy.MaxAbsences, policy.UpdatedAt);
    }
}
