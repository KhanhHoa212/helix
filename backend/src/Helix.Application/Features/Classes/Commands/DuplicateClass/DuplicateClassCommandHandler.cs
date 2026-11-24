using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Application.Features.Files;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.DuplicateClass;

public class DuplicateClassCommandHandler : IRequestHandler<DuplicateClassCommand, DuplicateClassResult>
{
    private readonly IApplicationDbContext _context;
    private readonly IFileStorageService _storage;
    private readonly IAuditScope? _auditScope;

    public DuplicateClassCommandHandler(
        IApplicationDbContext context,
        IFileStorageService storage,
        IAuditScope? auditScope = null)
    {
        _context = context;
        _storage = storage;
        _auditScope = auditScope;
    }

    public async Task<DuplicateClassResult> Handle(
        DuplicateClassCommand request,
        CancellationToken cancellationToken)
    {
        var sourceClass = await _context.Classes
            .AsNoTracking()
            .Include(classEntity => classEntity.Assignments)
                .ThenInclude(assignment => assignment.Attachments)
            .Include(classEntity => classEntity.Assignments)
                .ThenInclude(assignment => assignment.Exercise)
            .Include(classEntity => classEntity.Materials)
            .FirstOrDefaultAsync(c => c.Id == request.SourceClassId, cancellationToken);

        if (sourceClass == null)
        {
            throw new NotFoundException(nameof(Class), request.SourceClassId);
        }

        var targetCourse = await _context.Courses
            .AsNoTracking().Include(c => c.Program)
            .FirstOrDefaultAsync(c => c.Id == request.TargetCourseId, cancellationToken);

        if (targetCourse == null)
        {
            throw new NotFoundException(nameof(Course), request.TargetCourseId);
        }

        if (targetCourse.Status == CourseStatus.Archived)
        {
            throw new ConflictException("Không thể tạo lớp học cho khóa học đã lưu trữ (Archived).");
        }

        AcademicDeliveryPolicy.RequireOpenCourse(targetCourse.Status, targetCourse.Program.Status);

        if (sourceClass.Capacity is < 1 or > 200)
        {
            throw new ConflictException(
                "Sức chứa của lớp học nguồn không còn phù hợp với quy tắc hiện tại (1 đến 200 học viên). Vui lòng cập nhật lớp nguồn trước khi nhân bản.");
        }

        List<ClassScheduleSlot>? copiedSlots = null;
        if (request.CopyWeeklySchedule && sourceClass.ScheduleSlots is { Count: > 0 })
        {
            copiedSlots = sourceClass.ScheduleSlots
                .Select(slot => new ClassScheduleSlot(slot.DayOfWeek, slot.StartTime, slot.EndTime))
                .ToList();

            try
            {
                ScheduleFormatter.ValidateSlots(copiedSlots);
            }
            catch (ArgumentException ex)
            {
                throw new ConflictException(
                    $"Lịch học của lớp nguồn không còn hợp lệ và không thể sao chép. {ex.Message}");
            }
        }

        var duplicatedClass = new Class
        {
            CourseId = targetCourse.Id,
            Name = request.NewName.Trim(),
            Capacity = sourceClass.Capacity,
            Status = ClassStatus.Upcoming,
            MentorId = null,
            StartDate = null,
            EndDate = null,
            ScheduleSlots = copiedSlots,
            SchedulePattern = ScheduleFormatter.FormatSchedulePattern(copiedSlots)
        };

        var copiedStorageKeys = new List<string>();
        if (request.CopyAssignments)
        {
            ClassTemplateContentCopier.ValidateAssignmentsCanBeCopied([sourceClass]);
        }
        var copiedAssignmentsCount = 0;
        var copiedMaterialsCount = 0;

        try
        {
            await _context.ExecuteInTransactionAsync(async transactionCancellationToken =>
            {
                _context.Classes.Add(duplicatedClass);
                await _context.SaveChangesAsync(transactionCancellationToken);

                var contentCopyResult = await ClassTemplateContentCopier.CopyAsync(
                    _context,
                    _storage,
                    sourceClass,
                    duplicatedClass.Id,
                    request.CopyAssignments,
                    request.CopyMaterials,
                    copiedStorageKeys,
                    transactionCancellationToken);
                copiedAssignmentsCount = contentCopyResult.AssignmentsCopiedCount;
                copiedMaterialsCount = contentCopyResult.MaterialsCopiedCount;

                if (copiedAssignmentsCount > 0 || copiedMaterialsCount > 0)
                {
                    await _context.SaveChangesAsync(transactionCancellationToken);
                }

                if (_auditScope?.Current is not null)
                {
                    // Entity is the new copy (what was created); the source id stays in the details.
                    _auditScope.Enrich(duplicatedClass.Id.ToString(), $"Source #{request.SourceClassId} → course #{request.TargetCourseId} \"{request.NewName}\". New class #{duplicatedClass.Id}. Schedule={request.CopyWeeklySchedule}, Assignments={request.CopyAssignments}, Materials={request.CopyMaterials}");
                    try
                    {
                        await _context.SaveChangesAsync(transactionCancellationToken);
                    }
                    catch
                    {
                        // Best-effort audit enrichment
                    }
                }
            }, cancellationToken);
        }
        catch
        {
            await FileStorageCleanup.DeleteBestEffortAsync(_storage, copiedStorageKeys);
            throw;
        }

        return new DuplicateClassResult(
            duplicatedClass.Id,
            duplicatedClass.Name,
            duplicatedClass.CourseId,
            copiedSlots is { Count: > 0 },
            copiedAssignmentsCount,
            copiedMaterialsCount);
    }

}
