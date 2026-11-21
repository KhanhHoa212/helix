using Helix.Application.Common.Security;
using Helix.Application.Features.Users.DTOs;
using MediatR;

namespace Helix.Application.Features.Users.Commands.BulkImportUsers;

/// <summary>
/// Creates student accounts from a validated import batch.
/// Each row becomes a User with Role = Student, Status = Pending,
/// no password, and an activation token emailed to the student.
/// <see cref="ClassId"/> is required (enforced by the validator): all created
/// students are enrolled into that class in the same atomic transaction.
/// Retrying with the same <see cref="ClientRequestId"/> and payload
/// returns the stored result instead of creating duplicates.
/// </summary>
public record BulkImportUsersCommand(
    Guid ClientRequestId,
    List<BulkImportUserRow> Rows,
    string? FileName = null,
    long? ClassId = null
) : IRequest<BulkImportResultDto>, IAuditableCommand
{
    public string AuditAction => "User.BulkImported";
    // Not "User": the entity id is the BulkImportRequest id, and audit queries resolve numeric
    // "User" ids to account names, which would show an unrelated person.
    public string? AuditEntityType => "BulkImportRequest";
    public string? AuditDetails => $"Accounts: {Rows.Count} student accounts added";
}

/// <summary>
/// A single validated row ready for account creation.
/// </summary>
public record BulkImportUserRow(string FullName, string Email, string? Phone);
