using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.ExerciseTemplates.Commands.AssignTemplateToSession;

public record AssignTemplateToSessionCommand(
    long TemplateId,
    long ClassId,
    long? SessionId,
    string Title,
    DateTimeOffset Deadline,
    string IdempotencyKey) : IRequest<AssignmentDto>;

public class AssignTemplateToSessionCommandHandler : IRequestHandler<AssignTemplateToSessionCommand, AssignmentDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;
    private readonly IAssetReconciliationService _reconciliation;
    private readonly IDateTimeService _clock;
    private readonly ILogger<AssignTemplateToSessionCommandHandler> _logger;

    public AssignTemplateToSessionCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService storage,
        IAssetReconciliationService reconciliation,
        IDateTimeService clock,
        ILogger<AssignTemplateToSessionCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
        _reconciliation = reconciliation;
        _clock = clock;
        _logger = logger;
    }

    public async Task<AssignmentDto> Handle(AssignTemplateToSessionCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Mentor)
        {
            throw new ForbiddenAccessException("Only mentors can assign exercise templates.");
        }

        var classInfo = await _context.Classes
            .AsNoTracking()
            .Where(c => c.Id == request.ClassId)
            .Select(c => new { c.Id, c.Name, c.MentorId, c.Status })
            .SingleOrDefaultAsync(cancellationToken);

        if (classInfo is null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        AssignmentAccess.RequireAssignedMentor(actor, classInfo.MentorId);

        if (classInfo.Status is ClassStatus.Completed or ClassStatus.Archived)
        {
            throw new ConflictException("Assignments cannot be created for a completed or archived class.");
        }

        string? sessionTitle = null;
        if (request.SessionId.HasValue)
        {
            var session = await _context.Sessions
                .AsNoTracking()
                .Where(s => s.Id == request.SessionId.Value && s.ClassId == request.ClassId)
                .Select(s => new { s.Id, s.Title })
                .SingleOrDefaultAsync(cancellationToken);

            if (session is null)
            {
                throw new NotFoundException(nameof(Session), request.SessionId.Value);
            }

            sessionTitle = session.Title;
        }

        var template = await _context.ExerciseTemplates
            .AsNoTracking()
            .Include(t => t.SkillArea)
            .SingleOrDefaultAsync(t => t.Id == request.TemplateId, cancellationToken);

        if (template is null || template.OwnerId != actor.Id)
        {
            throw new NotFoundException(nameof(ExerciseTemplate), request.TemplateId);
        }

        if (template.Status != "ready")
        {
            throw new ConflictException("Only ready templates can be assigned to a class.");
        }

        // Server-side Idempotency check:
        string? cleanIdempotencyKey = !string.IsNullOrWhiteSpace(request.IdempotencyKey)
            ? (request.IdempotencyKey.Trim().Length > 128 ? request.IdempotencyKey.Trim()[..128] : request.IdempotencyKey.Trim())
            : null;

        if (cleanIdempotencyKey != null)
        {
            var existingAssignment = await _context.Assignments
                .Include(a => a.Class)
                .Include(a => a.SkillArea)
                .Include(a => a.Session)
                .FirstOrDefaultAsync(a => a.ClassId == request.ClassId && a.IdempotencyKey == cleanIdempotencyKey, cancellationToken);

            if (existingAssignment != null)
            {
                var currentTime = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
                return AssignmentMapping.ToDto(existingAssignment, classInfo.Name, existingAssignment.SkillArea.Name, currentTime, sessionTitle) with
                {
                    HasInteractiveExercise = true
                };
            }
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        var assignment = new Assignment
        {
            ClassId = request.ClassId,
            SessionId = request.SessionId,
            Title = request.Title.Trim(),
            IdempotencyKey = cleanIdempotencyKey,
            SkillAreaId = template.SkillAreaId,
            Deadline = request.Deadline.ToUniversalTime(),
            MaxScore = 100,
            Status = AssignmentStatus.Draft,
            AllowLateSubmission = false,
            LatePenaltyPercent = 0,
            AllowResubmission = false,
            MaxResubmissionCount = 0,
            MaxSubmissionFiles = 1,
            ShowScoreImmediately = true,
            ShowFeedbackImmediately = true,
            CreatedBy = actor.Id,
            CreatedAt = now,
            UpdatedAt = now
        };

        var copiedLogs = new List<long>();
        bool committed = false;
        try
        {
            string? newSourceKey = null;
            if (!string.IsNullOrWhiteSpace(template.SourceKey))
            {
                var fileName = string.IsNullOrWhiteSpace(template.SourceName) ? "source-document" : template.SourceName;
                newSourceKey = _storage.GenerateStorageKey(fileName);
                var logId = await _reconciliation.RecordOperationAsync("copy", newSourceKey, template.SourceKey, null, "assignment", cancellationToken);
                copiedLogs.Add(logId);
                await _storage.CopyFileAsync(template.SourceKey, newSourceKey, cancellationToken);
            }

            var copiedPages = new List<ExtractedExercisePage>();
            if (!string.IsNullOrWhiteSpace(template.PagesJson))
            {
                var pages = ExerciseJson.Pages(template.PagesJson);
                foreach (var page in pages)
                {
                    var pageImageKey = string.Empty;
                    if (!string.IsNullOrWhiteSpace(page.ImageKey))
                    {
                        pageImageKey = _storage.GenerateStorageKey($"exercise-page-{page.Number}.png");
                        var logId = await _reconciliation.RecordOperationAsync("copy", pageImageKey, page.ImageKey, null, "assignment", cancellationToken);
                        copiedLogs.Add(logId);
                        await _storage.CopyFileAsync(page.ImageKey, pageImageKey, cancellationToken);
                    }
                    copiedPages.Add(page with { ImageKey = pageImageKey });
                }
            }

            var copiedQuestionImages = new Dictionary<string, string>();
            var draftJson = template.DraftJson;
            if (!string.IsNullOrWhiteSpace(template.QuestionImagesJson))
            {
                    var sourceImages = ExerciseJson.Read<Dictionary<string, string>>(template.QuestionImagesJson);
                    foreach (var (qId, imgKey) in sourceImages)
                    {
                        if (!string.IsNullOrWhiteSpace(imgKey))
                        {
                            var newImgKey = _storage.GenerateStorageKey($"qimg-{qId}.png");
                            var logId = await _reconciliation.RecordOperationAsync("copy", newImgKey, imgKey, null, "assignment", cancellationToken);
                            copiedLogs.Add(logId);
                            await _storage.CopyFileAsync(imgKey, newImgKey, cancellationToken);
                            copiedQuestionImages[qId] = newImgKey;

                            if (draftJson != null && draftJson.Contains(imgKey))
                            {
                                draftJson = draftJson.Replace(imgKey, newImgKey);
                            }
                        }
                    }
            }

            if (ExerciseAudio.Keys(draftJson).Any())
            {
                var audioDraft = await ExerciseAudio.CopyAsync(ExerciseTemplateDraft.Parse(draftJson), _storage, _reconciliation,
                    copiedLogs, "assignment", cancellationToken);
                draftJson = ExerciseJson.Write(audioDraft);
                foreach (var audio in audioDraft.Questions.Where(q => q.Audio is not null).Select(q => q.Audio!).DistinctBy(a => a.StorageKey))
                    assignment.Attachments.Add(new AssignmentAttachment { FileName = audio.FileName, FileUrl = audio.StorageKey });
            }

            assignment.Exercise = new AssignmentExercise
            {
                SourceKey = newSourceKey ?? string.Empty,
                SourceName = template.SourceName ?? "template-source",
                SourceSha256 = template.SourceSha256 ?? string.Empty,
                Status = "review",
                PagesJson = ExerciseJson.Write(copiedPages),
                DraftJson = draftJson,
                QuestionImagesJson = ExerciseJson.Write(copiedQuestionImages)
            };

            _context.Assignments.Add(assignment);

            try
            {
                await _context.SaveChangesAsync(cancellationToken);
                committed = true;
            }
            catch (DbUpdateException ex) when (cleanIdempotencyKey != null)
            {
                _context.DiscardTrackedChanges();
                _logger.LogInformation(ex, "Concurrent duplicate assignment caught by unique constraint for class {ClassId} and key {Key}", request.ClassId, cleanIdempotencyKey);
                foreach (var logId in copiedLogs)
                {
                    try { await _reconciliation.MarkFailedAndCleanupAsync(logId, "Duplicate idempotency race", cancellationToken); }
                    catch (Exception cleanupEx) { _logger.LogWarning(cleanupEx, "Failed cleanup on race log {LogId}", logId); }
                }

                var wonAssignment = await _context.Assignments
                    .AsNoTracking()
                    .Include(a => a.Class)
                    .Include(a => a.SkillArea)
                    .Include(a => a.Session)
                    .FirstOrDefaultAsync(a => a.ClassId == request.ClassId && a.IdempotencyKey == cleanIdempotencyKey, cancellationToken);

                if (wonAssignment != null)
                {
                    var currentTime = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
                    return AssignmentMapping.ToDto(wonAssignment, classInfo.Name, wonAssignment.SkillArea.Name, currentTime, sessionTitle) with
                    {
                        HasInteractiveExercise = true
                    };
                }
                throw;
            }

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

            return AssignmentMapping.ToDto(assignment, classInfo.Name, template.SkillArea.Name, now, sessionTitle) with
            {
                HasInteractiveExercise = true
            };
        }
        catch (Exception ex)
        {
            if (!committed)
            {
                _context.DiscardTrackedChanges();
                _logger.LogError(ex, "Failed to copy assets when assigning template {TemplateId} to class {ClassId}. Cleaning up uncommitted files.", request.TemplateId, request.ClassId);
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
                _logger.LogWarning(ex, "Post-commit failure when assigning template {TemplateId}. Entities are saved; storage files will NOT be deleted.", request.TemplateId);
            }
            throw;
        }
    }
}
