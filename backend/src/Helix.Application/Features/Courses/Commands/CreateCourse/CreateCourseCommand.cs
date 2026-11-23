using Helix.Application.Common.Security;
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
) : IRequest<CourseDto>, IAuditableCommand
{
    public string AuditAction => "Course.Created";
    public string AuditEntityType => "Course";
    public string? AuditEntityId => null;
    public string AuditDetails => $"Program #{ProgramId}\nName: {Name}\nLevel: {Level}";
}
