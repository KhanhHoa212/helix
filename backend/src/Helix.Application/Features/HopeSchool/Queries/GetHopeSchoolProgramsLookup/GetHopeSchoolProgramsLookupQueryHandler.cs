using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolProgramsLookup;

public class GetHopeSchoolProgramsLookupQueryHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser) : IRequestHandler<GetHopeSchoolProgramsLookupQuery, IReadOnlyList<HopeSchoolProgramLookupDto>>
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

        return await BuildLookupQuery(context).ToListAsync(cancellationToken);
    }

    public static IQueryable<HopeSchoolProgramLookupDto> BuildLookupQuery(IApplicationDbContext context)
    {
        return context.Programs.AsNoTracking()
            .Where(p => p.Status == ProgramStatus.Active || p.Status == ProgramStatus.Draft)
            .OrderBy(p => p.Name)
            .ThenBy(p => p.Id)
            .Select(p => new HopeSchoolProgramLookupDto(
                p.Id,
                p.Name,
                p.Courses
                    .OrderBy(c => c.Name)
                    .ThenBy(c => c.Id)
                    .Select(c => new HopeSchoolProgramLookupCourseDto(c.Id, c.Name))
                    .ToList()));
    }
}
