using Helix.Application.Features.Sessions.DTOs;
using MediatR;

namespace Helix.Application.Features.Sessions.Commands.CreateSession;

public record CreateSessionCommand(
    long ClassId,
    long MentorId,
    DateOnly SessionDate,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string? MeetingLink,
    string? Notes) : IRequest<SessionDto>;
