using Helix.Application.Common.Security;
using Helix.Application.Features.Enrollments.DTOs;
using MediatR;

namespace Helix.Application.Features.Enrollments.Commands.EnrollBatchStudents;

public record EnrollBatchStudentsCommand(
    long BatchId,
    long ClassId,
    IReadOnlyList<long>? StudentUserIds = null,
    string? ExpectedPreviewVersion = null
) : IRequest<BatchEnrollmentResultDto>, IAuditableCommand
{
    public string AuditAction => "StudentImport.EnrolledToClass";
    public string AuditEntityType => "Class";
    public string AuditEntityId => ClassId.ToString();
}
