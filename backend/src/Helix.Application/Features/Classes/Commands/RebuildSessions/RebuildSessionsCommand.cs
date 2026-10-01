using Helix.Application.Features.Classes.DTOs;
using MediatR;

namespace Helix.Application.Features.Classes.Commands.RebuildSessions;

public record RebuildSessionsCommand(
    long ClassId,
    DateTimeOffset ExpectedClassUpdatedAt,
    string? MeetingLink,
    string? Notes
) : IRequest<RebuildSessionsResult>;
