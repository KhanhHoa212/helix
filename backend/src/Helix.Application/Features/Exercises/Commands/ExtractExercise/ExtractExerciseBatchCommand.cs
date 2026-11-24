using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Exercises.Commands.ExtractExercise;

public record ExerciseExtractionProgressDto(string Status, int CompletedBatches, int TotalBatches,
    int QuestionCount, int NeedsReviewCount, DateTimeOffset UpdatedAt);

// Reads one batch of the uploaded file with AI and appends the questions to the draft. Batches run in order;
// a repeated request for a finished batch returns the current progress, so a retried request is harmless.
public record ExtractExerciseBatchCommand(long AssignmentId, int Batch) : IRequest<ExerciseExtractionProgressDto>;

// Stops reading the remaining batches and opens the questions found so far for review.
public record FinishExerciseExtractionCommand(long AssignmentId) : IRequest<ExerciseExtractionProgressDto>;

public static class ExerciseExtractionState
{
    // Stored as "processing": ck_assignment_exercises_status allows only queued/processing/review/failed/approved,
    // and the background worker that used "processing" no longer exists, so no database change is needed.
    public const string Extracting = "processing";
    // One batch must finish within the request budget; an older claim belongs to a request that has gone away.
    public static readonly TimeSpan Lease = TimeSpan.FromMinutes(4);
    public static readonly TimeSpan Budget = TimeSpan.FromSeconds(200);

    public static bool IsRunning(AssignmentExercise exercise) =>
        exercise.Status == Extracting && exercise.ProcessingStartedAt is { } started && started > DateTimeOffset.UtcNow - Lease;

    public static ExerciseExtractionProgressDto Progress(AssignmentExercise exercise)
    {
        var draft = ExerciseJson.Draft(exercise.DraftJson);
        var total = ExerciseExtraction.Batches(ExerciseJson.Pages(exercise.PagesJson)).Count;
        var done = exercise.Status == Extracting ? Math.Min(draft.ExtractedBatches ?? 0, total) : total;
        return new(exercise.Status, done, total, draft.Questions.Count,
            draft.Questions.Count(q => q.AnswerOrigin != ExerciseExtraction.OriginSource && q.Kind is not ("Essay" or "FillBlank")),
            exercise.UpdatedAt);
    }

    public static string Message(string code) => code switch
    {
        "EXERCISE_AI_NOT_CONFIGURED" => "AI question reading is not configured on this server.",
        "EXERCISE_AI_TIMEOUT" => "AI took too long to read this part. Try again.",
        "EXERCISE_AI_RATE_LIMITED" => "The AI service is busy. Wait a moment and try again.",
        "EXERCISE_AI_INVALID_OUTPUT" => "AI returned an unreadable answer for this part. Try again.",
        _ => "AI could not read this part of the file. Try again."
    };
}

public class ExtractExerciseBatchCommandHandler(IApplicationDbContext context, ICurrentUserService user,
    IExerciseQuestionExtractor extractor) : IRequestHandler<ExtractExerciseBatchCommand, ExerciseExtractionProgressDto>
{
    public async Task<ExerciseExtractionProgressDto> Handle(ExtractExerciseBatchCommand request, CancellationToken cancellationToken)
    {
        var assignment = await ExerciseAccess.MentorAsync(context, user, request.AssignmentId, false, cancellationToken);
        ExerciseAccess.RequireDraft(assignment);
        var exercise = ExerciseAccess.Required(assignment);
        if (exercise.Status != ExerciseExtractionState.Extracting) return ExerciseExtractionState.Progress(exercise);
        var draft = ExerciseJson.Draft(exercise.DraftJson);
        var pages = ExerciseJson.Pages(exercise.PagesJson);
        var batches = ExerciseExtraction.Batches(pages);
        var done = draft.ExtractedBatches ?? 0;
        if (batches.Count == 0)
        {
            // A file left "processing" by the removed OCR worker has no readable text to send to AI.
            exercise.Status = "failed";
            exercise.Failure = "Upload the exercise file again so AI can read it.";
            exercise.ProcessingStartedAt = null;
            await ExerciseAccess.SaveAsync(context, cancellationToken);
            return ExerciseExtractionState.Progress(exercise);
        }
        if (request.Batch < done) return ExerciseExtractionState.Progress(exercise);
        if (request.Batch != done || done >= batches.Count)
            throw new ConflictException("Refresh the exercise and continue reading from the next part.", "EXERCISE_BATCH_ORDER");
        if (ExerciseExtractionState.IsRunning(exercise))
            throw new ConflictException("This file is already being read.", "EXERCISE_EXTRACTION_RUNNING");

        // Claim the batch before the slow AI call; the concurrency token rejects a second claim.
        exercise.ProcessingStartedAt = DateTimeOffset.UtcNow;
        await ExerciseAccess.SaveAsync(context, cancellationToken);

        var batchPages = pages.Where(p => batches[done].Contains(p.Number)).ToList();
        ExerciseExtractionResult result;
        using (var budget = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken))
        {
            budget.CancelAfter(ExerciseExtractionState.Budget);
            try
            {
                result = await extractor.ExtractAsync(new(
                    batchPages.Select(p => new ExerciseExtractionSource(p.Number, p.Text)).ToArray(),
                    draft.Questions.TakeLast(60).Select(ExerciseExtraction.Stem).ToArray(),
                    ExerciseRules.MaxQuestions - draft.Questions.Count), budget.Token);
            }
            catch (OperationCanceledException) { result = new("", [], true, "EXERCISE_AI_TIMEOUT"); }
        }

        // The request may have been abandoned by the browser; the release still completes with its own short budget.
        using var finish = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        if (result.ErrorCode is not null)
        {
            exercise.ProcessingStartedAt = null;
            try { await context.SaveChangesAsync(finish.Token); } catch (DbUpdateConcurrencyException) { /* A newer upload owns it. */ }
            throw new ConflictException(ExerciseExtractionState.Message(result.ErrorCode), result.ErrorCode);
        }

        var added = ExerciseExtraction.Map(result.Questions, draft.Questions, batchPages, pages.Count);
        if (result.ExpectedQuestionCount is int expected && added.Count != expected || result.Partial)
        {
            exercise.ProcessingStartedAt = null;
            await context.SaveChangesAsync(finish.Token);
            throw new ConflictException("The extracted questions do not match the source. Read the file again; no incomplete batch was saved.", "EXERCISE_AI_INVALID_OUTPUT");
        }
        var completed = done + 1;
        exercise.DraftJson = ExerciseJson.Write(draft with
        {
            Questions = draft.Questions.Concat(added).ToArray(),
            ExtractedBatches = completed
        });
        if (completed >= batches.Count) exercise.Status = "review";
        exercise.ProcessingStartedAt = null;
        try { await context.SaveChangesAsync(finish.Token); }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The exercise changed while it was being read. Refresh and try again.", exception);
        }
        return ExerciseExtractionState.Progress(exercise);
    }
}

public class FinishExerciseExtractionCommandHandler(IApplicationDbContext context, ICurrentUserService user)
    : IRequestHandler<FinishExerciseExtractionCommand, ExerciseExtractionProgressDto>
{
    public async Task<ExerciseExtractionProgressDto> Handle(FinishExerciseExtractionCommand request, CancellationToken cancellationToken)
    {
        var assignment = await ExerciseAccess.MentorAsync(context, user, request.AssignmentId, false, cancellationToken);
        ExerciseAccess.RequireDraft(assignment);
        var exercise = ExerciseAccess.Required(assignment);
        if (exercise.Status != ExerciseExtractionState.Extracting) return ExerciseExtractionState.Progress(exercise);
        if (ExerciseExtractionState.IsRunning(exercise))
            throw new ConflictException("Wait for the current part to finish reading.", "EXERCISE_EXTRACTION_RUNNING");
        exercise.Status = "review";
        await ExerciseAccess.SaveAsync(context, cancellationToken);
        return ExerciseExtractionState.Progress(exercise);
    }
}
