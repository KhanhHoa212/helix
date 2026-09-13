using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.AssignMentor;

public class AssignMentorToClassCommandHandler : IRequestHandler<AssignMentorToClassCommand, ClassDto>
{
    private readonly IApplicationDbContext _context;

    public AssignMentorToClassCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<ClassDto> Handle(AssignMentorToClassCommand request, CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
            .Include(c => c.Course)
                .ThenInclude(co => co.Program)
            .Include(c => c.Enrollments)
            .Include(c => c.Sessions)
            .FirstOrDefaultAsync(c => c.Id == request.ClassId, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        if (targetClass.Status == ClassStatus.Archived)
        {
            throw new ConflictException("Không thể phân công Mentor cho lớp học đã được lưu trữ (Archived).");
        }

        var mentor = await _context.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == request.MentorId, cancellationToken);

        if (mentor == null)
        {
            throw new NotFoundException(nameof(User), request.MentorId);
        }

        if (mentor.Role != UserRole.Mentor)
        {
            throw new ConflictException("Người dùng được chỉ định không có vai trò Giảng viên/Mentor.");
        }

        if (mentor.Status != UserStatus.Active)
        {
            throw new ConflictException("Mentor được chỉ định hiện không hoạt động (Inactive).");
        }

        targetClass.MentorId = mentor.Id;
        await _context.SaveChangesAsync(cancellationToken);

        var activeCount = targetClass.Enrollments.Count(e => e.Status == EnrollmentStatus.Active);

        return new ClassDto(
            targetClass.Id,
            targetClass.CourseId,
            targetClass.Course.Name,
            targetClass.Course.ProgramId,
            targetClass.Course.Program.Name,
            targetClass.Name,
            targetClass.Capacity,
            targetClass.Status,
            mentor.Id,
            mentor.FullName,
            targetClass.StartDate,
            targetClass.EndDate,
            targetClass.SchedulePattern,
            activeCount,
            targetClass.Sessions.Count,
            targetClass.CreatedAt,
            targetClass.UpdatedAt
        );
    }
}
