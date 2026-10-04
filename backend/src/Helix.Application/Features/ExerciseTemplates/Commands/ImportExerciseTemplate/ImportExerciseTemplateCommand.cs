using System.Security.Cryptography;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.ExerciseTemplates.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.ExerciseTemplates.Commands.ImportExerciseTemplate;

public record ImportExerciseTemplateCommand(
    string Title,
    int SkillAreaId,
    string FileName,
    string ContentType,
    long FileSize,
    Stream FileStream) : IRequest<ExerciseTemplateDto>;

public class ImportExerciseTemplateCommandHandler : IRequestHandler<ImportExerciseTemplateCommand, ExerciseTemplateDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;
    private readonly IAssetReconciliationService _reconciliation;
    private readonly ILogger<ImportExerciseTemplateCommandHandler> _logger;

    public ImportExerciseTemplateCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService storage,
        IAssetReconciliationService reconciliation,
        ILogger<ImportExerciseTemplateCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
        _reconciliation = reconciliation;
        _logger = logger;
    }

    public async Task<ExerciseTemplateDto> Handle(ImportExerciseTemplateCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Mentor)
        {
            throw new ForbiddenAccessException("Only mentors can import exercise templates.");
        }

        var skill = await _context.SkillAreas
            .AsNoTracking()
            .SingleOrDefaultAsync(s => s.Id == request.SkillAreaId, cancellationToken);

        if (skill is null)
        {
            throw new NotFoundException(nameof(SkillArea), request.SkillAreaId);
        }

        var extension = Path.GetExtension(request.FileName).ToLowerInvariant();
        if (extension is not (".docx" or ".doc" or ".pdf"))
        {
            throw new ConflictException("Only .docx, .doc, and .pdf files are supported.");
        }

        if (string.IsNullOrWhiteSpace(request.Title) || request.Title.Trim().Length > 255 ||
            request.FileName.Length > 255 || request.FileSize < 5 || request.FileSize > ExerciseRules.MaxPdfBytes)
            throw new ConflictException("Provide a title up to 255 characters and a supported file within the upload size limit.");

        using var memoryStream = new MemoryStream();
        var buffer = new byte[81920];
        int read;
        while ((read = await request.FileStream.ReadAsync(buffer, cancellationToken)) > 0)
        {
            if (memoryStream.Length + read > ExerciseRules.MaxPdfBytes)
                throw new ConflictException("The file exceeds the upload size limit.");
            await memoryStream.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
        }
        if (memoryStream.Length != request.FileSize)
            throw new ConflictException("The uploaded file is incomplete. Please upload it again.");
        memoryStream.Position = 0;

        string sha256;
        using (var sha = SHA256.Create())
        {
            sha256 = Convert.ToHexString(sha.ComputeHash(memoryStream)).ToLowerInvariant();
        }
        memoryStream.Position = 0;

        var sourceKey = _storage.GenerateStorageKey(request.FileName);
        var logId = await _reconciliation.RecordOperationAsync("import", sourceKey, null, null, "template", cancellationToken);
        await _storage.UploadFileAtKeyAsync(memoryStream, request.FileName, request.ContentType, sourceKey, cancellationToken);

        var template = new ExerciseTemplate
        {
            OwnerId = actor.Id,
            Title = request.Title.Trim(),
            SkillAreaId = request.SkillAreaId,
            SchemaVersion = 1,
            SourceKey = sourceKey,
            SourceName = request.FileName,
            SourceSha256 = sha256,
            Status = "queued",
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow
        };

        _context.ExerciseTemplates.Add(template);
        await _context.SaveChangesAsync(cancellationToken);

        // Mark the upload log completed
        try
        {
            await _reconciliation.MarkCompletedAsync(logId, cancellationToken);
        }
        catch (Exception ex)
        {
            // The template is already durable; reconciliation will preserve its source.
            _logger.LogWarning(ex, "Could not complete upload journal for template {TemplateId}", template.Id);
        }

        _logger.LogInformation("Enqueued exercise template {TemplateId} for background extraction", template.Id);

        return new ExerciseTemplateDto(
            template.Id,
            template.Title,
            template.SkillAreaId,
            skill.Name,
            template.Status,
            0,
            template.CreatedAt,
            template.UpdatedAt);
    }
}
