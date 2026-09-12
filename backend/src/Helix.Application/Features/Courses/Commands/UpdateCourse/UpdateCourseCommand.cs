using Helix.Application.Features.Courses.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Courses.Commands.UpdateCourse;

public record UpdateCourseCommand(
    long Id,
    string Name,
    CourseLevel Level,
    string? Goal,
    string? Description,
    CourseStatus Status
) : IRequest<CourseDto>;
