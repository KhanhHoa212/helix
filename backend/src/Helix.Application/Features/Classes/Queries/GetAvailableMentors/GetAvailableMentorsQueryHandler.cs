using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Queries.GetAvailableMentors;

public class GetAvailableMentorsQueryHandler : IRequestHandler<GetAvailableMentorsQuery, IReadOnlyList<AvailableMentorDto>>
{
    private readonly IApplicationDbContext _context;

    public GetAvailableMentorsQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<IReadOnlyList<AvailableMentorDto>> Handle(
        GetAvailableMentorsQuery request,
        CancellationToken cancellationToken)
    {
        var mentors = await _context.Users
            .AsNoTracking()
            .Where(user => user.Role == UserRole.Mentor && user.Status == UserStatus.Active)
            .OrderBy(user => user.FullName)
            .Select(user => new AvailableMentorDto(
                user.Id,
                user.FullName,
                user.Email,
                user.Phone,
                user.AvatarUrl,
                0))
            .ToListAsync(cancellationToken);

        Class? targetClass = null;
        if (request.ClassId.HasValue)
        {
            targetClass = await _context.Classes
                .AsNoTracking()
                .Include(classItem => classItem.Sessions)
                .Include(classItem => classItem.Course).ThenInclude(c => c.Program)
                .FirstOrDefaultAsync(classItem => classItem.Id == request.ClassId.Value, cancellationToken);

            if (targetClass == null)
            {
                throw new NotFoundException(nameof(Class), request.ClassId.Value);
            }
        }

        var mentorIds = mentors.Select(mentor => mentor.Id).ToList();
        var assignedClasses = await _context.Classes
            .AsNoTracking().Include(c => c.Course).ThenInclude(c => c.Program)
            .Where(classItem => classItem.MentorId.HasValue
                && mentorIds.Contains(classItem.MentorId.Value)
                && (!request.ClassId.HasValue || classItem.Id != request.ClassId.Value)
                && classItem.Status != ClassStatus.Archived
                && classItem.Status != ClassStatus.Completed)
            .ToListAsync(cancellationToken);
        List<Session> assignedSessions = [];
        if (targetClass != null)
        {
            assignedSessions = await _context.Sessions
                .AsNoTracking()
                .Where(session => mentorIds.Contains(session.MentorId)
                    && session.Status != SessionStatus.Cancelled
                    && session.ClassId != targetClass.Id)
                .ToListAsync(cancellationToken);
        }

        return mentors
            .Select(mentor =>
            {
                var mentorClasses = assignedClasses
                    .Where(classItem => classItem.MentorId == mentor.Id)
                    .ToList();
                var mentorSessions = assignedSessions
                    .Where(session => session.MentorId == mentor.Id)
                    .ToList();
                var unavailableReason = targetClass == null
                    ? null
                    : MentorScheduleConflictChecker.FindReason(targetClass, mentorClasses, mentorSessions);
                var includesTargetClass = targetClass?.MentorId == mentor.Id
                    && targetClass.Status is ClassStatus.Upcoming or ClassStatus.InProgress;

                return new AvailableMentorDto(
                    mentor.Id,
                    mentor.FullName,
                    mentor.Email,
                    mentor.Phone,
                    mentor.AvatarUrl,
                    mentorClasses.Count + (includesTargetClass ? 1 : 0),
                    unavailableReason == null,
                    unavailableReason);
            })
            .ToList();
    }

}
