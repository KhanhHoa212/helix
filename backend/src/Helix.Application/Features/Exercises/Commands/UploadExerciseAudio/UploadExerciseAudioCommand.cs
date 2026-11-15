using FluentValidation;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Exercises.Commands.UploadExerciseAudio;

public record UploadExerciseAudioCommand(long AssignmentId, string FileName, long FileSize, Stream Content) : IRequest<ExerciseAudioDto>;

public class UploadExerciseAudioCommandValidator : AbstractValidator<UploadExerciseAudioCommand>
{
    public UploadExerciseAudioCommandValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.FileName).NotEmpty().MaximumLength(255)
            .Must(name => ExerciseAudio.ContentType(name) is not null).WithMessage("Choose an MP3, WAV, M4A or OGG audio file.");
        RuleFor(x => x.FileSize).GreaterThan(0).LessThanOrEqualTo(ExerciseAudio.MaxBytes);
        RuleFor(x => x.Content).NotNull();
    }
}

public class UploadExerciseAudioCommandHandler(IApplicationDbContext context, ICurrentUserService user,
    IFileStorageService storage, IAssetReconciliationService reconciliation, ILogger<UploadExerciseAudioCommandHandler> logger)
    : IRequestHandler<UploadExerciseAudioCommand, ExerciseAudioDto>
{
    public async Task<ExerciseAudioDto> Handle(UploadExerciseAudioCommand request, CancellationToken cancellationToken)
    {
        var assignment = await ExerciseAccess.MentorAsync(context, user, request.AssignmentId, true, cancellationToken);
        ExerciseAccess.RequireDraft(assignment);
        await ExerciseAudio.ValidateContentAsync(request.Content, request.FileName, request.FileSize, cancellationToken);
        var name = Path.GetFileName(request.FileName.Replace('\\', '/'));
        var key = storage.GenerateStorageKey(name);
        var logId = await reconciliation.RecordOperationAsync("upload", key, null, request.AssignmentId, "assignment", cancellationToken);
        try
        {
            await context.ExecuteAssignmentRevisionAsync(request.AssignmentId, async token =>
            {
                // Publication and deletion take this same parent lock. Recheck after waiting.
                var current = await ExerciseAccess.MentorAsync(context, user, request.AssignmentId, false, token);
                ExerciseAccess.RequireDraft(current);
                await storage.UploadFileAtKeyAsync(request.Content, name, ExerciseAudio.ContentType(name)!, key, token);
                context.AssignmentAttachments.Add(new AssignmentAttachment { AssignmentId = current.Id, FileName = name, FileUrl = key });
                await context.SaveChangesAsync(token);
            }, cancellationToken);
        }
        catch
        {
            // Cleanup saves its journal using this scoped context. Never let that
            // save retry the attachment left tracked by a failed transaction.
            context.DiscardTrackedChanges();
            try { await reconciliation.MarkFailedAndCleanupAsync(logId, "Exercise audio upload failed.", CancellationToken.None); }
            catch (Exception ex) { logger.LogWarning("Audio cleanup pending ({ErrorType}).", ex.GetType().Name); }
            throw;
        }
        // A journal delivery failure must never undo an already committed attachment.
        try { await reconciliation.MarkCompletedAsync(logId, cancellationToken); }
        catch (Exception ex) { logger.LogWarning("Audio journal completion pending ({ErrorType}).", ex.GetType().Name); }
        return new(key, name);
    }
}
