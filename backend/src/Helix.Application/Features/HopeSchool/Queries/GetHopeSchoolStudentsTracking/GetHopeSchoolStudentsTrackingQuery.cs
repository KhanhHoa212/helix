using Helix.Application.Common.Responses;
using Helix.Application.Features.HopeSchool.DTOs;
using MediatR;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentsTracking;

public record GetHopeSchoolStudentsTrackingQuery(
    string? SearchTerm = null,
    string? PlacementStatus = null,
    long? ProgramId = null,
    long? CourseId = null,
    int PageNumber = 1,
    int PageSize = 20) : IRequest<PagedResponse<HopeSchoolStudentTrackingDto>>;
