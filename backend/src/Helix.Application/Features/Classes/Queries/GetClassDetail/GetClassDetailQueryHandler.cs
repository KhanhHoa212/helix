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
            .Include(c => c.Course)
                .ThenInclude(co => co.Program)
            .Include(c => c.Mentor)
            .Include(c => c.Sessions)
            .Include(c => c.Enrollments)
            .FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.Id);
        }

        var sessions = targetClass.Sessions
            .OrderBy(s => s.SessionDate)
            .ThenBy(s => s.StartTime)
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

        MentorSummaryDto? mentor = null;
        if (targetClass.Mentor != null)
        {
            mentor = new MentorSummaryDto(
                targetClass.Mentor.Id,
                targetClass.Mentor.FullName,
                targetClass.Mentor.Email,
                targetClass.Mentor.Phone,
                targetClass.Mentor.AvatarUrl
            );
        }

        var activeEnrollmentsCount = targetClass.Enrollments.Count(e => e.Status == EnrollmentStatus.Active);

        return new ClassDetailDto(
            targetClass.Id,
            targetClass.CourseId,
            targetClass.Course.Name,
            targetClass.Course.ProgramId,
            targetClass.Course.Program.Name,
            targetClass.Name,
            targetClass.Capacity,
            targetClass.Status,
            mentor,
            targetClass.StartDate,
            targetClass.EndDate,
            targetClass.SchedulePattern,
            activeEnrollmentsCount,
            targetClass.CreatedAt,
            targetClass.UpdatedAt,
            sessions,
            targetClass.ScheduleSlots?.Select(s => new ClassScheduleSlotDto(s.DayOfWeek, s.StartTime, s.EndTime)).ToList()
        );
    }
}
