using FluentValidation;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.Files;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Exercises.Commands.ProcessExerciseImport;

// Internal worker command. Intentionally not exposed by any controller.
public record ProcessExerciseImportCommand(long ExerciseId) : IRequest;
public class ProcessExerciseImportCommandValidator : AbstractValidator<ProcessExerciseImportCommand>
{
    public ProcessExerciseImportCommandValidator() => RuleFor(x => x.ExerciseId).GreaterThan(0);
}
public class ProcessExerciseImportCommandHandler(IApplicationDbContext context, IExercisePdfService pdf, IExerciseWordService word,
    IFileStorageService storage, ILogger<ProcessExerciseImportCommandHandler> logger) : IRequestHandler<ProcessExerciseImportCommand>
{
    public async Task Handle(ProcessExerciseImportCommand request, CancellationToken cancellationToken)
    {
        var job = await context.AssignmentExercises.SingleOrDefaultAsync(e => e.Id == request.ExerciseId, cancellationToken);
        if (job is null || job.Status != "processing") return;
        IReadOnlyList<ExtractedExercisePage>? pages = null;
        try
        {
            var extension = Path.GetExtension(job.SourceName);
            var isWord = string.Equals(extension, ".docx", StringComparison.OrdinalIgnoreCase);
            var isLegacyWord = string.Equals(extension, ".doc", StringComparison.OrdinalIgnoreCase);
            pages = isWord ? await word.ExtractAsync(job.SourceKey, cancellationToken)
                : isLegacyWord
                    ? [new ExtractedExercisePage(1,
                        "Legacy Word cannot be converted automatically. Download the original file and add questions manually.",
                        "doc-manual", ["No questions were extracted from this legacy Word file."], "")]
                    : await pdf.ExtractAsync(job.SourceKey, cancellationToken);
            if (pages.Count is < 1 or > ExerciseRules.MaxPages || !pages.Select(p => p.Number).SequenceEqual(Enumerable.Range(1, pages.Count)))
                throw new InvalidOperationException("The extractor returned an invalid page sequence.");
            ExerciseDraftDto draft;
            if (!isWord && !isLegacyWord) draft = ExerciseDraftParser.Suggest(pages);
            else
            {
                try
                {
                    draft = pages[0].Method switch
                    {
                        "docx-hope-task" => HopeTaskWordParser.Suggest(pages),
                        "docx-verb-form" => VerbFormWordParser.Suggest(pages),
                        "doc-manual" => new([], [], ""),
                        "docx-manual" => new([], [], ""),
                        _ => WordExerciseParser.Suggest(pages)
                    };
                }
                catch (Exception e) when (e is WordExerciseFormatException or InvalidDataException)
                {
                    draft = new([], [], "");
                    logger.LogInformation("Word import {ExerciseId} needs manual question authoring ({ErrorType}).", job.Id, e.GetType().Name);
                }
            }
            pages = pages.Select(p => p with { Text = p.Method == "docx-hope-task" ? HopeTaskWordParser.ReadableSource(p.Text) : p.Text,
                Warnings = p.Warnings.Concat(new[] {
                draft.Questions.Any(q => q.SourcePage == p.Number)
                    ? "Partial suggestions only. Compare every exercise, subquestion, image and audio requirement; a suggestion count is not a completeness check."
                    : "No structured questions were detected on this page. Conversion is incomplete; add missing questions before publishing."
            }).ToArray() }).ToList();
            job.PagesJson = ExerciseJson.Write(pages);
            job.DraftJson = ExerciseJson.Write(draft);
            job.Status = "review";
            job.Failure = null;
            await context.SaveChangesAsync(cancellationToken);
        }
        catch (Exception exception)
        {
            logger.LogWarning("Exercise import {ExerciseId} failed ({ErrorType}).", job.Id, exception.GetType().Name);
            if (pages is not null) await FileStorageCleanup.DeleteBestEffortAsync(storage, pages.Select(p => p.ImageKey).Where(k => k.Length > 0));
            if (cancellationToken.IsCancellationRequested) throw; // Worker recovers expired claims on restart.
            job.PagesJson = null;
            job.DraftJson = null;
            job.Status = "failed";
            job.Failure = exception is WordExerciseFormatException format ? format.Message
                : "Could not process this file. Try again or replace it. PDF conversion requires configured OCR.";
            await context.SaveChangesAsync(cancellationToken);
        }
    }
}
