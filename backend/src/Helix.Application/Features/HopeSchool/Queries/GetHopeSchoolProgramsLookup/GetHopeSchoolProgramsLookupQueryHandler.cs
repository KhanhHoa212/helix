using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.HopeSchool.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolProgramsLookup;

public class GetHopeSchoolProgramsLookupQueryHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser,
    IDateTimeService clock) : IRequestHandler<GetHopeSchoolProgramsLookupQuery, IReadOnlyList<HopeSchoolProgramLookupDto>>
{
    public async Task<IReadOnlyList<HopeSchoolProgramLookupDto>> Handle(
        GetHopeSchoolProgramsLookupQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);

        if (actor.Role != UserRole.HopeSchoolRepresentative
            && actor.Role != UserRole.Coordinator
            && actor.Role != UserRole.Admin)
        {
            throw new ForbiddenAccessException("Only Hope School Representatives, Coordinators, or Admins can access program lookups.", "HOPE_WORKSPACE_FORBIDDEN");
        }

        var (today, _) = AcademicDeliveryPolicy.LocalTime(clock.UtcNow);
        return await BuildLookupQuery(context, today).ToListAsync(cancellationToken);
    }

    public static IQueryable<HopeSchoolProgramLookupDto> BuildLookupQuery(IApplicationDbContext context, DateOnly? today = null)
    {
        var currentDate = today ?? DateOnly.FromDateTime(DateTime.UtcNow);
        return context.Programs.AsNoTracking()
            // Hope School may only import into published programs; drafts are never offered.
            .Where(p => p.Status == ProgramStatus.Active)
            .OrderBy(p => p.Name)
            .ThenBy(p => p.Id)
            .Select(p => new HopeSchoolProgramLookupDto(
                p.Id,
                p.Name,
                p.Courses
                    .Where(c => c.Status != CourseStatus.Archived)
                    .OrderBy(c => c.Name)
                    .ThenBy(c => c.Id)
                    .Select(c => new HopeSchoolProgramLookupCourseDto(
                        c.Id,
                        c.Name,
                        c.Classes
                            .Where(cl => (cl.Status == ClassStatus.Upcoming || cl.Status == ClassStatus.InProgress)
                                      && (cl.EndDate == null || cl.EndDate >= currentDate))
                            .OrderBy(cl => cl.Name)
                            .ThenBy(cl => cl.Id)
                            .Select(cl => new HopeSchoolProgramLookupClassDto(
                                cl.Id,
                                cl.Name,
                                cl.Capacity,
                                cl.Enrollments.Count(e => e.Status == EnrollmentStatus.Active),
                                cl.Status,
                                cl.StartDate,
                                cl.EndDate))
                            .ToList()))
                    .ToList()));
    }
}
