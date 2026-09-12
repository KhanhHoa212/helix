using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.CreateClass;

public class CreateClassCommandHandler : IRequestHandler<CreateClassCommand, ClassDto>
{
    private readonly IApplicationDbContext _context;

    public CreateClassCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<ClassDto> Handle(CreateClassCommand request, CancellationToken cancellationToken)
    {
        var course = await _context.Courses
            .AsNoTracking()
            .Include(c => c.Program)
            .FirstOrDefaultAsync(c => c.Id == request.CourseId, cancellationToken);

        if (course == null)
        {
            throw new NotFoundException(nameof(Course), request.CourseId);
        }

        if (course.Status == CourseStatus.Archived)
        {
            throw new ConflictException("Không thể tạo lớp học cho khóa học đã lưu trữ (Archived).");
        }

        string? mentorName = null;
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
        }

        var newClass = new Class
        {
            CourseId = request.CourseId,
            Name = request.Name.Trim(),
            Capacity = request.Capacity,
            Status = ClassStatus.Upcoming,
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            SchedulePattern = request.SchedulePattern?.Trim(),
            MentorId = request.MentorId
        };

        _context.Classes.Add(newClass);
        await _context.SaveChangesAsync(cancellationToken);

        return new ClassDto(
            newClass.Id,
            newClass.CourseId,
            course.Name,
            course.ProgramId,
            course.Program.Name,
            newClass.Name,
            newClass.Capacity,
            newClass.Status,
            newClass.MentorId,
            mentorName,
            newClass.StartDate,
            newClass.EndDate,
            newClass.SchedulePattern,
            0,
            0,
            newClass.CreatedAt,
            newClass.UpdatedAt
        );
    }
}
