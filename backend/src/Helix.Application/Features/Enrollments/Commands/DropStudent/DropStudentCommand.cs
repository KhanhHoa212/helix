using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Enrollments.Commands.DropStudent;

/// <summary>
/// Removes a student from a class (BR-12): the enrollment becomes Dropped with an
/// unenrollment time, while attendance, submissions and grades are kept as history.
/// </summary>
public record DropStudentCommand(long StudentId, long ClassId, string? Reason = null)
    : IRequest<Unit>, IAuditableCommand
{
    public string AuditAction => "Enrollment.Dropped";
    public string AuditEntityType => "Class";
    public string AuditEntityId => ClassId.ToString();
    public string AuditDetails => string.IsNullOrWhiteSpace(Reason)
        ? $"Student #{StudentId} removed from class #{ClassId}."
        : $"Student #{StudentId} removed from class #{ClassId}.\nReason: {Reason.Trim()}";
}
