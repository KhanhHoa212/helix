using Helix.Application.Contracts.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.SkillAreas.Queries.GetSkillAreas;

public class GetSkillAreasQueryHandler : IRequestHandler<GetSkillAreasQuery, IReadOnlyList<SkillAreaDto>>
{
    private readonly IApplicationDbContext _context;

    public GetSkillAreasQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<IReadOnlyList<SkillAreaDto>> Handle(
        GetSkillAreasQuery request,
        CancellationToken cancellationToken)
    {
        return await _context.SkillAreas
            .AsNoTracking()
            .OrderBy(x => x.Name)
            .Select(x => new SkillAreaDto(x.Id, x.Name))
            .ToListAsync(cancellationToken);
    }
}
