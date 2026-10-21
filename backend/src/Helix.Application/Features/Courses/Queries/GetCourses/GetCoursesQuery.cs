using Helix.Application.Common.Responses;
using Helix.Application.Features.Courses.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Courses.Queries.GetCourses;

public record GetCoursesQuery(
    long? ProgramId = null,
    CourseLevel? Level = null,
    CourseStatus? Status = null,
    string? SearchTerm = null,
    int PageNumber = 1,
    int PageSize = 20
) : IRequest<PagedResponse<CourseDto>>;
