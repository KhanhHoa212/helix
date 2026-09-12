using Helix.Application.Features.Sessions.DTOs;
using MediatR;

namespace Helix.Application.Features.Sessions.Commands.UpdateSessionSchedule;

public record UpdateSessionScheduleCommand(
    long SessionId,
    long MentorId,
    DateOnly SessionDate,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string? MeetingLink,
    DateTimeOffset ExpectedUpdatedAt) : IRequest<SessionDto>;
