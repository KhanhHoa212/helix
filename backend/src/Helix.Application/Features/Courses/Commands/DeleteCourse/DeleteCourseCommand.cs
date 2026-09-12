using MediatR;

namespace Helix.Application.Features.Courses.Commands.DeleteCourse;

public record DeleteCourseCommand(long Id) : IRequest<bool>;
