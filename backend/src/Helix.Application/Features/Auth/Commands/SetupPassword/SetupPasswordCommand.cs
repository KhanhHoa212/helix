using MediatR;

namespace Helix.Application.Features.Auth.Commands.SetupPassword;

/// <summary>
/// Sets the password for a bulk-imported student account using a one-time
/// activation token. On success the account transitions from Pending to Active.
/// BR-03: single-use token, 72-hour expiry.
/// </summary>
public record SetupPasswordCommand(string Token, string Password) : IRequest<SetupPasswordResult>;

public record SetupPasswordResult(bool Success, string Message);
