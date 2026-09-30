using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Files;
using Helix.Domain.Entities;
using MediatR;
using System.Security.Cryptography;

namespace Helix.Application.Features.Exercises.Commands.ImportExercise;

public record ImportExerciseCommand(long AssignmentId, string FileName, long FileSize, Stream Content,
    DateTimeOffset? ExpectedUpdatedAt = null) : IRequest;

public class ImportExerciseCommandValidator : AbstractValidator<ImportExerciseCommand>
{
    public ImportExerciseCommandValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.FileName).NotEmpty().MaximumLength(255).Must(name => Path.GetExtension(name)?.ToLowerInvariant() is ".pdf" or ".docx" or ".doc");
        RuleFor(x => x.FileSize).InclusiveBetween(5, ExerciseRules.MaxPdfBytes);
        RuleFor(x => x.Content).NotNull();
    }
}

public class ImportExerciseCommandHandler(IApplicationDbContext context, ICurrentUserService user,
    IFileStorageService storage, IExerciseSourceStorage sourceStorage, IExercisePdfService pdf, IExerciseWordService word) : IRequestHandler<ImportExerciseCommand>
{
    public async Task Handle(ImportExerciseCommand request, CancellationToken cancellationToken)
    {
        var assignment = await ExerciseAccess.MentorAsync(context, user, request.AssignmentId, false, cancellationToken);
        ExerciseAccess.RequireDraft(assignment);
        var existing = assignment.Exercise;
        if (existing is not null)
        {
            if (request.ExpectedUpdatedAt is null) throw new ConflictException("Refresh the exercise before replacing its file.");
            ExerciseAccess.RequireVersion(existing, request.ExpectedUpdatedAt.Value);
            if (existing.Status is "queued" or "processing") throw new ConflictException("Wait for conversion to finish before replacing the file.");
        }
        var extension = Path.GetExtension(request.FileName).ToLowerInvariant();
        if (extension is not (".pdf" or ".docx" or ".doc")) throw new Common.Exceptions.ValidationException("File", "Choose PDF, DOCX or DOC.");
        var isWord = extension == ".docx";
        var isLegacyWord = extension == ".doc";
        if (extension == ".pdf" && !pdf.IsConfigured) throw new ConflictException("Local OCR is not configured on this server.");
        if (!request.Content.CanSeek || request.Content.Length != request.FileSize || request.Content.Length is < 5 or > ExerciseRules.MaxPdfBytes)
            throw new Common.Exceptions.ValidationException("File", "Invalid document length or stream.");
        request.Content.Position = 0;
        var signature = new byte[5];
        await request.Content.ReadExactlyAsync(signature, cancellationToken);
        if (isWord) { request.Content.Position = 0; word.Validate(request.Content); }
        else if (isLegacyWord)
        {
            // Legacy binary Word is stored privately for manual authoring, never parsed or executed.
            if (request.FileSize < 8) throw new Common.Exceptions.ValidationException("File", "The file is not a legacy Word document.");
            var tail = new byte[3];
            await request.Content.ReadExactlyAsync(tail, cancellationToken);
            if (!signature.AsSpan().SequenceEqual(new byte[] { 0xD0, 0xCF, 0x11, 0xE0, 0xA1 }) ||
                !tail.AsSpan().SequenceEqual(new byte[] { 0xB1, 0x1A, 0xE1 }))
                throw new Common.Exceptions.ValidationException("File", "The file is not a legacy Word document.");
        }
        else if (!signature.AsSpan().SequenceEqual("%PDF-"u8))
            throw new Common.Exceptions.ValidationException("File", "The file is not a PDF.");
        request.Content.Position = 0;
        var hash = Convert.ToHexString(await SHA256.HashDataAsync(request.Content, cancellationToken));
        request.Content.Position = 0;
        var key = isWord ? await sourceStorage.UploadWordAsync(request.Content, cancellationToken)
            : isLegacyWord ? await sourceStorage.UploadLegacyWordAsync(request.Content, cancellationToken)
            : await sourceStorage.UploadPdfAsync(request.Content, cancellationToken);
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
        exercise.Status = "queued";
        exercise.Failure = null;
        exercise.ProcessingStartedAt = null;
        exercise.PagesJson = null;
        exercise.DraftJson = null;
        exercise.QuestionImagesJson = null;
        exercise.ApprovedAt = null;
        exercise.ApprovedBy = null;
        if (existing is null) context.AssignmentExercises.Add(exercise);
        // Touch parent version: concurrent assignment publication cannot bypass the import gate.
        assignment.UpdatedAt = DateTimeOffset.UtcNow;
        try { await ExerciseAccess.SaveAsync(context, cancellationToken); }
        catch
        {
            await FileStorageCleanup.DeleteBestEffortAsync(storage, [key]);
            throw;
        }
        await FileStorageCleanup.DeleteBestEffortAsync(storage, oldKeys.Where(k => k != key));
    }
}
