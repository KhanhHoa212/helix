using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Queries.GetClassLookup;

public class GetClassLookupQueryHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser,
    IDateTimeService clock)
    : IRequestHandler<GetClassLookupQuery, IReadOnlyList<ClassLookupProgramDto>>
{
    public async Task<IReadOnlyList<ClassLookupProgramDto>> Handle(
        GetClassLookupQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        if (actor.Role is not (UserRole.Admin or UserRole.Coordinator))
        {
            throw new ForbiddenAccessException(
                "Only Administrators and Coordinators can access the class admission lookup.",
                "CLASS_LOOKUP_FORBIDDEN");
        }

        var (today, _) = AcademicDeliveryPolicy.LocalTime(clock.UtcNow);

        return await context.Programs
            .AsNoTracking()
            .Where(program => program.Status == ProgramStatus.Active || program.Status == ProgramStatus.Draft)
            .OrderBy(program => program.Name)
            .ThenBy(program => program.Id)
            .Select(program => new ClassLookupProgramDto(
                program.Id,
                program.Name,
                program.Courses
                    .Where(course => course.Status != CourseStatus.Archived)
                    .OrderBy(course => course.Name)
                    .ThenBy(course => course.Id)
                    .Select(course => new ClassLookupCourseDto(
                        course.Id,
                        course.Name,
                        course.Classes
                            .Where(classEntity =>
                                (classEntity.Status == ClassStatus.Upcoming
                                 || classEntity.Status == ClassStatus.InProgress)
                                && (classEntity.EndDate == null || classEntity.EndDate >= today))
                            .OrderBy(classEntity => classEntity.Name)
                            .ThenBy(classEntity => classEntity.Id)
                            .Select(classEntity => new ClassLookupClassDto(
                                classEntity.Id,
                                classEntity.Name,
                                "CLS-" + classEntity.Id,
                                classEntity.Capacity,
                                classEntity.Enrollments.Count(enrollment =>
                                    enrollment.Status == EnrollmentStatus.Active),
                                classEntity.Status,
                                classEntity.StartDate,
                                classEntity.EndDate))
                            .ToList()))
                    .ToList(),
                program.Status))
            .ToListAsync(cancellationToken);
    }
}
