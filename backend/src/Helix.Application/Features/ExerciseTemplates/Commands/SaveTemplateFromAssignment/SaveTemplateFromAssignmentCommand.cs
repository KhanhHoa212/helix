using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.ExerciseTemplates.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.ExerciseTemplates.Commands.SaveTemplateFromAssignment;

public record SaveTemplateFromAssignmentCommand(long AssignmentId, string? Title = null) : IRequest<ExerciseTemplateDto>;

public class SaveTemplateFromAssignmentCommandHandler : IRequestHandler<SaveTemplateFromAssignmentCommand, ExerciseTemplateDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;
    private readonly IAssetReconciliationService _reconciliation;
    private readonly ILogger<SaveTemplateFromAssignmentCommandHandler> _logger;

    public SaveTemplateFromAssignmentCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService storage,
        IAssetReconciliationService reconciliation,
        ILogger<SaveTemplateFromAssignmentCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
        _reconciliation = reconciliation;
        _logger = logger;
    }

    public async Task<ExerciseTemplateDto> Handle(SaveTemplateFromAssignmentCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Mentor)
        {
            throw new ForbiddenAccessException("Only mentors can save exercise templates.");
        }

        var assignment = await _context.Assignments
            .Include(a => a.Class)
            .Include(a => a.SkillArea)
            .Include(a => a.Exercise)
            .SingleOrDefaultAsync(a => a.Id == request.AssignmentId, cancellationToken);

        if (assignment is null)
        {
            throw new NotFoundException(nameof(Assignment), request.AssignmentId);
        }

        AssignmentAccess.RequireAssignedMentor(actor, assignment.Class.MentorId);

        if (assignment.Exercise is null || assignment.Exercise.Status is not ("review" or "approved" or "ready"))
        {
            throw new ConflictException("The assignment does not have a ready exercise to save to library.");
        }

        var exercise = assignment.Exercise;
        var copiedLogs = new List<long>();
        string? newSourceKey = null;
        var copiedPages = new List<ExtractedExercisePage>();
        bool committed = false;

        try
        {
            if (!string.IsNullOrWhiteSpace(exercise.SourceKey))
            {
                var fileName = string.IsNullOrWhiteSpace(exercise.SourceName) ? "source-document" : exercise.SourceName;
                newSourceKey = _storage.GenerateStorageKey(fileName);
                var logId = await _reconciliation.RecordOperationAsync("copy", newSourceKey, exercise.SourceKey, null, "template", cancellationToken);
                copiedLogs.Add(logId);
                await _storage.CopyFileAsync(exercise.SourceKey, newSourceKey, cancellationToken);
            }

            if (!string.IsNullOrWhiteSpace(exercise.PagesJson))
            {
                var pages = ExerciseJson.Pages(exercise.PagesJson);
                foreach (var page in pages)
                {
                    var pageImageKey = string.Empty;
                    if (!string.IsNullOrWhiteSpace(page.ImageKey))
                    {
                        pageImageKey = _storage.GenerateStorageKey($"template-page-{page.Number}.png");
                        var logId = await _reconciliation.RecordOperationAsync("copy", pageImageKey, page.ImageKey, null, "template", cancellationToken);
                        copiedLogs.Add(logId);
                        await _storage.CopyFileAsync(page.ImageKey, pageImageKey, cancellationToken);
                    }
                    copiedPages.Add(page with { ImageKey = pageImageKey });
                }
            }

            var copiedQuestionImages = new Dictionary<string, string>();
            var draftJson = exercise.DraftJson ?? "{\"questions\":[],\"reviewedPages\":[]}";
            if (!string.IsNullOrWhiteSpace(exercise.QuestionImagesJson))
            {
                    var sourceImages = ExerciseJson.Read<Dictionary<string, string>>(exercise.QuestionImagesJson);
                    foreach (var (qId, imgKey) in sourceImages)
                    {
                        if (!string.IsNullOrWhiteSpace(imgKey))
                        {
                            var newImgKey = _storage.GenerateStorageKey($"template-qimg-{qId}.png");
                            var logId = await _reconciliation.RecordOperationAsync("copy", newImgKey, imgKey, null, "template", cancellationToken);
                            copiedLogs.Add(logId);
                            await _storage.CopyFileAsync(imgKey, newImgKey, cancellationToken);
                            copiedQuestionImages[qId] = newImgKey;

                            if (draftJson.Contains(imgKey))
                            {
                                draftJson = draftJson.Replace(imgKey, newImgKey);
                            }
                        }
                    }
            }

            if (ExerciseAudio.Keys(draftJson).Any())
                draftJson = ExerciseJson.Write(await ExerciseAudio.CopyAsync(ExerciseJson.Draft(draftJson), _storage, _reconciliation,
                    copiedLogs, "template", cancellationToken));

            var title = !string.IsNullOrWhiteSpace(request.Title)
                ? request.Title.Trim()
                : $"{assignment.Title} (Template)";

            var template = new ExerciseTemplate
            {
                OwnerId = actor.Id,
                Title = title,
                SkillAreaId = assignment.SkillAreaId,
                SchemaVersion = 1,
                DraftJson = draftJson,
                PagesJson = ExerciseJson.Write(copiedPages),
                QuestionImagesJson = ExerciseJson.Write(copiedQuestionImages),
                SourceKey = newSourceKey,
                SourceName = exercise.SourceName,
                SourceSha256 = exercise.SourceSha256,
                Status = "ready",
                CreatedAt = DateTimeOffset.UtcNow,
                UpdatedAt = DateTimeOffset.UtcNow
            };

            _context.ExerciseTemplates.Add(template);
            await _context.SaveChangesAsync(cancellationToken);
            committed = true;

            foreach (var logId in copiedLogs)
            {
                try
                {
                    await _reconciliation.MarkCompletedAsync(logId, cancellationToken);
                }
                catch (Exception logEx)
                {
                    _logger.LogWarning(logEx, "Failed to mark log {LogId} as completed post-commit", logId);
                }
            }

            var count = 0;
            try
            {
                count = ExerciseJson.Draft(template.DraftJson).Questions.Count;
            }
            catch
            {
                count = 0;
            }

            return new ExerciseTemplateDto(
                template.Id,
                template.Title,
                template.SkillAreaId,
                assignment.SkillArea.Name,
                template.Status,
                count,
                template.CreatedAt,
                template.UpdatedAt);
        }
        catch (Exception ex)
        {
            if (!committed)
            {
                _context.DiscardTrackedChanges();
                _logger.LogError(ex, "Failed to copy exercise assets to template for assignment {AssignmentId}. Initiating cleanup of uncommitted files.", request.AssignmentId);
                foreach (var logId in copiedLogs)
                {
                    try
                    {
                        await _reconciliation.MarkFailedAndCleanupAsync(logId, ex.Message, cancellationToken);
                    }
                    catch (Exception cleanupEx)
                    {
                        _logger.LogWarning(cleanupEx, "Failed cleanup on log {LogId}", logId);
                    }
                }
            }
            else
            {
                _logger.LogWarning(ex, "Post-commit failure for template from assignment {AssignmentId}. Assets are preserved.", request.AssignmentId);
            }
            throw;
        }
    }
}
