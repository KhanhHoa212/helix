using Helix.Application.Features.Sessions.DTOs;
using MediatR;

namespace Helix.Application.Features.Sessions.Commands.UpdateSessionTeachingDetails;

public record UpdateSessionTeachingDetailsCommand(
    long SessionId,
    string? MeetingLink,
    string? RecordingLink,
    string? Notes,
    DateTimeOffset ExpectedUpdatedAt,
    string? Title = null) : IRequest<SessionDto>;
