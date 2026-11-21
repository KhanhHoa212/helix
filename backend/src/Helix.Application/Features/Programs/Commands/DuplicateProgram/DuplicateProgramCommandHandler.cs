using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Courses.Common;
using Helix.Application.Features.Files;
using Helix.Application.Features.Programs.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Programs.Commands.DuplicateProgram;

public class DuplicateProgramCommandHandler
    : IRequestHandler<DuplicateProgramCommand, DuplicateProgramResult>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUserService;
    private readonly IFileStorageService _storage;
    private readonly IAuditScope? _auditScope;

    public DuplicateProgramCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUserService,
        IFileStorageService storage,
        IAuditScope? auditScope = null)
    {
        _context = context;
        _currentUserService = currentUserService;
        _storage = storage;
        _auditScope = auditScope;
    }

    public async Task<DuplicateProgramResult> Handle(
        DuplicateProgramCommand request,
        CancellationToken cancellationToken)
    {
        var sourceProgram = await _context.Programs
            .AsNoTracking()
            .FirstOrDefaultAsync(
                program => program.Id == request.SourceProgramId,
                cancellationToken);

        if (sourceProgram == null)
        {
            throw new NotFoundException(nameof(Domain.Entities.Program), request.SourceProgramId);
        }

        var sourceCourses = request.CopyCourses
            ? await _context.Courses
                .AsNoTracking()
                .Where(course => course.ProgramId == sourceProgram.Id)
                .Include(course => course.Classes)
                    .ThenInclude(classEntity => classEntity.Assignments)
                        .ThenInclude(assignment => assignment.Attachments)
                .Include(course => course.Classes)
                    .ThenInclude(classEntity => classEntity.Assignments)
                        .ThenInclude(assignment => assignment.Exercise)
                .Include(course => course.Classes)
                    .ThenInclude(classEntity => classEntity.Materials)
                .OrderBy(course => course.Id)
                .ToListAsync(cancellationToken)
            : [];

        long? coordinatorId = null;
        if (long.TryParse(_currentUserService.UserId, out var currentUserId))
        {
            coordinatorId = await _context.Users
                .AsNoTracking()
                .Where(user => user.Id == currentUserId && user.Role == UserRole.Coordinator && user.Status == UserStatus.Active)
                .Select(user => (long?)user.Id)
                .FirstOrDefaultAsync(cancellationToken);
        }

        var duplicatedProgram = new Domain.Entities.Program
        {
            Name = request.NewName.Trim(),
            Description = sourceProgram.Description,
            Status = ProgramStatus.Draft,
            StartDate = null,
            EndDate = null,
            CoordinatorId = coordinatorId,
            HopeSchoolLink = null
        };

        var courseTemplates = new List<CourseTemplateGraph>();
        if (request.CopyCourses)
        {
            foreach (var sourceCourse in sourceCourses)
            {
                var courseTemplate = CourseTemplateGraphBuilder.Build(
                    sourceCourse,
                    targetProgramId: 0,
                    targetName: sourceCourse.Name,
                    copyClassTemplates: request.CopyClassTemplates,
                    copyWeeklySchedules: request.CopyWeeklySchedules);
                courseTemplate.Course.Program = duplicatedProgram;
                duplicatedProgram.Courses.Add(courseTemplate.Course);
                courseTemplates.Add(courseTemplate);
            }
        }

        if (request.CopyAssignments)
        {
            ClassTemplateContentCopier.ValidateAssignmentsCanBeCopied(
                courseTemplates.SelectMany(template => template.ClassCopies)
                    .Select(classCopy => classCopy.Source));
        }

        var copiedStorageKeys = new List<string>();
        var assignmentsCopiedCount = 0;
        var materialsCopiedCount = 0;

        try
        {
            await _context.ExecuteInTransactionAsync(async transactionCancellationToken =>
            {
                _context.Programs.Add(duplicatedProgram);
                await _context.SaveChangesAsync(transactionCancellationToken);

                foreach (var classCopy in courseTemplates.SelectMany(template => template.ClassCopies))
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
                    _auditScope.Enrich(duplicatedProgram.Id.ToString(), $"Source #{request.SourceProgramId} → Program #{duplicatedProgram.Id} \"{request.NewName}\". Courses={request.CopyCourses}, Classes={request.CopyClassTemplates}, Schedules={request.CopyWeeklySchedules}, Assignments={request.CopyAssignments}, Materials={request.CopyMaterials}");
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

        return new DuplicateProgramResult(
            duplicatedProgram.Id,
            duplicatedProgram.Name,
            duplicatedProgram.Courses.Count,
            courseTemplates.Sum(template => template.Course.Classes.Count),
            courseTemplates.Sum(template => template.WeeklySchedulesCopiedCount),
            assignmentsCopiedCount,
            materialsCopiedCount);
    }
}
