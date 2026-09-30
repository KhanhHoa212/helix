using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Application.Features.Files;
using Helix.Application.Features.Exercises;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.DuplicateClass;

public class DuplicateClassCommandHandler : IRequestHandler<DuplicateClassCommand, DuplicateClassResult>
{
    private readonly IApplicationDbContext _context;
    private readonly IFileStorageService _storage;

    public DuplicateClassCommandHandler(
        IApplicationDbContext context,
        IFileStorageService storage)
    {
        _context = context;
        _storage = storage;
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
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == request.TargetCourseId, cancellationToken);

        if (targetCourse == null)
        {
            throw new NotFoundException(nameof(Course), request.TargetCourseId);
        }

        if (targetCourse.Status == CourseStatus.Archived)
        {
            throw new ConflictException("Không thể tạo lớp học cho khóa học đã lưu trữ (Archived).");
        }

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
        if (request.CopyAssignments && sourceClass.Assignments.Any(a => a.Exercise is { Status: not ("review" or "approved") }))
            throw new ConflictException("Finish converting all interactive exercises before copying assignments.");
        var copiedAssignmentsCount = 0;
        var copiedMaterialsCount = 0;

        try
        {
            await _context.ExecuteInTransactionAsync(async transactionCancellationToken =>
            {
                _context.Classes.Add(duplicatedClass);
                await _context.SaveChangesAsync(transactionCancellationToken);

                if (request.CopyAssignments && sourceClass.Assignments.Count > 0)
                {
                    var assignments = new List<Assignment>();
                    foreach (var sourceAssignment in sourceClass.Assignments)
                    {
                        var duplicateAssignment = new Assignment
                        {
                            ClassId = duplicatedClass.Id,
                            Title = sourceAssignment.Title,
                            Instructions = sourceAssignment.Instructions,
                            SkillAreaId = sourceAssignment.SkillAreaId,
                            // Deadline remains required by the current schema. Keeping it on a
                            // draft preserves the template while publish validation forces a
                            // mentor to replace an expired deadline before students can see it.
                            Deadline = sourceAssignment.Deadline,
                            MaxScore = sourceAssignment.MaxScore,
                            Status = AssignmentStatus.Draft,
                            AllowLateSubmission = sourceAssignment.AllowLateSubmission,
                            LatePenaltyPercent = sourceAssignment.LatePenaltyPercent,
                            AllowResubmission = sourceAssignment.AllowResubmission,
                            MaxResubmissionCount = sourceAssignment.MaxResubmissionCount,
                            MaxSubmissionFiles = sourceAssignment.MaxSubmissionFiles,
                            CreatedBy = sourceAssignment.CreatedBy
                        };

                        foreach (var sourceAttachment in sourceAssignment.Attachments)
                        {
                            var copiedKey = await _storage.CopyFileAsync(
                                sourceAttachment.FileUrl,
                                sourceAttachment.FileName,
                                transactionCancellationToken);
                            copiedStorageKeys.Add(copiedKey);
                            duplicateAssignment.Attachments.Add(new AssignmentAttachment
                            {
                                FileName = sourceAttachment.FileName,
                                FileUrl = copiedKey
                            });
                        }

                        if (sourceAssignment.Exercise is { } sourceExercise)
                        {
                            var sourceKey = await _storage.CopyFileAsync(sourceExercise.SourceKey,
                                sourceExercise.SourceName, transactionCancellationToken);
                            copiedStorageKeys.Add(sourceKey);
                            var pages = new List<Helix.Application.Contracts.Services.ExtractedExercisePage>();
                            foreach (var page in ExerciseJson.Pages(sourceExercise.PagesJson))
                            {
                                var imageKey = "";
                                if (!string.IsNullOrEmpty(page.ImageKey))
                                {
                                    imageKey = await _storage.CopyFileAsync(page.ImageKey,
                                        $"exercise-page-{page.Number}.png", transactionCancellationToken);
                                    copiedStorageKeys.Add(imageKey);
                                }
                                pages.Add(page with { ImageKey = imageKey });
                            }
                            var draft = ExerciseJson.Draft(sourceExercise.DraftJson);
                            duplicateAssignment.Exercise = new AssignmentExercise
                            {
                                SourceKey = sourceKey, SourceName = sourceExercise.SourceName,
                                SourceSha256 = sourceExercise.SourceSha256, Status = "review",
                                PagesJson = ExerciseJson.Write(pages),
                                DraftJson = ExerciseJson.Write(draft with {
                                    Questions = draft.Questions.Select(q => q with { Reviewed = false }).ToArray(),
                                    ReviewedPages = []
                                }),
                                // Recreate approved crops on review; never share mutable storage keys.
                                QuestionImagesJson = "{}"
                            };
                        }

                        assignments.Add(duplicateAssignment);
                    }

                    _context.Assignments.AddRange(assignments);
                    copiedAssignmentsCount = assignments.Count;
                }

                if (request.CopyMaterials && sourceClass.Materials.Count > 0)
                {
                    var materials = new List<Material>();
                    foreach (var sourceMaterial in sourceClass.Materials)
                    {
                        var copiedFileUrl = sourceMaterial.FileUrl;
                        if (sourceMaterial.FileType != FileType.Link)
                        {
                            copiedFileUrl = await _storage.CopyFileAsync(
                                sourceMaterial.FileUrl,
                                BuildMaterialFileName(sourceMaterial),
                                transactionCancellationToken);
                            copiedStorageKeys.Add(copiedFileUrl);
                        }

                        materials.Add(new Material
                        {
                            Title = sourceMaterial.Title,
                            Description = sourceMaterial.Description,
                            FileType = sourceMaterial.FileType,
                            FileUrl = copiedFileUrl,
                            FileSize = sourceMaterial.FileSize,
                            SkillAreaId = sourceMaterial.SkillAreaId,
                            Level = sourceMaterial.Level,
                            ClassId = duplicatedClass.Id,
                            UploadedBy = sourceMaterial.UploadedBy
                        });
                    }

                    _context.Materials.AddRange(materials);
                    copiedMaterialsCount = materials.Count;
                }

                if (copiedAssignmentsCount > 0 || copiedMaterialsCount > 0)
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

        return new DuplicateClassResult(
            duplicatedClass.Id,
            duplicatedClass.Name,
            duplicatedClass.CourseId,
            copiedSlots is { Count: > 0 },
            copiedAssignmentsCount,
            copiedMaterialsCount);
    }

    private static string BuildMaterialFileName(Material material)
    {
        var extension = material.FileType switch
        {
            FileType.Pdf => ".pdf",
            FileType.Docx => ".docx",
            FileType.Video => ".mp4",
            _ => string.Empty
        };

        return $"{material.Title}{extension}";
    }
}
