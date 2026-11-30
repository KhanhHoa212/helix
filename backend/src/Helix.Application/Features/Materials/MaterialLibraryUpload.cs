using System.Security.Cryptography;
using System.Text;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Files;
using Helix.Application.Features.Materials.Commands.CreateMaterial;
using Helix.Application.Features.Materials.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials;

public static class MaterialLibraryUpload
{
    public const string OperationType = "material-library-upload";
    public static async Task<MaterialDto> CreateAsync(IApplicationDbContext context, IFileStorageService storage,
        AuthenticatedActor actor, CreateMaterialCommand request, IAppNotificationPublisher? publisher, CancellationToken cancellationToken,
        SkillArea? knownSkill = null)
    {
        var owner = MaterialLibraryAccess.Owner(actor, request.Shared, write: true);
        await MaterialLibraryAccess.RequireFolderAsync(context, request.FolderId, owner, cancellationToken);
        // A class upload has already read its skill together with the class check.
        var skill = knownSkill
            ?? await context.SkillAreas.AsNoTracking().SingleOrDefaultAsync(x => x.Id == request.SkillAreaId, cancellationToken)
            ?? throw new NotFoundException(nameof(SkillArea), request.SkillAreaId);
        // Buffer at most the existing upload limit, never an unbounded document.
        using var content = new MemoryStream();
        if (request.FileType != FileType.Link)
        {
            var buffer = new byte[81920];
            int read;
            while ((read = await request.FileStream!.ReadAsync(buffer, cancellationToken)) > 0)
            {
                if (content.Length + read > FileUploadPolicy.MaxFileSizeBytes)
                    throw new ConflictException("The file exceeds the upload size limit.");
                await content.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
            }
            if (content.Length != request.FileSize)
                throw new ConflictException("The uploaded file size does not match the request.");
        }
        if (request.FileType == FileType.Audio)
            await Helix.Application.Features.Exercises.ExerciseAudio.ValidateContentAsync(content, request.FileName!, content.Length, cancellationToken);
        var hash = Convert.ToHexString(SHA256.HashData(request.FileType == FileType.Link
            ? Encoding.UTF8.GetBytes(request.ExternalUrl!.Trim()) : content.GetBuffer().AsSpan(0, (int)content.Length))).ToLowerInvariant();
        var normalized = MaterialLibraryAccess.NormalizeName(request.Title);
        AssetOperationLog? upload = null;
        if (request.FileType != FileType.Link)
        {
            // This save must precede the library transaction and the storage write.
            // A failed/ambiguous commit leaves a durable record for reconciliation.
            upload = new AssetOperationLog
            {
                OperationType = OperationType,
                EntityType = "MaterialLibrary",
                EntityId = owner,
                TargetKey = storage.GenerateStorageKey(request.FileName!)
            };
            context.AssetOperationLogs.Add(upload);
            await context.SaveChangesAsync(cancellationToken);
        }
        MaterialDto? result = null;
        await context.ExecuteMaterialLibraryAsync(owner, async token =>
        {
            // The worker uses the same owner lock. A delayed request must not
            // upload after its journal entry has already been cleaned.
            if (upload is not null && !await context.AssetOperationLogs.AsNoTracking().AnyAsync(
                    x => x.Id == upload.Id && x.Status == "pending", token))
                throw new ConflictException("This upload expired. Please upload the file again.");
            await MaterialLibraryAccess.RequireFolderAsync(context, request.FolderId, owner, token);
            // The same name in this folder and the same content anywhere in the library, read together; a same-name
            // row sorts first.
            var folderId = request.FolderId;
            var candidates = await context.Materials.AsNoTracking()
                .Where(x => x.LibraryOwnerId == owner &&
                            (x.FolderId == folderId && x.NormalizedName == normalized || x.ContentHash == hash))
                .OrderByDescending(x => x.FolderId == folderId && x.NormalizedName == normalized)
                .Take(2)
                .ToListAsync(token);
            var sameName = candidates.FirstOrDefault(x => x.FolderId == folderId && x.NormalizedName == normalized);
            if (sameName is not null && sameName.ContentHash != hash)
                throw new ConflictException("A different file already has this name in this folder. Rename your document or use the existing file.");
            var existing = sameName ?? candidates.FirstOrDefault(x => x.ContentHash == hash);
            if (existing is not null)
            {
                if (existing.FileType != request.FileType)
                    throw new ConflictException("This content already exists in the library with a different format. Correct the existing material's source file before uploading it again.");
                if (existing.ArchivedAt != null) throw new ConflictException("This material is archived. Restore it before using it in another class.");
                var existingSkill = await context.SkillAreas.AsNoTracking().Where(x => x.Id == existing.SkillAreaId)
                    .Select(x => x.Name).SingleAsync(token);
                await AttachToClassAsync(context, existing, request.ClassId, actor.Id, publisher, token);
                if (upload is not null)
                    upload.Status = "completed";
                await context.SaveChangesAsync(token);
                result = ToDto(existing, existingSkill) with { IsAttachedToClass = request.ClassId.HasValue };
                return;
            }
            content.Position = 0;
            var storageKey = request.FileType == FileType.Link ? request.ExternalUrl!.Trim()
                : await storage.UploadFileAtKeyAsync(content, request.FileName!,
                    request.FileType == FileType.Audio ? Helix.Application.Features.Exercises.ExerciseAudio.ContentType(request.FileName)! : request.ContentType ?? "application/octet-stream", upload!.TargetKey, token);
            var material = new Material
            {
                Title = request.Title.Trim(),
                NormalizedName = normalized,
                Description = request.Description?.Trim(),
                FolderId = request.FolderId,
                LibraryOwnerId = owner,
                ContentHash = hash,
                FileType = request.FileType,
                FileUrl = storageKey,
                FileSize = request.FileType == FileType.Link ? null : content.Length,
                SkillAreaId = skill.Id,
                Level = request.Level,
                UploadedBy = actor.Id
            };
            context.Materials.Add(material);
            await AttachToClassAsync(context, material, request.ClassId, actor.Id, publisher, token);
            if (upload is not null)
                upload.Status = "completed";
            await context.SaveChangesAsync(token);
            result = ToDto(material, skill.Name) with { IsAttachedToClass = request.ClassId.HasValue };
        }, cancellationToken);

        if (publisher != null)
        {
            await publisher.DispatchQueuedRealtimeAsync(cancellationToken);
        }

        return result!;
    }

    /// <summary>
    /// Links the material to the class and tells its students. Inside the library transaction, one read confirms the
    /// actor still teaches the class, whether the material is already linked, and who is enrolled.
    /// </summary>
    private static async Task AttachToClassAsync(IApplicationDbContext context, Material material,
        long? classId, long actorId, IAppNotificationPublisher? publisher, CancellationToken cancellationToken)
    {
        if (!classId.HasValue)
            return;
        var id = classId.Value;
        var materialId = material.Id;
        var taught = context.Classes.AsNoTracking().Where(x => x.Id == id && x.MentorId == actorId);
        bool? alreadyLinked;
        List<long> studentIds = [];
        if (publisher is null)
        {
            alreadyLinked = await taught
                .Select(x => (bool?)(materialId != 0 && context.ClassMaterials.Any(m => m.ClassId == x.Id && m.MaterialId == materialId)))
                .SingleOrDefaultAsync(cancellationToken);
        }
        else
        {
            var row = await taught
                .Select(x => new
                {
                    Linked = materialId != 0 && context.ClassMaterials.Any(m => m.ClassId == x.Id && m.MaterialId == materialId),
                    Students = context.Enrollments
                        .Where(e => e.ClassId == x.Id && e.Status == EnrollmentStatus.Active && e.StudentId != actorId)
                        .Select(e => e.StudentId)
                        .ToList()
                })
                .SingleOrDefaultAsync(cancellationToken);
            alreadyLinked = row?.Linked;
            studentIds = row?.Students ?? [];
        }
        if (alreadyLinked is null)
            throw new ForbiddenAccessException("Only the assigned mentor may add class materials.");
        if (alreadyLinked.Value)
            return;

        var link = new ClassMaterial
        {
            ClassId = classId.Value,
            MaterialId = material.Id,
            AttachedBy = actorId
        };
        if (material.Id == 0)
            link.Material = material;
        context.ClassMaterials.Add(link);
        publisher?.EnqueueMany(
            studentIds,
            NotificationType.MaterialAdded,
            "Tài liệu học tập mới",
            $"Tài liệu \"{material.Title}\" đã được thêm vào lớp học.",
            "/student/courses");
    }

    private static MaterialDto ToDto(Material material, string skillName) => new(
        material.Id, material.Title, material.Description, material.FileType, material.FileSize,
        material.SkillAreaId, skillName, material.Level, material.ClassId, material.UploadedBy, material.CreatedAt)
    { FolderId = material.FolderId, IsShared = material.LibraryOwnerId == 0, UpdatedAt = material.UpdatedAt, IsArchived = material.ArchivedAt != null };
}
