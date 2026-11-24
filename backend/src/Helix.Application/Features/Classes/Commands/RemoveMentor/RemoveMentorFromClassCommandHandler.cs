using Helix.Application.Features.Classes.Common;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.RemoveMentor;

public class RemoveMentorFromClassCommandHandler : IRequestHandler<RemoveMentorFromClassCommand, ClassDto>
{
    private readonly IApplicationDbContext _context;
    private readonly IAppNotificationPublisher? _publisher;

    public RemoveMentorFromClassCommandHandler(
        IApplicationDbContext context,
        IAppNotificationPublisher? publisher = null)
    {
        _context = context;
        _publisher = publisher;
    }

    public async Task<ClassDto> Handle(RemoveMentorFromClassCommand request, CancellationToken cancellationToken)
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

        AcademicDeliveryPolicy.RequireOpenCourse(targetClass.Course.Status, targetClass.Course.Program.Status);

        if (targetClass.Status == ClassStatus.Archived)
        {
            throw new ConflictException("Không thể gỡ Mentor khỏi lớp học đã được lưu trữ (Archived).");
        }

        if (targetClass.Status == ClassStatus.InProgress)
        {
            throw new ConflictException("Không thể gỡ Mentor khỏi lớp học đang giảng dạy (InProgress). Vui lòng sử dụng tính năng Đổi Mentor.");
        }

        if (targetClass.Status == ClassStatus.Completed)
        {
            throw new ConflictException("Không thể gỡ Mentor khỏi lớp học đã hoàn thành.");
        }

        if (targetClass.Sessions.Any(s => s.Status != SessionStatus.Cancelled))
        {
            throw new ConflictException("Lớp học đã có buổi học được thiết lập. Vui lòng sử dụng tính năng Đổi Mentor hoặc xóa các buổi học trước khi gỡ Mentor.");
        }

        var oldMentorId = targetClass.MentorId;
        targetClass.MentorId = null;

        if (oldMentorId.HasValue && _publisher is not null)
        {
            var oldMentorTitle = $"Điều chỉnh phân công lớp {targetClass.Name}";
            var oldMentorContent = $"Bạn không còn phụ trách lớp {targetClass.Name} thuộc khóa học {targetClass.Course.Name}.";
            _publisher.Enqueue(oldMentorId.Value, NotificationType.MentorAssigned, oldMentorTitle, oldMentorContent, "/mentor/classes");
        }

        await _context.SaveChangesAsync(cancellationToken);

        if (_publisher is not null)
        {
            await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);
        }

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
            null,
            null,
            targetClass.StartDate,
            targetClass.EndDate,
            targetClass.SchedulePattern,
            activeCount,
            targetClass.Sessions.Count,
            targetClass.CreatedAt,
            targetClass.UpdatedAt,
            targetClass.ScheduleSlots?.Select(s => new ClassScheduleSlotDto(s.DayOfWeek, s.StartTime, s.EndTime)).ToList()
        );
    }
}
