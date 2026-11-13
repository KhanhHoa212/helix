using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Common;

internal static class ClassTemplateContentCopier
{
    public static void ValidateAssignmentsCanBeCopied(IEnumerable<Class> sourceClasses)
    {
        if (sourceClasses.SelectMany(sourceClass => sourceClass.Assignments)
            .Any(assignment => assignment.Exercise is { Status: not ("review" or "approved") }))
        {
            throw new ConflictException("Finish converting all interactive exercises before copying assignments.");
        }
    }

    public static async Task<ClassTemplateContentCopyResult> CopyAsync(
        IApplicationDbContext context,
        IFileStorageService storage,
        Class sourceClass,
        long targetClassId,
        bool copyAssignments,
        bool copyMaterials,
        ICollection<string> copiedStorageKeys,
        CancellationToken cancellationToken)
    {
        var assignmentsCopiedCount = 0;
        var materialsCopiedCount = 0;

        if (copyAssignments && sourceClass.Assignments.Count > 0)
        {
            var assignments = new List<Assignment>();
            foreach (var sourceAssignment in sourceClass.Assignments)
            {
                var duplicateAssignment = new Assignment
                {
                    ClassId = targetClassId,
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
                    ShowScoreImmediately = sourceAssignment.ShowScoreImmediately,
                    ShowFeedbackImmediately = sourceAssignment.ShowFeedbackImmediately,
                    CreatedBy = sourceAssignment.CreatedBy
                };

                var attachmentCopies = new Dictionary<string, string>(StringComparer.Ordinal);
                foreach (var sourceAttachment in sourceAssignment.Attachments)
                {
                    var copiedKey = await storage.CopyFileAsync(
                        sourceAttachment.FileUrl,
                        sourceAttachment.FileName,
                        cancellationToken);
                    copiedStorageKeys.Add(copiedKey);
                    attachmentCopies[sourceAttachment.FileUrl] = copiedKey;
                    duplicateAssignment.Attachments.Add(new AssignmentAttachment
                    {
                        FileName = sourceAttachment.FileName,
                        FileUrl = copiedKey
                    });
                }

                if (sourceAssignment.Exercise is { } sourceExercise)
                {
                    var sourceKey = string.Empty;
                    if (!string.IsNullOrWhiteSpace(sourceExercise.SourceKey))
                    {
                        sourceKey = await storage.CopyFileAsync(
                            sourceExercise.SourceKey, sourceExercise.SourceName, cancellationToken);
                        copiedStorageKeys.Add(sourceKey);
                    }
                    var pages = new List<ExtractedExercisePage>();
                    foreach (var page in ExerciseJson.Pages(sourceExercise.PagesJson))
                    {
                        var imageKey = string.Empty;
                        if (!string.IsNullOrEmpty(page.ImageKey))
                        {
                            imageKey = await storage.CopyFileAsync(
                                page.ImageKey, $"exercise-page-{page.Number}.png", cancellationToken);
                            copiedStorageKeys.Add(imageKey);
                        }
                        pages.Add(page with { ImageKey = imageKey });
                    }

                    var draft = ExerciseJson.Draft(sourceExercise.DraftJson);
                    duplicateAssignment.Exercise = new AssignmentExercise
                    {
                        SourceKey = sourceKey,
                        SourceName = sourceExercise.SourceName,
                        SourceSha256 = sourceExercise.SourceSha256,
                        Status = "review",
                        PagesJson = ExerciseJson.Write(pages),
                        DraftJson = ExerciseJson.Write(draft with
                        {
                            Questions = draft.Questions.Select(question => question with
                            {
                                Reviewed = false,
                                Audio = question.Audio is null ? null : question.Audio with
                                {
                                    StorageKey = attachmentCopies.TryGetValue(question.Audio.StorageKey, out var audioKey)
                                        ? audioKey : throw new ConflictException("The source exercise audio attachment is missing.")
                                }
                            }).ToArray(),
                            ReviewedPages = []
                        }),
                        // Recreate approved crops on review; never share mutable storage keys.
                        QuestionImagesJson = "{}"
                    };
                }

                assignments.Add(duplicateAssignment);
            }

            context.Assignments.AddRange(assignments);
            assignmentsCopiedCount = assignments.Count;
        }

        if (copyMaterials)
        {
            var attached = await context.Materials.AsNoTracking()
                .Where(material => material.ClassMaterials.Any(link => link.ClassId == sourceClass.Id))
                .ToListAsync(cancellationToken);
            var materials = new List<Material>();
            foreach (var sourceMaterial in sourceClass.Materials.Concat(attached).Where(material => material.ArchivedAt == null).DistinctBy(material => material.Id))
            {
                var copiedFileUrl = sourceMaterial.FileUrl;
                if (sourceMaterial.FileType != FileType.Link)
                {
                    copiedFileUrl = await storage.CopyFileAsync(
                        sourceMaterial.FileUrl,
                        BuildMaterialFileName(sourceMaterial),
                        cancellationToken);
                    copiedStorageKeys.Add(copiedFileUrl);
                }

                var duplicateMaterial = new Material
                {
                    Title = sourceMaterial.Title,
                    Description = sourceMaterial.Description,
                    FileType = sourceMaterial.FileType,
                    FileUrl = copiedFileUrl,
                    FileSize = sourceMaterial.FileSize,
                    SkillAreaId = sourceMaterial.SkillAreaId,
                    Level = sourceMaterial.Level,
                    ClassId = targetClassId,
                    UploadedBy = sourceMaterial.UploadedBy
                };
                duplicateMaterial.ClassMaterials.Add(new ClassMaterial
                {
                    ClassId = targetClassId,
                    Material = duplicateMaterial,
                    AttachedBy = sourceMaterial.UploadedBy
                });
                materials.Add(duplicateMaterial);
            }

            context.Materials.AddRange(materials);
            materialsCopiedCount = materials.Count;
        }

        return new ClassTemplateContentCopyResult(
            assignmentsCopiedCount,
            materialsCopiedCount);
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

internal record ClassTemplateContentCopyResult(
    int AssignmentsCopiedCount,
    int MaterialsCopiedCount);
