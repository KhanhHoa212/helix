using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Courses.Commands.RestoreCourse;

public record RestoreCourseCommand(long Id) : IRequest<bool>, IAuditableCommand
{
    public string AuditAction => "Course.Restored";
    public string AuditEntityType => "Course";
    public string AuditEntityId => Id.ToString();
}
