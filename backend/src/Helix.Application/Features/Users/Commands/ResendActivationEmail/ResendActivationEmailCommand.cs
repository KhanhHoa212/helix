using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Users.Commands.ResendActivationEmail;

/// <summary>
/// Generates a new activation token and resends the activation email to a pending user.
/// Old token is replaced and expires after 72 hours (BR-03).
/// </summary>
public record ResendActivationEmailCommand(long UserId) : IRequest<ResendActivationEmailResultDto>, IAuditableCommand
{
    public string AuditAction => "User.ActivationResent";
    public string? AuditEntityType => "User";
    public string? AuditDetails => $"Resend activation for user #{UserId}";
}

public record ResendActivationEmailResultDto(
    long UserId,
    string Email,
    DateTimeOffset ActivationTokenExpiresAt,
    bool EmailSent
);
