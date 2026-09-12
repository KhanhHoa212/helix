using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.GenerateSessions;

public class GenerateSessionsCommandHandler : IRequestHandler<GenerateSessionsCommand, IReadOnlyList<SessionSummaryDto>>
{
    private readonly IApplicationDbContext _context;

    public GenerateSessionsCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<IReadOnlyList<SessionSummaryDto>> Handle(GenerateSessionsCommand request, CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
            .FirstOrDefaultAsync(c => c.Id == request.ClassId, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        var newSessions = new List<Session>();
        var currentDate = request.StartDate;

        while (currentDate <= request.EndDate)
        {
            if (request.DaysOfWeek.Contains(currentDate.DayOfWeek))
            {
                var session = new Session
                {
                    ClassId = request.ClassId,
                    SessionDate = currentDate,
                    StartTime = request.StartTime,
                    EndTime = request.EndTime,
                    Status = SessionStatus.Upcoming,
                    MeetingLink = request.MeetingLink?.Trim(),
                    Notes = request.Notes?.Trim()
                };

                newSessions.Add(session);
            }

            currentDate = currentDate.AddDays(1);
        }

        if (newSessions.Count > 0)
        {
            _context.Sessions.AddRange(newSessions);
            await _context.SaveChangesAsync(cancellationToken);
        }

        return newSessions
            .Select(s => new SessionSummaryDto(
                s.Id,
                s.ClassId,
                s.SessionDate,
                s.StartTime,
                s.EndTime,
                s.Status,
                s.MeetingLink,
                s.RecordingLink,
                s.Notes
            ))
            .ToList();
    }
}
