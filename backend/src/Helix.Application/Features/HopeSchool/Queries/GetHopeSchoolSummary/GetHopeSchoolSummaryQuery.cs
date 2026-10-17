using Helix.Application.Features.HopeSchool.DTOs;
using MediatR;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolSummary;

public record GetHopeSchoolSummaryQuery : IRequest<HopeSchoolSummaryDto>;
