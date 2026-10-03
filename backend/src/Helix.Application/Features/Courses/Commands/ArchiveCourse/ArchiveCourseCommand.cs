using MediatR;

namespace Helix.Application.Features.Courses.Commands.ArchiveCourse;

public record ArchiveCourseCommand(long Id) : IRequest<bool>;
