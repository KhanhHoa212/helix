using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.UpdateClass;

public class UpdateClassCommandHandler : IRequestHandler<UpdateClassCommand, ClassDto>
{
    private readonly IApplicationDbContext _context;

    public UpdateClassCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<ClassDto> Handle(UpdateClassCommand request, CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
            .Include(c => c.Course)
                .ThenInclude(co => co.Program)
            .Include(c => c.Mentor)
            .Include(c => c.Enrollments)
            .Include(c => c.Sessions)
            .FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.Id);
        }

        var activeEnrollmentsCount = targetClass.Enrollments.Count(e => e.Status == EnrollmentStatus.Active);
        if (request.Capacity < activeEnrollmentsCount)
        {
            throw new ConflictException(
                $"Không thể giảm sức chứa xuống {request.Capacity} vì lớp đang có {activeEnrollmentsCount} học viên đang theo học (BR-09).");
        }

        string? mentorName = targetClass.Mentor?.FullName;
        if (request.MentorId != targetClass.MentorId)
        {
            if (request.MentorId.HasValue)
            {
                var mentor = await _context.Users
                    .AsNoTracking()
                    .FirstOrDefaultAsync(u => u.Id == request.MentorId.Value, cancellationToken);

                if (mentor == null)
                {
                    throw new NotFoundException(nameof(User), request.MentorId.Value);
                }

                if (mentor.Role != UserRole.Mentor)
                {
                    throw new ConflictException("Người dùng được chỉ định không có vai trò Giảng viên/Mentor.");
                }

                if (mentor.Status != UserStatus.Active)
                {
                    throw new ConflictException("Mentor được chỉ định hiện không hoạt động (Inactive).");
                }

                mentorName = mentor.FullName;
                targetClass.MentorId = request.MentorId.Value;
            }
            else
            {
                targetClass.MentorId = null;
                mentorName = null;
            }
        }

        targetClass.Name = request.Name.Trim();
        targetClass.Capacity = request.Capacity;
        targetClass.Status = request.Status;
        targetClass.StartDate = request.StartDate;
        targetClass.EndDate = request.EndDate;
        targetClass.SchedulePattern = request.SchedulePattern?.Trim();

        await _context.SaveChangesAsync(cancellationToken);

        return new ClassDto(
            targetClass.Id,
            targetClass.CourseId,
            targetClass.Course.Name,
            targetClass.Course.ProgramId,
            targetClass.Course.Program.Name,
            targetClass.Name,
            targetClass.Capacity,
            targetClass.Status,
            targetClass.MentorId,
            mentorName,
            targetClass.StartDate,
            targetClass.EndDate,
            targetClass.SchedulePattern,
            activeEnrollmentsCount,
            targetClass.Sessions.Count,
            targetClass.CreatedAt,
            targetClass.UpdatedAt
        );
    }
}
