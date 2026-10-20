using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Courses.Commands.ArchiveCourse;

public class ArchiveCourseCommandHandler : IRequestHandler<ArchiveCourseCommand, bool>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;

    public ArchiveCourseCommandHandler(IApplicationDbContext context, IDateTimeService clock)
    {
        _context = context;
        _clock = clock;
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

        var (today, time) = AcademicDeliveryPolicy.LocalTime(_clock.UtcNow);
        var openSessionCount = await _context.Sessions.AsNoTracking().CountAsync(s =>
            s.Class.CourseId == request.Id && s.Status != SessionStatus.Cancelled
            && (s.SessionDate > today || (s.SessionDate == today && s.EndTime > time)), cancellationToken);
        if (openSessionCount > 0)
            throw new ConflictException($"Cannot archive this course: {openSessionCount} ongoing or future session(s) remain. Open Sessions and reschedule or cancel them first. No sessions were cancelled.");

        var hasActiveStudents = await _context.Enrollments
            .AnyAsync(
                e => e.Class.CourseId == request.Id && e.Status == EnrollmentStatus.Active
                    && (e.Class.Status == ClassStatus.Upcoming || e.Class.Status == ClassStatus.InProgress),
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
