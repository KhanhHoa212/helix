using Helix.Application.Features.Classes.DTOs;
using MediatR;

namespace Helix.Application.Features.Classes.Commands.GenerateSessions;

public record GenerateSessionsCommand(
    long ClassId,
    DateOnly StartDate,
    DateOnly EndDate,
    List<DayOfWeek> DaysOfWeek,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string? MeetingLink = null,
    string? Notes = null
) : IRequest<IReadOnlyList<SessionSummaryDto>>;
