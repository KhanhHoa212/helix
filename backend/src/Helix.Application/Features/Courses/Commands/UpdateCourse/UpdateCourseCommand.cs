using Helix.Application.Common.Security;
using Helix.Application.Features.Courses.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Courses.Commands.UpdateCourse;

public record UpdateCourseCommand(
    long Id,
    string Name,
    CourseLevel Level,
    string? Goal,
    string? Description
) : IRequest<CourseDto>, IAuditableCommand
{
    public string AuditAction => "Course.Updated";
    public string AuditEntityType => "Course";
    public string AuditEntityId => Id.ToString();
    public string AuditDetails => $"Name: {Name}\nLevel: {Level}";
}
