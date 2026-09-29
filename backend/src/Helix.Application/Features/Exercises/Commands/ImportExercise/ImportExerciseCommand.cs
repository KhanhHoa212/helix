using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Files;
using Helix.Domain.Entities;
using MediatR;
using System.Security.Cryptography;

namespace Helix.Application.Features.Exercises.Commands.ImportExercise;

public record ImportExerciseCommand(long AssignmentId, string FileName, long FileSize, Stream Content) : IRequest;

public class ImportExerciseCommandValidator : AbstractValidator<ImportExerciseCommand>
{
    public ImportExerciseCommandValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.FileName).NotEmpty().MaximumLength(255).Must(name => Path.GetExtension(name)?.ToLowerInvariant() is ".pdf" or ".docx");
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
        if (assignment.Exercise is not null) throw new ConflictException("An import already exists for this assignment. Retry or review it.");
        var extension = Path.GetExtension(request.FileName).ToLowerInvariant();
        if (extension is not (".pdf" or ".docx")) throw new Common.Exceptions.ValidationException("File", "Choose PDF or DOCX.");
        var isWord = extension == ".docx";
        if (!isWord && !pdf.IsConfigured) throw new ConflictException("Local OCR is not configured on this server.");
        if (!request.Content.CanSeek || request.Content.Length != request.FileSize || request.Content.Length is < 5 or > ExerciseRules.MaxPdfBytes)
            throw new Common.Exceptions.ValidationException("File", "Invalid document length or stream.");
        request.Content.Position = 0;
        var signature = new byte[5];
        await request.Content.ReadExactlyAsync(signature, cancellationToken);
        if (isWord) { request.Content.Position = 0; word.Validate(request.Content); }
        else if (!signature.AsSpan().SequenceEqual("%PDF-"u8))
            throw new Common.Exceptions.ValidationException("File", "The file is not a PDF.");
        request.Content.Position = 0;
        var hash = Convert.ToHexString(await SHA256.HashDataAsync(request.Content, cancellationToken));
        request.Content.Position = 0;
        var key = isWord ? await sourceStorage.UploadWordAsync(request.Content, cancellationToken)
            : await sourceStorage.UploadPdfAsync(request.Content, cancellationToken);
        var exercise = new AssignmentExercise
        {
            AssignmentId = assignment.Id, SourceKey = key,
            SourceName = Path.GetFileName(request.FileName), SourceSha256 = hash
        };
        context.AssignmentExercises.Add(exercise);
        // Touch parent version: concurrent assignment publication cannot bypass the import gate.
        assignment.UpdatedAt = DateTimeOffset.UtcNow;
        try { await ExerciseAccess.SaveAsync(context, cancellationToken); }
        catch
        {
            await FileStorageCleanup.DeleteBestEffortAsync(storage, [key]);
            throw;
        }
    }
}
