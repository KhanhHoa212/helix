using MediatR;

namespace Helix.Application.Features.Courses.Commands.RestoreCourse;

public record RestoreCourseCommand(long Id) : IRequest<bool>;
