using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Courses.Commands.DeleteCourse;

public record DeleteCourseCommand(long Id) : IRequest<bool>, IAuditableCommand
{
    public string AuditAction => "Course.Deleted";
    public string AuditEntityType => "Course";
    public string AuditEntityId => Id.ToString();
}
