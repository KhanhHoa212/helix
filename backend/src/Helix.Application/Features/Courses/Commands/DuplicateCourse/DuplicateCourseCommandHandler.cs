using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Courses.DTOs;
using Helix.Application.Features.Files;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Courses.Commands.DuplicateCourse;

public class DuplicateCourseCommandHandler
    : IRequestHandler<DuplicateCourseCommand, DuplicateCourseResult>
{
    private readonly IApplicationDbContext _context;
    private readonly IFileStorageService _storage;

    public DuplicateCourseCommandHandler(
        IApplicationDbContext context,
        IFileStorageService storage)
    {
        _context = context;
        _storage = storage;
    }

    public async Task<DuplicateCourseResult> Handle(
        DuplicateCourseCommand request,
        CancellationToken cancellationToken)
    {
        var sourceCourse = await _context.Courses
            .AsNoTracking()
            .Include(course => course.Classes)
                .ThenInclude(classEntity => classEntity.Assignments)
                    .ThenInclude(assignment => assignment.Attachments)
            .Include(course => course.Classes)
                .ThenInclude(classEntity => classEntity.Materials)
            .FirstOrDefaultAsync(course => course.Id == request.SourceCourseId, cancellationToken);

        if (sourceCourse == null)
        {
            throw new NotFoundException(nameof(Course), request.SourceCourseId);
        }

        var targetProgram = await _context.Programs
            .AsNoTracking()
            .FirstOrDefaultAsync(program => program.Id == request.TargetProgramId, cancellationToken);

        if (targetProgram == null)
        {
            throw new NotFoundException(nameof(Domain.Entities.Program), request.TargetProgramId);
        }

        if (targetProgram.Status == ProgramStatus.Archived)
        {
            throw new ConflictException(
                "Không thể tạo khóa học cho chương trình đã lưu trữ (Archived).");
        }

        var duplicatedCourse = new Course
        {
            ProgramId = targetProgram.Id,
            Name = request.NewName.Trim(),
            Level = sourceCourse.Level,
            Goal = sourceCourse.Goal,
            Description = sourceCourse.Description,
            Status = CourseStatus.Active
        };

        var schedulesCopiedCount = 0;
        var classCopies = new List<(Class Source, Class Target)>();
        if (request.CopyClassTemplates)
        {
            foreach (var sourceClass in sourceCourse.Classes.OrderBy(classEntity => classEntity.Id))
            {
                if (sourceClass.Capacity is < 1 or > 200)
                {
                    throw new ConflictException(
                        $"Sức chứa của lớp nguồn \"{sourceClass.Name}\" không còn phù hợp " +
                        "với quy tắc hiện tại (1 đến 200 học viên). " +
                        "Vui lòng cập nhật lớp nguồn trước khi nhân bản khóa học.");
                }

                List<ClassScheduleSlot>? copiedSlots = null;
                if (request.CopyWeeklySchedules && sourceClass.ScheduleSlots is { Count: > 0 })
                {
                    copiedSlots = sourceClass.ScheduleSlots
                        .Select(slot => new ClassScheduleSlot(
                            slot.DayOfWeek,
                            slot.StartTime,
                            slot.EndTime))
                        .ToList();

                    try
                    {
                        ScheduleFormatter.ValidateSlots(copiedSlots);
                    }
                    catch (ArgumentException exception)
                    {
                        throw new ConflictException(
                            $"Lịch học của lớp nguồn \"{sourceClass.Name}\" không còn hợp lệ " +
                            $"và không thể sao chép. {exception.Message}");
                    }

                    schedulesCopiedCount++;
                }

                var duplicatedClass = new Class
                {
                    Name = sourceClass.Name,
                    Capacity = sourceClass.Capacity,
                    Status = ClassStatus.Upcoming,
                    MentorId = null,
                    StartDate = null,
                    EndDate = null,
                    ScheduleSlots = copiedSlots,
                    SchedulePattern = ScheduleFormatter.FormatSchedulePattern(copiedSlots)
                };
                duplicatedCourse.Classes.Add(duplicatedClass);
                classCopies.Add((sourceClass, duplicatedClass));
            }
        }

        var copiedStorageKeys = new List<string>();
        var assignmentsCopiedCount = 0;
        var materialsCopiedCount = 0;

        try
        {
            await _context.ExecuteInTransactionAsync(async transactionCancellationToken =>
            {
                _context.Courses.Add(duplicatedCourse);
                await _context.SaveChangesAsync(transactionCancellationToken);

                foreach (var (sourceClass, targetClass) in classCopies)
                {
                    var contentCopyResult = await ClassTemplateContentCopier.CopyAsync(
                        _context,
                        _storage,
                        sourceClass,
                        targetClass.Id,
                        request.CopyAssignments,
                        request.CopyMaterials,
                        copiedStorageKeys,
                        transactionCancellationToken);
                    assignmentsCopiedCount += contentCopyResult.AssignmentsCopiedCount;
                    materialsCopiedCount += contentCopyResult.MaterialsCopiedCount;
                }

                if (assignmentsCopiedCount > 0 || materialsCopiedCount > 0)
                {
                    await _context.SaveChangesAsync(transactionCancellationToken);
                }
            }, cancellationToken);
        }
        catch
        {
            await FileStorageCleanup.DeleteBestEffortAsync(_storage, copiedStorageKeys);
            throw;
        }

        return new DuplicateCourseResult(
            duplicatedCourse.Id,
            duplicatedCourse.Name,
            duplicatedCourse.ProgramId,
            duplicatedCourse.Classes.Count,
            schedulesCopiedCount,
            assignmentsCopiedCount,
            materialsCopiedCount);
    }
}
