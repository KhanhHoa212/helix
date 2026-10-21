using Helix.Application.Features.HopeSchool.DTOs;
using MediatR;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolProgramsLookup;

public sealed record GetHopeSchoolProgramsLookupQuery : IRequest<IReadOnlyList<HopeSchoolProgramLookupDto>>;
