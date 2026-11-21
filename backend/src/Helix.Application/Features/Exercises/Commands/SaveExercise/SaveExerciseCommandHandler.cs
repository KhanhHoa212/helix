using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.Files;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Exercises.Commands.SaveExercise;

public class SaveExerciseCommandHandler(IApplicationDbContext context, ICurrentUserService user,
    IFileStorageService storage) : IRequestHandler<SaveExerciseCommand>
{
    public Task Handle(SaveExerciseCommand request, CancellationToken cancellationToken) =>
        context.ExecuteAssignmentRevisionAsync(request.AssignmentId, token => SaveLockedAsync(request, token), cancellationToken);

    private async Task SaveLockedAsync(SaveExerciseCommand request, CancellationToken cancellationToken)
    {
        var assignment = await ExerciseAccess.MentorAsync(context, user, request.AssignmentId, false, cancellationToken);
        ExerciseAccess.RequireDraft(assignment);
        var exercise = assignment.Exercise;
        var isNew = exercise is null;
        if (isNew)
        {
            if (assignment.UpdatedAt != request.ExpectedUpdatedAt)
                throw new ConflictException("The assignment changed. Refresh before creating its exercise.");
            exercise = new AssignmentExercise
            {
                Assignment = assignment,
                AssignmentId = assignment.Id,
                Status = "review",
                PagesJson = ExerciseJson.Write(new[] { new ExtractedExercisePage(1, "", "manual", [], "") })
            };
        }
        else ExerciseAccess.RequireVersion(exercise!, request.ExpectedUpdatedAt);
        if (ExtractExercise.ExerciseExtractionState.IsRunning(exercise!))
            throw new ConflictException("Wait for the file to finish reading before editing.", "EXERCISE_EXTRACTION_RUNNING");
        // Saving while reading is paused keeps the questions found so far and ends the reading.
        if (exercise!.Status == ExtractExercise.ExerciseExtractionState.Extracting) exercise.Status = "review";
        if (exercise.Status is not ("review" or "approved")) throw new ConflictException("Wait for the file to finish reading before editing.");
        var pages = ExerciseJson.Pages(exercise.PagesJson);
        // Keep teacher-entered weighting when it totals the assignment score; otherwise
        // distribute the score automatically so a valid worksheet needs no points setup.
        var inputDraft = request.Draft with
        {
            ReviewedPages = request.Draft.ReviewedPages ?? [],
            CoverageNotes = request.Draft.CoverageNotes ?? ""
        };
        var draft = request.Approve ? ExerciseRules.BalancePoints(inputDraft, assignment.MaxScore) : inputDraft;
        await ExerciseAudio.ValidateReferencesAsync(context, assignment.Id, draft, cancellationToken);
        var oldImages = exercise.QuestionImagesJson is null ? [] : ExerciseJson.Read<Dictionary<string, string>>(exercise.QuestionImagesJson).Values.ToList();
        var newImages = new Dictionary<string, string>();
        if (request.Approve)
        {
            var errors = ExerciseRules.PublicationErrors(draft, pages.Count, assignment.MaxScore);
            if (errors.Count > 0) throw new Common.Exceptions.ValidationException("Draft", string.Join("\n", errors));
        }
        try
        {
            if (request.Approve)
                foreach (var question in draft.Questions.Where(q => q.Image is not null))
                {
                    var region = question.Image!;
                    var source = pages.Single(p => p.Number == region.Page);
                    // Only whole images embedded in the Word file can be attached; text sections have no picture.
                    if (string.IsNullOrEmpty(source.ImageKey) || source.Method != ExerciseExtraction.ImageMethod)
                        throw new Common.Exceptions.ValidationException("Draft", "Attach an image taken from the Word file.");
                    newImages.Add(question.Id, await storage.CopyFileAsync(source.ImageKey,
                        "exercise-question" + Path.GetExtension(source.ImageKey), cancellationToken));
                }
            // Saving any edit revokes previous approval. Approval is never carried over implicitly.
            exercise.DraftJson = ExerciseJson.Write(draft);
            exercise.QuestionImagesJson = ExerciseJson.Write(newImages);
            exercise.Status = request.Approve ? "approved" : "review";
            exercise.ApprovedAt = request.Approve ? DateTimeOffset.UtcNow : null;
            exercise.ApprovedBy = request.Approve ? assignment.Class.MentorId : null;
            if (isNew)
            {
                assignment.Exercise = exercise;
                context.AssignmentExercises.Add(exercise);
            }
            // Invalidate feedback if question content changed (FR-07, BR-19)
            if (context.ExerciseQuestionFeedbacks is not null)
            {
                var feedbacks = await context.ExerciseQuestionFeedbacks
                    .Include(f => f.Versions)
                    .Where(f => f.AssignmentId == assignment.Id)
                    .ToListAsync(cancellationToken);

                if (feedbacks.Count > 0)
                {
                    var actor = await CurrentActorResolver.GetRequiredAsync(context, user, cancellationToken);
                    var questionDict = draft.Questions.ToDictionary(q => q.Id, StringComparer.Ordinal);
                    foreach (var fb in feedbacks)
                    {
                        if (questionDict.TryGetValue(fb.QuestionId, out var q))
                        {
                            var newHash = QuestionHasher.ComputeHash(q);
                            if (newHash != fb.QuestionHash && fb.Status is QuestionFeedbackStatus.Approved or QuestionFeedbackStatus.Pending)
                            {
                                fb.Status = QuestionFeedbackStatus.NeedsReview;
                                // F-03: Do NOT rebind fb.QuestionHash to newHash before approval!
                                // Keeping the old QuestionHash ensures Approve will fail with ConflictException (409)
                                // until new feedback is generated or edited for the changed question.
                                fb.ApprovedBy = null;
                                fb.ApprovedAt = null;
                                fb.RejectionReason = null;

                                var snapshotContent = fb.MentorContentJson ?? fb.AiContentJson ?? string.Empty;
                                fb.MentorContentJson = null;

                                var nextVersion = (short)(fb.Versions.Count + 1);
                                fb.Versions.Add(new ExerciseQuestionFeedbackVersion
                                {
                                    FeedbackId = fb.Id,
                                    VersionNumber = nextVersion,
                                    ContentJson = snapshotContent,
                                    StatusSnapshot = QuestionFeedbackStatus.NeedsReview.ToString().ToLowerInvariant(),
                                    SourceSnapshot = fb.Source,
                                    ChangedBy = actor.Id,
                                    ChangeType = FeedbackChangeType.NeedsReview,
                                    ChangeNote = "Question content modified in exercise edit",
                                    CreatedAt = DateTimeOffset.UtcNow
                                });
                            }
                        }
                        else if (fb.Status is QuestionFeedbackStatus.Approved or QuestionFeedbackStatus.Pending)
                        {
                            fb.Status = QuestionFeedbackStatus.NeedsReview;
                            fb.ApprovedBy = null;
                            fb.ApprovedAt = null;
                            fb.RejectionReason = null;

                            var snapshotContent = fb.MentorContentJson ?? fb.AiContentJson ?? string.Empty;
                            fb.MentorContentJson = null;

                            var nextVersion = (short)(fb.Versions.Count + 1);
                            fb.Versions.Add(new ExerciseQuestionFeedbackVersion
                            {
                                FeedbackId = fb.Id,
                                VersionNumber = nextVersion,
                                ContentJson = snapshotContent,
                                StatusSnapshot = QuestionFeedbackStatus.NeedsReview.ToString().ToLowerInvariant(),
                                SourceSnapshot = fb.Source,
                                ChangedBy = actor.Id,
                                ChangeType = FeedbackChangeType.NeedsReview,
                                ChangeNote = "Question removed from exercise draft",
                                CreatedAt = DateTimeOffset.UtcNow
                            });
                        }
                    }
                }
            }

            assignment.UpdatedAt = DateTimeOffset.UtcNow;
            FileStorageCleanup.EnqueueAssignmentFiles(context, oldImages);
            await ExerciseAccess.SaveAsync(context, cancellationToken);
        }
        catch
        {
            await FileStorageCleanup.DeleteBestEffortAsync(storage, newImages.Values);
            throw;
        }
        // The existing durable queue deletes old images after the enclosing unit
        // of work commits. Immediate deletion here would break a rolled-back publish.
    }
}
