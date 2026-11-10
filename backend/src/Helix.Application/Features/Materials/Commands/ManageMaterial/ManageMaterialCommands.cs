using System.Security.Cryptography;
using System.Text;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Files;
using Helix.Application.Features.Materials.Commands.CreateMaterial;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Materials.Commands.ManageMaterial;

public record UpdateMaterialCommand(long MaterialId, string Title, string? Description, int SkillAreaId, MaterialLevel Level,
    DateTimeOffset ExpectedUpdatedAt, bool ReplaceSource = false, FileType FileType = FileType.Link,
    Stream? FileStream = null, string? FileName = null, string? ContentType = null, long? FileSize = null, string? ExternalUrl = null) : IRequest;
public record ArchiveMaterialCommand(long MaterialId, bool Archived, DateTimeOffset ExpectedUpdatedAt) : IRequest;
public class UpdateMaterialCommandValidator : AbstractValidator<UpdateMaterialCommand>
{
    public UpdateMaterialCommandValidator()
    {
        RuleFor(x => x.MaterialId).GreaterThan(0);
        RuleFor(x => x.Title).NotEmpty().MaximumLength(255)
            .Must(x => x != null && MaterialLibraryAccess.NormalizeName(x).Length <= 255);
        RuleFor(x => x.Description).MaximumLength(5000);
        RuleFor(x => x.SkillAreaId).GreaterThan(0);
        RuleFor(x => x.Level).IsInEnum();
        RuleFor(x => x.ExpectedUpdatedAt).NotEqual(default(DateTimeOffset));
        RuleFor(x => new CreateMaterialCommand(null, x.Title, x.Description, x.FileType, x.SkillAreaId, x.Level,
            x.FileStream, x.FileName, x.ContentType, x.FileSize, x.ExternalUrl)).SetValidator(new CreateMaterialCommandValidator()).When(x => x.ReplaceSource);
    }
}
public class ArchiveMaterialCommandValidator : AbstractValidator<ArchiveMaterialCommand>
{
    public ArchiveMaterialCommandValidator()
    {
        RuleFor(x => x.MaterialId).GreaterThan(0);
        RuleFor(x => x.ExpectedUpdatedAt).NotEqual(default(DateTimeOffset));
    }
}
internal static class MaterialManagementAccess
{
    public static async Task<(Material Material, long Owner, AuthenticatedActor Actor)> RequireAsync(
        IApplicationDbContext context, ICurrentUserService user, long id, CancellationToken token, bool tracking = false)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, user, token);
        var query = context.Materials.Include(m => m.Class);
        var material = await (tracking ? query.AsTracking() : query.AsNoTracking()).SingleOrDefaultAsync(m => m.Id == id, token)
            ?? throw new NotFoundException(nameof(Material), id);
        var owner = material.LibraryOwnerId.HasValue
            ? MaterialLibraryAccess.Owner(actor, material.LibraryOwnerId == 0, write: true) : actor.Id;
        if (material.LibraryOwnerId.HasValue ? material.LibraryOwnerId != owner
            : actor.Role != UserRole.Mentor || material.UploadedBy != actor.Id && material.Class?.MentorId != actor.Id)
            throw new ForbiddenAccessException("You may manage only your own or authorized shared materials.");
        return (material, owner, actor);
    }
}
public class UpdateMaterialCommandHandler(IApplicationDbContext context, ICurrentUserService user,
    IFileStorageService storage, IAssetReconciliationService reconciliation,
    ILogger<UpdateMaterialCommandHandler> logger) : IRequestHandler<UpdateMaterialCommand>
{
    public async Task Handle(UpdateMaterialCommand request, CancellationToken token)
    {
        var (_, owner, _) = await MaterialManagementAccess.RequireAsync(context, user, request.MaterialId, token);
        long? logId = null;
        string? key = null;
        using var content = new MemoryStream();
        string? hash = null;
        if (request.ReplaceSource)
        {
            if (request.FileType == FileType.Link)
            {
                key = request.ExternalUrl!.Trim();
                hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(key))).ToLowerInvariant();
            }
            else
            {
                var buffer = new byte[81920];
                int read;
                while ((read = await request.FileStream!.ReadAsync(buffer, token)) > 0)
                {
                    if (content.Length + read > FileUploadPolicy.MaxFileSizeBytes) throw new ConflictException("The file exceeds the upload size limit.");
                    await content.WriteAsync(buffer.AsMemory(0, read), token);
                }
                if (content.Length != request.FileSize) throw new ConflictException("The uploaded file size does not match the request.");
                if (request.FileType == FileType.Audio)
                    await Helix.Application.Features.Exercises.ExerciseAudio.ValidateContentAsync(content, request.FileName!, content.Length, token);
                content.Position = 0;
                hash = Convert.ToHexString(SHA256.HashData(content.GetBuffer().AsSpan(0, (int)content.Length))).ToLowerInvariant();
                key = storage.GenerateStorageKey(request.FileName!);
                logId = await reconciliation.RecordOperationAsync("upload", key, null, request.MaterialId, "material", token);
            }
        }
        try
        {
            await context.ExecuteMaterialLibraryAsync(owner, async locked =>
            {
                var (material, _, _) = await MaterialManagementAccess.RequireAsync(context, user, request.MaterialId, locked, tracking: true);
                if (material.UpdatedAt != request.ExpectedUpdatedAt) throw new ConflictException("The material changed. Refresh and try again.");
                if (material.ArchivedAt != null) throw new ConflictException("Restore the archived material before editing it.");
                if (!await context.SkillAreas.AnyAsync(s => s.Id == request.SkillAreaId, locked)) throw new NotFoundException(nameof(SkillArea), request.SkillAreaId);
                var name = MaterialLibraryAccess.NormalizeName(request.Title);
                if (material.LibraryOwnerId.HasValue && await context.Materials.AnyAsync(m => m.Id != material.Id && m.LibraryOwnerId == owner
                    && (m.FolderId == material.FolderId && m.NormalizedName == name || hash != null && m.ContentHash == hash), locked))
                    throw new ConflictException("Another material already has this name or content in your library.");
                if (request.ReplaceSource)
                {
                    if (logId.HasValue)
                        await storage.UploadFileAtKeyAsync(content, request.FileName!, request.FileType switch { FileType.Pdf => "application/pdf", FileType.Docx => "application/vnd.openxmlformats-officedocument.wordprocessingml.document", FileType.Audio => Helix.Application.Features.Exercises.ExerciseAudio.ContentType(request.FileName)!, _ => "video/mp4" }, key!, locked);
                    if (material.FileType != FileType.Link && material.FileUrl != key && !await context.Materials.AsNoTracking().AnyAsync(m => m.Id != material.Id && m.FileUrl == material.FileUrl, locked))
                        FileStorageCleanup.EnqueueAssignmentFiles(context, [material.FileUrl]);
                    material.FileUrl = key!;
                    material.FileType = request.FileType;
                    material.FileSize = request.FileType == FileType.Link ? null : content.Length;
                    material.ContentHash = hash;
                }
                material.Title = request.Title.Trim();
                material.Description = request.Description?.Trim();
                material.NormalizedName = name;
                material.SkillAreaId = request.SkillAreaId;
                material.Level = request.Level;
                await context.SaveChangesAsync(locked);
            }, token);
        }
        catch (Exception exception)
        {
            context.DiscardTrackedChanges();
            if (logId.HasValue)
            {
                // A journal failure must not hide the business/database exception.
                try { await reconciliation.MarkFailedAndCleanupAsync(logId.Value, "Material replacement failed.", CancellationToken.None); }
                catch (Exception cleanupException)
                {
                    logger.LogWarning(cleanupException, "Material {MaterialId} replacement cleanup remains pending for operation {OperationId}.", request.MaterialId, logId.Value);
                }
            }
            if (exception is DbUpdateConcurrencyException)
                throw new ConflictException("The material changed. Refresh and try again.", exception);
            throw;
        }
        if (logId.HasValue)
        {
            try { await reconciliation.MarkCompletedAsync(logId.Value, CancellationToken.None); }
            catch (Exception journalException)
            {
                logger.LogWarning(journalException, "Material {MaterialId} was saved; reconciliation operation {OperationId} completion remains pending.", request.MaterialId, logId.Value);
            }
        }
    }
}
public class ArchiveMaterialCommandHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<ArchiveMaterialCommand>
{
    public async Task Handle(ArchiveMaterialCommand request, CancellationToken token)
    {
        var (_, owner, _) = await MaterialManagementAccess.RequireAsync(context, user, request.MaterialId, token);
        await context.ExecuteMaterialLibraryAsync(owner, async locked =>
        {
            var (material, _, actor) = await MaterialManagementAccess.RequireAsync(context, user, request.MaterialId, locked, tracking: true);
            if (material.UpdatedAt != request.ExpectedUpdatedAt) throw new ConflictException("The material changed. Refresh and try again.");
            material.ArchivedAt = request.Archived ? new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc)) : null;
            material.ArchivedBy = request.Archived ? actor.Id : null;
            try { await context.SaveChangesAsync(locked); }
            catch (DbUpdateConcurrencyException exception) { throw new ConflictException("The material changed. Refresh and try again.", exception); }
        }, token);
    }
}
