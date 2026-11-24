using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Classes.Commands.CreateClass;

public class CreateClassCommandHandler : IRequestHandler<CreateClassCommand, ClassDto>
{
    private readonly IApplicationDbContext _context;
    private readonly IAppNotificationPublisher? _publisher;
    private readonly IAuditScope? _auditScope;
    private readonly ILogger<CreateClassCommandHandler>? _logger;

    public CreateClassCommandHandler(
        IApplicationDbContext context,
        IAppNotificationPublisher? publisher = null,
        IAuditScope? auditScope = null,
        ILogger<CreateClassCommandHandler>? logger = null)
    {
        _context = context;
        _publisher = publisher;
        _auditScope = auditScope;
        _logger = logger;
    }

    public CreateClassCommandHandler(
        IApplicationDbContext context,
        IAuditScope? auditScope,
        ILogger<CreateClassCommandHandler>? logger = null)
        : this(context, null, auditScope, logger)
    {
    }

    public async Task<ClassDto> Handle(CreateClassCommand request, CancellationToken cancellationToken)
    {
        var programId = await _context.Courses.AsNoTracking().Where(c => c.Id == request.CourseId)
            .Select(c => (long?)c.ProgramId).SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(Course), request.CourseId);
        ClassDto result = null!;
        await _context.ExecuteProgramConfigurationAsync(programId, async token =>
            result = await CreateLockedAsync(request, token), cancellationToken);
        return result;
    }

    private async Task<ClassDto> CreateLockedAsync(CreateClassCommand request, CancellationToken cancellationToken)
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

        AcademicDeliveryPolicy.RequireOpenCourse(course.Status, course.Program.Status);
        AcademicPeriodPolicy.RequireClassPeriod(new Class { Course = course }, request.StartDate, request.EndDate);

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

        List<ClassScheduleSlot>? domainSlots = null;
        if (request.ScheduleSlots != null && request.ScheduleSlots.Count > 0)
        {
            domainSlots = request.ScheduleSlots
                .Select(s => new ClassScheduleSlot(s.DayOfWeek, s.StartTime, s.EndTime))
                .ToList();

            try
            {
                ScheduleFormatter.ValidateSlots(domainSlots);
            }
            catch (ArgumentException ex)
            {
                throw new ConflictException(ex.Message);
            }
        }

        await Sessions.Timetable.TimetableSlotPolicy.RequireAsync(_context, domainSlots, cancellationToken);
        var pattern = !string.IsNullOrWhiteSpace(request.SchedulePattern)
            ? request.SchedulePattern.Trim()
            : ScheduleFormatter.FormatSchedulePattern(domainSlots);

        var newClass = new Class
        {
            CourseId = request.CourseId,
            Name = request.Name.Trim(),
            Capacity = request.Capacity,
            Status = ClassStatus.Upcoming,
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            SchedulePattern = pattern,
            ScheduleSlots = domainSlots,
            MentorId = request.MentorId
        };

        if (request.MentorId.HasValue)
        {
            // Candidate navigation is used only for policy evaluation; do not attach the no-tracking parent graph.
            var candidate = new Class
            {
                Course = course,
                Status = ClassStatus.Upcoming,
                StartDate = request.StartDate,
                EndDate = request.EndDate,
                ScheduleSlots = domainSlots
            };
            await MentorScheduleConflictChecker.EnsureAsync(_context, candidate, request.MentorId.Value, cancellationToken);
        }
        _context.Classes.Add(newClass);
        await _context.SaveChangesAsync(cancellationToken);

        if (request.MentorId.HasValue && _publisher is not null)
        {
            var notificationTitle = $"Phân công phụ trách lớp {newClass.Name}";
            var notificationContent = $"Bạn đã được phân công làm Giảng viên phụ trách lớp {newClass.Name} thuộc khóa học {course.Name}.";
            var notificationLink = $"/mentor/classes/{newClass.Id}";

            _publisher.Enqueue(request.MentorId.Value, NotificationType.MentorAssigned, notificationTitle, notificationContent, notificationLink);
            await _context.SaveChangesAsync(cancellationToken);
            await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);
        }

        if (_auditScope?.Current is not null)
        {
            _auditScope.Enrich(newClass.Id.ToString(), null);
            try
            {
                await _context.SaveChangesAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                _logger?.LogWarning(ex, "Audit enrichment failed for created class {ClassId}.", newClass.Id);
            }
        }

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
            newClass.UpdatedAt,
            domainSlots?.Select(s => new ClassScheduleSlotDto(s.DayOfWeek, s.StartTime, s.EndTime)).ToList()
        );
    }
}
