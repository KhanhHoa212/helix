using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.ExerciseTemplates.Commands.ProcessExerciseTemplateImport;

public class ProcessExerciseTemplateImportCommandHandler : IRequestHandler<ProcessExerciseTemplateImportCommand>
{
    private readonly IApplicationDbContext _context;
    private readonly IExercisePdfService _pdf;
    private readonly IExerciseWordService _word;
    private readonly ILogger<ProcessExerciseTemplateImportCommandHandler> _logger;

    public ProcessExerciseTemplateImportCommandHandler(
        IApplicationDbContext context,
        IExercisePdfService pdf,
        IExerciseWordService word,
        ILogger<ProcessExerciseTemplateImportCommandHandler> logger)
    {
        _context = context;
        _pdf = pdf;
        _word = word;
        _logger = logger;
    }

    public async Task Handle(ProcessExerciseTemplateImportCommand request, CancellationToken cancellationToken)
    {
        var template = await _context.ExerciseTemplates
            .SingleOrDefaultAsync(t => t.Id == request.TemplateId, cancellationToken);

        if (template is null || template.Status != "processing" || string.IsNullOrWhiteSpace(template.SourceKey))
        {
            return;
        }

        async Task RenewClaimAsync(CancellationToken token)
        {
            await _context.ExerciseTemplates
                .Where(t => t.Id == template.Id && t.Status == "processing")
                .ExecuteUpdateAsync(update => update.SetProperty(t => t.ProcessingStartedAt, DateTimeOffset.UtcNow), token);
        }

        try
        {
            var extension = Path.GetExtension(template.SourceName ?? template.SourceKey).ToLowerInvariant();
            IReadOnlyList<ExtractedExercisePage> pages;

            if (extension == ".docx")
            {
                pages = await _word.ExtractAsync(template.SourceKey, cancellationToken);
            }
            else if (extension == ".doc")
            {
                pages = [new ExtractedExercisePage(1,
                    "Legacy Word (.doc) cannot be converted automatically. Add questions manually.",
                    "doc-manual", ["No questions extracted"], "")];
            }
            else
            {
                pages = await _pdf.ExtractAsync(template.SourceKey, RenewClaimAsync, RenewClaimAsync, cancellationToken);
            }

            ExerciseDraftDto draft;
            if (extension is not (".docx" or ".doc"))
            {
                draft = ExerciseDraftParser.Suggest(pages);
            }
            else if (extension == ".doc")
            {
                draft = new ExerciseDraftDto([], [], "");
            }
            else
            {
                draft = (pages.Count > 0 ? pages[0].Method : "") switch
                {
                    "docx-hope-task" => HopeTaskWordParser.Suggest(pages),
                    "docx-verb-form" => VerbFormWordParser.Suggest(pages),
                    _ => WordExerciseParser.Suggest(pages)
                };
            }

            template.Status = "ready";
            template.PagesJson = ExerciseJson.Write(pages);
            template.DraftJson = ExerciseJson.Write(draft);
            template.QuestionImagesJson = "{}";
            template.Failure = null;
            template.UpdatedAt = DateTimeOffset.UtcNow;

            await _context.SaveChangesAsync(cancellationToken);
            _logger.LogInformation("Successfully processed exercise template {TemplateId} in background.", template.Id);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (DbUpdateConcurrencyException)
        {
            // A retry, expiry or deletion superseded this worker's claim.
            // Never overwrite the newer state with the stale result.
            _logger.LogInformation("Template {TemplateId} changed while processing; discarding stale result.", template.Id);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Background conversion failed for exercise template {TemplateId}", template.Id);
            template.Status = "failed";
            template.Failure = "Conversion failed. Retry the import or use another file.";
            template.UpdatedAt = DateTimeOffset.UtcNow;
            await _context.SaveChangesAsync(cancellationToken);
        }
    }
}
