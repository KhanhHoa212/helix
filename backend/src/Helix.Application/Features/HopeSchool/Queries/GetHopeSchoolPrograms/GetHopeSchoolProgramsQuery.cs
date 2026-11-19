using Helix.Application.Common.Responses;
using Helix.Application.Features.HopeSchool.DTOs;
using MediatR;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolPrograms;

public record GetHopeSchoolProgramsQuery(
    string? SearchTerm = null,
    string? Status = null,
    bool? HasEnrolledStudents = null,
    string? SortBy = null,
    int PageNumber = 1,
    int PageSize = 10) : IRequest<PagedResponse<HopeSchoolProgramDto>>;
