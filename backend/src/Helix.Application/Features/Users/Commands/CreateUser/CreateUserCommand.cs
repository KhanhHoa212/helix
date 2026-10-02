using Helix.Application.Common.Security;
using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Users.Commands.CreateUser;

public record CreateUserCommand(
    string FullName,
    string Email,
    string? Password,
    UserRole Role,
    string? Phone = null
) : IRequest<UserDto>, IAuditableCommand
{
    public string AuditAction => "User.Created";

    public string? AuditEntityType => "User";

    // The id is assigned by the handler after this command runs; initial values
    // identify the row instead (one per line — the audit UI preserves line breaks).
    // Never log the password.
    public string? AuditDetails =>
        $"Email: {Email}\nRole: {Role}\nPhone: {(string.IsNullOrWhiteSpace(Phone) ? "-" : Phone.Trim())}\nStatus: {(string.IsNullOrWhiteSpace(Password) ? "Pending" : "Active")}";
}
