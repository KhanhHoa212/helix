using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.ExerciseTemplates.Commands.DeleteExerciseTemplate;

public record DeleteExerciseTemplateCommand(long Id, DateTimeOffset ExpectedUpdatedAt) : IRequest;

public class DeleteExerciseTemplateCommandHandler : IRequestHandler<DeleteExerciseTemplateCommand>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;
    private readonly ILogger<DeleteExerciseTemplateCommandHandler> _logger;

    public DeleteExerciseTemplateCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService storage,
        ILogger<DeleteExerciseTemplateCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
        _logger = logger;
    }

    public async Task Handle(DeleteExerciseTemplateCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Mentor)
        {
            throw new ForbiddenAccessException("Only mentors can delete exercise templates.");
        }

        var template = await _context.ExerciseTemplates
            .SingleOrDefaultAsync(t => t.Id == request.Id, cancellationToken);

        if (template is null || template.OwnerId != actor.Id)
        {
            throw new NotFoundException(nameof(ExerciseTemplate), request.Id);
        }

        if (template.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The template was updated by another request. Refresh and try again.");
        }

        var keysToDelete = new List<string>();
        if (!string.IsNullOrWhiteSpace(template.SourceKey))
        {
            keysToDelete.Add(template.SourceKey);
        }

        if (!string.IsNullOrWhiteSpace(template.PagesJson))
        {
            try
            {
                var pages = ExerciseJson.Pages(template.PagesJson);
                foreach (var page in pages)
                {
                    if (page is null)
                        throw new JsonException("Stored page reference is null.");
                    if (!string.IsNullOrWhiteSpace(page.ImageKey))
                    {
                        keysToDelete.Add(page.ImageKey);
                    }
                }
            }
            catch (Exception ex) when (ex is JsonException or InvalidOperationException)
            {
                _logger.LogWarning(ex, "Failed to parse pages JSON for template {TemplateId} during deletion", template.Id);
                throw new ConflictException("The template's stored file references are invalid. Repair them before deleting the template.", ex);
            }
        }

        if (!string.IsNullOrWhiteSpace(template.QuestionImagesJson))
        {
            try
            {
                var questionImages = ExerciseJson.Read<Dictionary<string, string>>(template.QuestionImagesJson);
                foreach (var imgKey in questionImages.Values)
                {
                    if (!string.IsNullOrWhiteSpace(imgKey))
                    {
                        keysToDelete.Add(imgKey);
                    }
                }
            }
            catch (Exception ex) when (ex is JsonException or InvalidOperationException)
            {
                _logger.LogWarning(ex, "Failed to parse question images JSON for template {TemplateId} during deletion", template.Id);
                throw new ConflictException("The template's stored file references are invalid. Repair them before deleting the template.", ex);
            }
        }

        keysToDelete.AddRange(ExerciseAudio.Keys(template.DraftJson));
        _context.ExerciseTemplates.Remove(template);

        // Durable cleanup: enqueue all keys into AssignmentFileDeletions so failures are retried safely
        foreach (var key in keysToDelete.Distinct())
        {
            _context.AssignmentFileDeletions.Add(new AssignmentFileDeletion
            {
                StorageKey = key,
                RetryAt = DateTimeOffset.UtcNow
            });
        }

        await _context.SaveChangesAsync(cancellationToken);

        // Best effort immediate delete to avoid delaying until next background worker iteration
        foreach (var key in keysToDelete.Distinct())
        {
            try
            {
                var deleted = await _storage.DeleteFileAsync(key, cancellationToken);
                if (deleted)
                {
                    var queued = await _context.AssignmentFileDeletions
                        .FirstOrDefaultAsync(q => q.StorageKey == key, cancellationToken);
                    if (queued != null)
                    {
                        _context.AssignmentFileDeletions.Remove(queued);
                        await _context.SaveChangesAsync(cancellationToken);
                    }
                }
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                // The transaction already persisted the deletion queue. Leave it
                // for the worker and stop cloud calls after cancellation.
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Immediate delete failed for key {Key}; durable queue will retry.", key);
            }
        }
    }
}
