using Helix.Application.Features.Courses.DTOs;
using MediatR;

namespace Helix.Application.Features.Courses.Queries.GetCourseById;

public record GetCourseByIdQuery(long Id) : IRequest<CourseDetailDto>;
