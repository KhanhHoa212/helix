using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Common;

internal sealed record NewClassInput(
    long CourseId,
    string Name,
    short Capacity,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string? SchedulePattern,
    long? MentorId,
    IReadOnlyList<ClassScheduleSlot>? Slots);

/// <summary>
/// The class that was added, with its course (and program) and mentor returned beside it. Those two were read with
/// AsNoTracking: never assign them to Entity.Course / Entity.Mentor, because the added class is tracked and EF would
/// then try to INSERT them again.
/// </summary>
internal sealed record CreatedClass(Class Entity, Course Course, User? Mentor);

/// <summary>
/// The rules and the write behind "create a class", shared by CreateClassCommandHandler and the class assistant.
/// The caller owns the lock/transaction (ExecuteProgramConfigurationAsync or ExecuteClassCreationAsync).
/// </summary>
internal static class ClassCreationCore
{
    /// <summary>
    /// Validates in the order the manual flow always has, adds the class and saves it. A MentorAssigned notification
    /// is queued but neither saved nor dispatched here: the caller saves it with its own unit of work and dispatches
    /// after the transaction has committed.
    /// </summary>
    public static async Task<CreatedClass> CreateAsync(IApplicationDbContext context, IAppNotificationPublisher? publisher,
        NewClassInput input, CancellationToken ct)
    {
        var course = await context.Courses
            .AsNoTracking()
            .Include(c => c.Program)
            .FirstOrDefaultAsync(c => c.Id == input.CourseId, ct);

        if (course == null)
        {
            throw new NotFoundException(nameof(Course), input.CourseId);
        }

        if (course.Status == CourseStatus.Archived)
        {
            throw new ConflictException("Không thể tạo lớp học cho khóa học đã lưu trữ (Archived).");
        }

        AcademicDeliveryPolicy.RequireOpenCourse(course.Status, course.Program.Status);
        AcademicPeriodPolicy.RequireClassPeriod(new Class { Course = course }, input.StartDate, input.EndDate);

        User? mentor = null;
        if (input.MentorId.HasValue)
        {
            mentor = await context.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.Id == input.MentorId.Value, ct);

            if (mentor == null)
            {
                throw new NotFoundException(nameof(User), input.MentorId.Value);
            }

            if (mentor.Role != UserRole.Mentor)
            {
                throw new ConflictException("Người dùng được chỉ định không có vai trò Giảng viên/Mentor.");
            }

            if (mentor.Status != UserStatus.Active)
            {
                throw new ConflictException("Mentor được chỉ định hiện không hoạt động (Inactive).");
            }
        }

        List<ClassScheduleSlot>? domainSlots = null;
        if (input.Slots is { Count: > 0 })
        {
            domainSlots = input.Slots.ToList();

            try
            {
                ScheduleFormatter.ValidateSlots(domainSlots);
            }
            catch (ArgumentException ex)
            {
                throw new ConflictException(ex.Message);
            }
        }

        await Sessions.Timetable.TimetableSlotPolicy.RequireAsync(context, domainSlots, ct);
        var pattern = !string.IsNullOrWhiteSpace(input.SchedulePattern)
            ? input.SchedulePattern.Trim()
            : ScheduleFormatter.FormatSchedulePattern(domainSlots);

        var newClass = new Class
        {
            CourseId = input.CourseId,
            Name = input.Name.Trim(),
            Capacity = input.Capacity,
            Status = ClassStatus.Upcoming,
            StartDate = input.StartDate,
            EndDate = input.EndDate,
            SchedulePattern = pattern,
            ScheduleSlots = domainSlots,
            MentorId = input.MentorId
        };

        if (input.MentorId.HasValue)
        {
            // Candidate navigation is used only for policy evaluation; do not attach the no-tracking parent graph.
            var candidate = new Class
            {
                Course = course,
                Status = ClassStatus.Upcoming,
                StartDate = input.StartDate,
                EndDate = input.EndDate,
                ScheduleSlots = domainSlots
            };
            await MentorScheduleConflictChecker.EnsureAsync(context, candidate, input.MentorId.Value, ct);
        }
        context.Classes.Add(newClass);
        await context.SaveChangesAsync(ct);

        if (input.MentorId.HasValue && publisher is not null)
        {
            var notificationTitle = $"Phân công phụ trách lớp {newClass.Name}";
            var notificationContent = $"Bạn đã được phân công làm Giảng viên phụ trách lớp {newClass.Name} thuộc khóa học {course.Name}.";
            var notificationLink = $"/mentor/classes/{newClass.Id}";
            publisher.Enqueue(input.MentorId.Value, NotificationType.MentorAssigned, notificationTitle, notificationContent, notificationLink);
        }

        return new CreatedClass(newClass, course, mentor);
    }
}
