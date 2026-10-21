using Helix.Application.Common.Security;
using Helix.Application.Features.Users.DTOs;
using MediatR;

namespace Helix.Application.Features.Users.Commands.BulkImportUsers;

/// <summary>
/// Creates student accounts from a validated import batch.
/// Each row becomes a User with Role = Student, Status = Pending,
/// no password, and an activation token emailed to the student.
/// Retrying with the same <see cref="ClientRequestId"/> and payload
/// returns the stored result instead of creating duplicates.
/// </summary>
public record BulkImportUsersCommand(
    Guid ClientRequestId,
    List<BulkImportUserRow> Rows,
    string? FileName = null
) : IRequest<BulkImportResultDto>, IAuditableCommand
{
    public string AuditAction => "User.BulkImported";
    public string? AuditEntityType => "User";
    public string? AuditDetails => $"Accounts: {Rows.Count} student accounts added";
}

/// <summary>
/// A single validated row ready for account creation.
/// </summary>
public record BulkImportUserRow(string FullName, string Email, string? Phone);
