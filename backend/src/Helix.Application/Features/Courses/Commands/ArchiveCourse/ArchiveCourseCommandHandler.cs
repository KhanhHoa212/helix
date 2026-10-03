using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Courses.Commands.ArchiveCourse;

public class ArchiveCourseCommandHandler : IRequestHandler<ArchiveCourseCommand, bool>
{
    private readonly IApplicationDbContext _context;

    public ArchiveCourseCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<bool> Handle(ArchiveCourseCommand request, CancellationToken cancellationToken)
    {
        var course = await _context.Courses
            .FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken);

        if (course == null)
        {
            throw new NotFoundException(nameof(Course), request.Id);
        }

        if (course.Status == CourseStatus.Archived)
        {
            return true;
        }

        var hasActiveStudents = await _context.Enrollments
            .AnyAsync(
                e => e.Class.CourseId == request.Id && e.Status == EnrollmentStatus.Active,
                cancellationToken);

        if (hasActiveStudents)
        {
            throw new ConflictException(
                "Không thể lưu trữ khóa học vì đang có học viên theo học trong các lớp thuộc khóa học này. Vui lòng chuyển hoặc kết thúc các enrollment đang hoạt động trước.");
        }

        var hasOperationalClasses = await _context.Classes
            .AnyAsync(
                c => c.CourseId == request.Id
                    && (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress),
                cancellationToken);

        if (hasOperationalClasses)
        {
            throw new ConflictException(
                "Không thể lưu trữ khóa học vì vẫn còn lớp Upcoming hoặc In Progress. Vui lòng hoàn tất hoặc lưu trữ các lớp đó trước.");
        }

        course.Status = CourseStatus.Archived;
        await _context.SaveChangesAsync(cancellationToken);

        return true;
    }
}
