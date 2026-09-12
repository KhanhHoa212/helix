using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Courses.Commands.DeleteCourse;

public class DeleteCourseCommandHandler : IRequestHandler<DeleteCourseCommand, bool>
{
    private readonly IApplicationDbContext _context;

    public DeleteCourseCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<bool> Handle(DeleteCourseCommand request, CancellationToken cancellationToken)
    {
        var course = await _context.Courses
            .FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken);

        if (course == null)
        {
            throw new NotFoundException(nameof(Course), request.Id);
        }

        // 1. Chặn xóa nếu có học sinh đang theo học trong các lớp của khóa học này
        var hasActiveStudents = await _context.Enrollments
            .AnyAsync(e => e.Class.CourseId == request.Id && e.Status == EnrollmentStatus.Active, cancellationToken);

        if (hasActiveStudents)
        {
            throw new ConflictException("Không thể lưu trữ (xóa) khóa học vì đang có học viên đang theo học trong các lớp thuộc khóa học này.");
        }

        // 2. Chặn xóa nếu có lớp học đang diễn ra (InProgress) hoặc sắp mở (Upcoming)
        var hasActiveClasses = await _context.Classes
            .AnyAsync(c => c.CourseId == request.Id && 
                          (c.Status == ClassStatus.InProgress || c.Status == ClassStatus.Upcoming), cancellationToken);

        if (hasActiveClasses)
        {
            throw new ConflictException("Không thể lưu trữ (xóa) khóa học vì vẫn còn lớp học đang mở hoặc đang trong quá trình giảng dạy.");
        }

        course.Status = CourseStatus.Archived;
        await _context.SaveChangesAsync(cancellationToken);

        return true;
    }
}
