using Helix.Application.Features.Sessions.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Sessions.Commands.ChangeSessionStatus;

public record ChangeSessionStatusCommand(
    long SessionId,
    SessionStatus Status,
    DateTimeOffset ExpectedUpdatedAt) : IRequest<SessionDto>;
