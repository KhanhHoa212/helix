using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Queries.GetClassDetail;

public class GetClassDetailQueryHandler : IRequestHandler<GetClassDetailQuery, ClassDetailDto>
{
    private readonly IApplicationDbContext _context;

    public GetClassDetailQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<ClassDetailDto> Handle(GetClassDetailQuery request, CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
            .AsNoTracking()
            .Where(c => c.Id == request.Id)
            .Select(c => new ClassDetailDto(
                c.Id,
                c.CourseId,
                c.Course.Name,
                c.Course.ProgramId,
                c.Course.Program.Name,
                c.Name,
                c.Capacity,
                c.Status,
                c.Mentor == null
                    ? null
                    : new MentorSummaryDto(
                        c.Mentor.Id,
                        c.Mentor.FullName,
                        c.Mentor.Email,
                        c.Mentor.Phone,
                        c.Mentor.AvatarUrl),
                c.StartDate,
                c.EndDate,
                c.SchedulePattern,
                c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active),
                c.Sessions.Count,
                c.Sessions.Count(s => s.Status == SessionStatus.Upcoming),
                c.Sessions.Count(s => s.Status == SessionStatus.Done),
                c.CreatedAt,
                c.UpdatedAt,
                c.Sessions
                    .Where(s => s.Status == SessionStatus.Upcoming)
                    .OrderBy(s => s.SessionDate)
                    .ThenBy(s => s.StartTime)
                    .Take(3)
                    .Select(s => new SessionSummaryDto(
                        s.Id,
                        s.ClassId,
                        s.SessionDate,
                        s.StartTime,
                        s.EndTime,
                        s.Status,
                        s.MeetingLink,
                        s.RecordingLink,
                        s.Notes))
                    .ToList(),
                c.ScheduleSlots == null
                    ? null
                    : c.ScheduleSlots
                        .Select(s => new ClassScheduleSlotDto(s.DayOfWeek, s.StartTime, s.EndTime))
                        .ToList()))
            .FirstOrDefaultAsync(cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.Id);
        }

        return targetClass;
    }
}
