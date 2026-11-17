using Helix.Application.Features.HopeSchool.DTOs;
using MediatR;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolFilterOptions;

public sealed record GetHopeSchoolFilterOptionsQuery : IRequest<IReadOnlyList<HopeSchoolFilterProgramDto>>;
