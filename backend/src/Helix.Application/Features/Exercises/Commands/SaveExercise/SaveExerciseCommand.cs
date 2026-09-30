using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.Files;
using MediatR;

namespace Helix.Application.Features.Exercises.Commands.SaveExercise;

public record SaveExerciseCommand(long AssignmentId, DateTimeOffset ExpectedUpdatedAt, ExerciseDraftDto Draft, bool Approve) : IRequest;
public class SaveExerciseCommandValidator : AbstractValidator<SaveExerciseCommand>
{
    public SaveExerciseCommandValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.ExpectedUpdatedAt).NotEmpty();
        RuleFor(x => x.Draft).NotNull().Must(IsBoundedDraft).WithMessage("Invalid or oversized exercise draft.");
    }

    private static bool IsBoundedDraft(ExerciseDraftDto? draft) => draft is not null && draft.CoverageNotes is not null &&
        draft.CoverageNotes.Length <= 10000 && draft.ReviewedPages is not null && draft.ReviewedPages.Count <= ExerciseRules.MaxPages &&
        draft.Questions is not null && draft.Questions.Count <= ExerciseRules.MaxQuestions && draft.Questions.All(q => q is not null &&
            q.Id is not null && q.Id.Length <= 64 && q.Kind is not null && ExerciseRules.Kinds.Contains(q.Kind) &&
            q.Prompt is not null && q.Prompt.Length <= 10000 && q.Context is not null && q.Context.Length <= 30000 &&
            (q.Explanation is null || q.Explanation.Length <= 10000) && q.Points is >= 0 and <= 10000 &&
            (q.SourceAnswerEvidence is null || q.SourceAnswerEvidence.Length <= 5000) &&
            q.Options is not null && q.Options.Count <= 8 && q.Options.All(o => o is not null && o.Id is not null && o.Id.Length <= 64 && o.Text is not null && o.Text.Length <= 5000) &&
            q.AcceptedAnswers is not null && q.AcceptedAnswers.Count <= 20 && q.AcceptedAnswers.All(a => a is not null && a.Length <= 2000));
}

public class SaveExerciseCommandHandler(IApplicationDbContext context, ICurrentUserService user,
    IFileStorageService storage, IExercisePdfService pdf) : IRequestHandler<SaveExerciseCommand>
{
    public async Task Handle(SaveExerciseCommand request, CancellationToken cancellationToken)
    {
        var assignment = await ExerciseAccess.MentorAsync(context, user, request.AssignmentId, false, cancellationToken);
        ExerciseAccess.RequireDraft(assignment);
        var exercise = ExerciseAccess.Required(assignment);
        ExerciseAccess.RequireVersion(exercise, request.ExpectedUpdatedAt);
        if (exercise.Status is not ("review" or "approved")) throw new ConflictException("Wait for conversion to finish before editing.");
        var pages = ExerciseJson.Pages(exercise.PagesJson);
        // Keep teacher-entered weighting when it totals the assignment score; otherwise
        // distribute the score automatically so a valid worksheet needs no points setup.
        var draft = request.Approve ? ExerciseRules.BalancePoints(request.Draft, assignment.MaxScore) : request.Draft;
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
                    if (string.IsNullOrEmpty(pages.Single(p => p.Number == region.Page).ImageKey))
                        throw new Common.Exceptions.ValidationException("Draft", "Cannot crop a Word text section. Import a PDF for visual questions.");
                    newImages.Add(question.Id, await pdf.CropAsync(pages.Single(p => p.Number == region.Page).ImageKey, region, cancellationToken));
                }
            // Saving any edit revokes previous approval. Approval is never carried over implicitly.
            exercise.DraftJson = ExerciseJson.Write(draft);
            exercise.QuestionImagesJson = ExerciseJson.Write(newImages);
            exercise.Status = request.Approve ? "approved" : "review";
            exercise.ApprovedAt = request.Approve ? DateTimeOffset.UtcNow : null;
            exercise.ApprovedBy = request.Approve ? assignment.Class.MentorId : null;
            assignment.UpdatedAt = DateTimeOffset.UtcNow;
            await ExerciseAccess.SaveAsync(context, cancellationToken);
        }
        catch
        {
            await FileStorageCleanup.DeleteBestEffortAsync(storage, newImages.Values);
            throw;
        }
        await FileStorageCleanup.DeleteBestEffortAsync(storage, oldImages);
    }
}
