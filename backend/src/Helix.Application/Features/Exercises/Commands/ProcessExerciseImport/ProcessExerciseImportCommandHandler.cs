using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.Files;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Exercises.Commands.ProcessExerciseImport;

public class ProcessExerciseImportCommandHandler(IApplicationDbContext context, IExercisePdfService pdf, IExerciseWordService word,
    IFileStorageService storage, ILogger<ProcessExerciseImportCommandHandler> logger) : IRequestHandler<ProcessExerciseImportCommand>
{
    public async Task Handle(ProcessExerciseImportCommand request, CancellationToken cancellationToken)
    {
        var job = await context.AssignmentExercises.SingleOrDefaultAsync(e => e.Id == request.ExerciseId, cancellationToken);
        if (job is null || job.Status != "processing") return;

        var claimUpdatedAt = job.UpdatedAt;
        var claimSourceKey = job.SourceKey;
        async Task RenewClaimAsync(CancellationToken token)
        {
            // Keep the concurrency token stable; only the lease timestamp moves.
            var affected = await context.AssignmentExercises
                .Where(e => e.Id == job.Id && e.Status == "processing" && e.SourceKey == claimSourceKey && e.UpdatedAt == claimUpdatedAt)
                .ExecuteUpdateAsync(update => update.SetProperty(e => e.ProcessingStartedAt, DateTimeOffset.UtcNow), token);
            if (affected == 0) throw new ExerciseImportClaimLostException();
        }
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
                    : await pdf.ExtractAsync(job.SourceKey, RenewClaimAsync, RenewClaimAsync, cancellationToken);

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

            var stillClaimed = await context.AssignmentExercises
                .AnyAsync(e => e.Id == job.Id && e.Status == "processing" && e.SourceKey == claimSourceKey && e.UpdatedAt == claimUpdatedAt, cancellationToken);
            if (!stillClaimed)
            {
                logger.LogWarning("Exercise import {ExerciseId} claim was lost or modified concurrently ({ClaimUpdatedAt}); skipping review commit.", job.Id, claimUpdatedAt);
                if (pages is not null) await FileStorageCleanup.DeleteBestEffortAsync(storage, pages.Select(p => p.ImageKey).Where(k => k.Length > 0));
                return;
            }

            job.PagesJson = ExerciseJson.Write(pages);
            job.DraftJson = ExerciseJson.Write(draft);
            job.Status = "review";
            job.Failure = null;
            job.ProcessingStartedAt = null;

            try
            {
                await context.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                logger.LogWarning("Exercise import {ExerciseId} concurrency conflict on save; skipping review commit.", job.Id);
                if (pages is not null) await FileStorageCleanup.DeleteBestEffortAsync(storage, pages.Select(p => p.ImageKey).Where(k => k.Length > 0));
                return;
            }
        }
        catch (Exception exception)
        {
            logger.LogWarning("Exercise import {ExerciseId} failed ({ErrorType}).", job.Id, exception.GetType().Name);
            if (pages is not null) await FileStorageCleanup.DeleteBestEffortAsync(storage, pages.Select(p => p.ImageKey).Where(k => k.Length > 0));
            if (cancellationToken.IsCancellationRequested || exception is ExerciseImportClaimLostException) return;

            job.PagesJson = null;
            job.DraftJson = null;
            job.Status = "failed";
            job.Failure = exception is WordExerciseFormatException format ? format.Message
                : "Could not process this file. Try again or replace it. PDF conversion requires configured OCR.";
            job.ProcessingStartedAt = null;
            try
            {
                await context.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException) { /* A newer claim owns this job. */ }
            catch (Exception ex)
            {
                logger.LogError(ex, "Failed to mark exercise import {ExerciseId} as failed.", job.Id);
            }
        }
    }
}

internal sealed class ExerciseImportClaimLostException : OperationCanceledException { }
