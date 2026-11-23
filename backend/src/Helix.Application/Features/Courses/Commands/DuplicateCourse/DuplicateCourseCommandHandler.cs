using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Courses.Common;
using Helix.Application.Features.Courses.DTOs;
using Helix.Application.Features.Files;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Courses.Commands.DuplicateCourse;

public class DuplicateCourseCommandHandler
    : IRequestHandler<DuplicateCourseCommand, DuplicateCourseResult>
{
    private readonly IApplicationDbContext _context;
    private readonly IFileStorageService _storage;
    private readonly IAuditScope? _auditScope;
    private readonly ILogger<DuplicateCourseCommandHandler>? _logger;

    public DuplicateCourseCommandHandler(
        IApplicationDbContext context,
        IFileStorageService storage,
        IAuditScope? auditScope = null,
        ILogger<DuplicateCourseCommandHandler>? logger = null)
    {
        _context = context;
        _storage = storage;
        _auditScope = auditScope;
        _logger = logger;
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
                .ThenInclude(classEntity => classEntity.Assignments)
                    .ThenInclude(assignment => assignment.Exercise)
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

        AcademicDeliveryPolicy.RequireOpenProgram(targetProgram.Status);

        var courseTemplate = CourseTemplateGraphBuilder.Build(
            sourceCourse,
            targetProgram.Id,
            request.NewName,
            request.CopyClassTemplates,
            request.CopyWeeklySchedules);
        var duplicatedCourse = courseTemplate.Course;
        if (request.CopyAssignments)
        {
            ClassTemplateContentCopier.ValidateAssignmentsCanBeCopied(
                courseTemplate.ClassCopies.Select(classCopy => classCopy.Source));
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

                foreach (var classCopy in courseTemplate.ClassCopies)
                {
                    var contentCopyResult = await ClassTemplateContentCopier.CopyAsync(
                        _context,
                        _storage,
                        classCopy.Source,
                        classCopy.Target.Id,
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

                if (_auditScope?.Current is not null)
                {
                    // Entity is the new copy (what was created); the source id stays in the details.
                    _auditScope.Enrich(duplicatedCourse.Id.ToString(), $"Source #{request.SourceCourseId} → program #{request.TargetProgramId} \"{request.NewName}\". New course #{duplicatedCourse.Id}. Classes={request.CopyClassTemplates}, Schedules={request.CopyWeeklySchedules}, Assignments={request.CopyAssignments}, Materials={request.CopyMaterials}");
                    try
                    {
                        await _context.SaveChangesAsync(transactionCancellationToken);
                    }
                    catch (Exception ex)
                    {
                        _logger?.LogWarning(ex, "Audit enrichment failed for duplicated course {CourseId}.", duplicatedCourse.Id);
                    }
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
            courseTemplate.WeeklySchedulesCopiedCount,
            assignmentsCopiedCount,
            materialsCopiedCount);
    }
}
