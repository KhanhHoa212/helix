using MediatR;

namespace Helix.Application.Features.SkillAreas.Queries.GetSkillAreas;

public record GetSkillAreasQuery : IRequest<IReadOnlyList<SkillAreaDto>>;

public record SkillAreaDto(int Id, string Name);
