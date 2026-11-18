using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolFilterOptions;

public class GetHopeSchoolFilterOptionsQueryHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser) : IRequestHandler<GetHopeSchoolFilterOptionsQuery, IReadOnlyList<HopeSchoolFilterProgramDto>>
{
    public async Task<IReadOnlyList<HopeSchoolFilterProgramDto>> Handle(
        GetHopeSchoolFilterOptionsQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);

        if (actor.Role != UserRole.HopeSchoolRepresentative
            && actor.Role != UserRole.Coordinator
            && actor.Role != UserRole.Admin)
        {
            throw new ForbiddenAccessException("Only Hope School Representatives, Coordinators, or Admins can access program filters.", "HOPE_WORKSPACE_FORBIDDEN");
        }

        return await BuildQuery(context).ToListAsync(cancellationToken);
    }

    public static IQueryable<HopeSchoolFilterProgramDto> BuildQuery(IApplicationDbContext context)
    {
        // Active first, then Completed; alphabetical inside each group. Bounded option list.
        return context.Programs.AsNoTracking()
            .Where(p => p.Status == ProgramStatus.Active || p.Status == ProgramStatus.Completed)
            .OrderBy(p => p.Status == ProgramStatus.Active ? 0 : 1)
            .ThenBy(p => p.Name)
            .ThenBy(p => p.Id)
            .Select(p => new HopeSchoolFilterProgramDto(
                p.Id,
                p.Name,
                p.Status.ToString(),
                p.Courses
                    .OrderBy(c => c.Name)
                    .ThenBy(c => c.Id)
                    .Select(c => new HopeSchoolFilterCourseDto(c.Id, c.Name))
                    .ToList()));
    }
}
