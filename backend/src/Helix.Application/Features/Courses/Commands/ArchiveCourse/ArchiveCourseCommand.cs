using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Courses.Commands.ArchiveCourse;

public record ArchiveCourseCommand(long Id) : IRequest<bool>, IAuditableCommand
{
    public string AuditAction => "Course.Archived";
    public string AuditEntityType => "Course";
    public string AuditEntityId => Id.ToString();
}
