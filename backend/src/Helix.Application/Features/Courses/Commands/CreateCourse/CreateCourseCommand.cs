using Helix.Application.Features.Courses.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Courses.Commands.CreateCourse;

public record CreateCourseCommand(
    long ProgramId,
    string Name,
    CourseLevel Level,
    string? Goal,
    string? Description
) : IRequest<CourseDto>;
