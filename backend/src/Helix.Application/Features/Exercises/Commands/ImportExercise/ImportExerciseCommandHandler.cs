using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.Commands.ExtractExercise;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.Files;
using Helix.Domain.Entities;
using MediatR;
using System.Security.Cryptography;

namespace Helix.Application.Features.Exercises.Commands.ImportExercise;

// Stores the file and its readable text. Questions are extracted afterwards by ExtractExerciseBatchCommand,
// one bounded AI request at a time, so no background worker is needed.
public class ImportExerciseCommandHandler(IApplicationDbContext context, ICurrentUserService user,
    IFileStorageService storage, IExerciseSourceStorage sourceStorage, IExerciseSourceReader reader,
    IExerciseQuestionExtractor extractor) : IRequestHandler<ImportExerciseCommand, ExerciseImportResultDto>
{
    public async Task<ExerciseImportResultDto> Handle(ImportExerciseCommand request, CancellationToken cancellationToken)
    {
        var assignment = await ExerciseAccess.MentorAsync(context, user, request.AssignmentId, false, cancellationToken);
        ExerciseAccess.RequireDraft(assignment);
        var existing = assignment.Exercise;
        if (existing is not null)
        {
            if (request.ExpectedUpdatedAt is null) throw new ConflictException("Refresh the exercise before replacing its file.");
            ExerciseAccess.RequireVersion(existing, request.ExpectedUpdatedAt.Value);
            if (ExerciseExtractionState.IsRunning(existing))
                throw new ConflictException("Wait for the current file to finish reading before replacing it.", "EXERCISE_EXTRACTION_RUNNING");
        }
        var extension = Path.GetExtension(request.FileName).ToLowerInvariant();
        if (extension == ".doc")
            throw new ConflictException("Save the file as .docx in Word and upload it again.", "EXERCISE_LEGACY_WORD");
        if (extension is not (".pdf" or ".docx")) throw new Common.Exceptions.ValidationException("File", "Choose a PDF or DOCX file.");
        if (!extractor.IsConfigured) throw new ConflictException("AI question reading is not configured on this server.", "EXERCISE_AI_NOT_CONFIGURED");
        if (!request.Content.CanSeek || request.Content.Length != request.FileSize || request.Content.Length is < 5 or > ExerciseRules.MaxSourceBytes)
            throw new ConflictException("Choose a document up to 20 MB.", "EXERCISE_DOCUMENT_SIZE");

        request.Content.Position = 0;
        var bytes = new byte[request.Content.Length];
        await request.Content.ReadExactlyAsync(bytes, cancellationToken);
        var hash = Convert.ToHexString(SHA256.HashData(bytes));
        // Reading happens before anything is stored, so an unreadable file leaves the current exercise untouched.
        var pages = await reader.ReadAsync(bytes, request.FileName, cancellationToken);
        var batches = ExerciseExtraction.Batches(pages);
        var imageKeys = pages.Select(p => p.ImageKey).Where(k => k.Length > 0).ToList();
        if (batches.Count == 0)
        {
            await FileStorageCleanup.DeleteBestEffortAsync(storage, imageKeys);
            throw new ConflictException("No readable text was found in this file.", "EXERCISE_DOCUMENT_NO_TEXT");
        }

        string key;
        using (var upload = new MemoryStream(bytes, writable: false))
        {
            try
            {
                key = extension == ".docx" ? await sourceStorage.UploadWordAsync(upload, cancellationToken)
                    : await sourceStorage.UploadPdfAsync(upload, cancellationToken);
            }
            catch
            {
                await FileStorageCleanup.DeleteBestEffortAsync(storage, imageKeys);
                throw;
            }
        }
        var oldKeys = existing is null ? [] : new List<string> { existing.SourceKey };
        if (existing is not null)
        {
            oldKeys.AddRange(ExerciseJson.Pages(existing.PagesJson).Select(p => p.ImageKey).Where(k => k.Length > 0));
            if (existing.QuestionImagesJson is not null)
                oldKeys.AddRange(ExerciseJson.Read<Dictionary<string, string>>(existing.QuestionImagesJson).Values);
        }
        var exercise = existing ?? new AssignmentExercise { AssignmentId = assignment.Id };
        exercise.SourceKey = key;
        exercise.SourceName = Path.GetFileName(request.FileName);
        exercise.SourceSha256 = hash;
        exercise.Status = ExerciseExtractionState.Extracting;
        exercise.Failure = null;
        exercise.ProcessingStartedAt = null;
        exercise.PagesJson = ExerciseJson.Write(pages);
        exercise.DraftJson = ExerciseJson.Write(new ExerciseDraftDto([], [], "", 0));
        exercise.QuestionImagesJson = null;
        exercise.ApprovedAt = null;
        exercise.ApprovedBy = null;
        if (existing is null) context.AssignmentExercises.Add(exercise);
        // Touch parent version: concurrent assignment publication cannot bypass the import gate.
        assignment.UpdatedAt = DateTimeOffset.UtcNow;
        FileStorageCleanup.EnqueueAssignmentFiles(context, oldKeys.Where(oldKey => oldKey != key));
        try { await ExerciseAccess.SaveAsync(context, cancellationToken); }
        catch
        {
            await FileStorageCleanup.DeleteBestEffortAsync(storage, imageKeys.Append(key));
            throw;
        }
        await FileStorageCleanup.DeleteBestEffortAsync(storage, oldKeys.Where(k => k != key));
        return new(assignment.UpdatedAt, batches.Count, pages.Count(p => p.Method != ExerciseExtraction.ImageMethod));
    }
}
