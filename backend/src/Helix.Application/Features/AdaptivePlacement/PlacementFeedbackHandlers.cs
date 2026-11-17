using System.Security.Cryptography;
using System.Text;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;

namespace Helix.Application.Features.AdaptivePlacement;

internal static class PlacementFeedbackPolicy
{
    internal const string PromptVersion = "placement-summary-v3";
    internal static string Language(string value) => value is "en" or "vi" ? value : throw Error("ADAPTIVE_LANGUAGE_INVALID");
    internal static PlacementFeedbackView View(PlacementResultFeedback? row, string language, IReadOnlyList<PlacementReviewItem>? review = null)
    {
        var content = row?.Status == "Completed" ? PlacementFeedbackText.Clean(Read<PlacementFeedbackContent>(row.SummaryJson)) : null;
        if (content is not null && review is not null) content = PlacementFeedbackText.Enrich(content, review);
        return new(row?.Status == "Generating" && row.LeaseUntil <= DateTimeOffset.UtcNow ? "Pending" : row?.Status ?? "Pending", language, row?.Model,
            content, row?.ErrorCode);
    }
}

public sealed class GetPlacementFeedbackHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<GetPlacementFeedbackQuery, PlacementFeedbackView>
{
    public async Task<PlacementFeedbackView> Handle(GetPlacementFeedbackQuery request, CancellationToken ct)
    {
        var language = PlacementFeedbackPolicy.Language(request.Language);
        await new GetAdaptivePlacementResultHandler(db, user).Handle(new(request.AttemptId), ct);
        var row = await (from feedback in db.PlacementResultFeedback.AsNoTracking()
            join result in db.ResultEstimates.AsNoTracking() on feedback.ResultEstimateId equals result.Id
            where result.AttemptId == request.AttemptId && result.IsCurrent && feedback.Language == language &&
                feedback.PromptVersion == PlacementFeedbackPolicy.PromptVersion select feedback).SingleOrDefaultAsync(ct);
        // The graded answers are only needed to describe the examples of a finished summary.
        var review = row?.Status == "Completed" ? await new GetPlacementReviewHandler(db, user).Handle(new(request.AttemptId), ct) : null;
        return PlacementFeedbackPolicy.View(row, language, review);
    }
}

public sealed class GeneratePlacementFeedbackHandler(IApplicationDbContext db, ICurrentUserService user, IPlacementFeedbackGenerator generator)
    : IRequestHandler<GeneratePlacementFeedbackCommand, PlacementFeedbackView>
{
    public async Task<PlacementFeedbackView> Handle(GeneratePlacementFeedbackCommand request, CancellationToken ct)
    {
        var language = PlacementFeedbackPolicy.Language(request.Language);
        var result = await new GetAdaptivePlacementResultHandler(db, user).Handle(new(request.AttemptId), ct);
        var review = await new GetPlacementReviewHandler(db, user).Handle(new(request.AttemptId), ct);
        if (review.All(item => item.Earned is null)) return new("Failed", language, null, null, "ADAPTIVE_NO_EVIDENCE");
        PlacementResultFeedback row = null!;
        DateTimeOffset? lease = null;
        await db.ExecutePlacementSessionAsync(result.StudentId, async token =>
        {
            var estimate = await db.ResultEstimates.AsNoTracking().SingleAsync(e => e.AttemptId == request.AttemptId && e.IsCurrent, token);
            row = await db.PlacementResultFeedback.AsNoTracking().SingleOrDefaultAsync(f => f.ResultEstimateId == estimate.Id &&
                f.Language == language && f.PromptVersion == PlacementFeedbackPolicy.PromptVersion, token) ?? new()
                { ResultEstimateId = estimate.Id, Language = language, PromptVersion = PlacementFeedbackPolicy.PromptVersion,
                  EvidenceFingerprint = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(estimate.EvidenceSummaryJson))) };
            if (row.Status == "Completed" || row.Status == "Generating" && row.LeaseUntil > DateTimeOffset.UtcNow) return;
            row.Status = "Generating";
            row.ErrorCode = null;
            row.LeaseUntil = DateTimeOffset.UtcNow.AddMinutes(4);
            lease = row.LeaseUntil;
            if (row.Id == 0)
            {
                db.PlacementResultFeedback.Add(row);
                await db.SaveChangesAsync(token);
            }
            else
                await db.PlacementResultFeedback.Where(f => f.Id == row.Id).ExecuteUpdateAsync(update => update
                    .SetProperty(f => f.Status, "Generating").SetProperty(f => f.ErrorCode, (string?)null)
                    .SetProperty(f => f.LeaseUntil, lease).SetProperty(f => f.UpdatedAt, DateTimeOffset.UtcNow), token);
        }, ct);
        if (lease is null) return PlacementFeedbackPolicy.View(row, language, review);
        PlacementFeedbackGeneration generated;
        try
        {
            generated = await generator.GenerateAsync(result, review, language, ct);
            // A model sometimes slips (internal wording, a number that is not in the result). Asking once more is cheaper for
            // the student than an error and a retry button; a second slip is reported as before.
            if (generated.Content is null && generated.ErrorCode == "ADAPTIVE_AI_INVALID_RESULT")
                generated = await generator.GenerateAsync(result, review, language, ct);
        }
        catch (OperationCanceledException) { generated = new("", null, "ADAPTIVE_AI_INTERRUPTED"); }
        catch (Exception) { generated = new("", null, "ADAPTIVE_AI_FAILED"); }
        // Publish outside the provider request's cancellation token so interrupted calls are retryable.
        await db.ExecutePlacementSessionAsync(result.StudentId, async token =>
        {
            var status = generated.Content is null ? "Failed" : "Completed";
            var summary = generated.Content is null ? "{}" : Write(generated.Content);
            await db.PlacementResultFeedback.Where(f => f.Id == row.Id && f.LeaseUntil == lease).ExecuteUpdateAsync(update => update
                .SetProperty(f => f.Model, generated.Model).SetProperty(f => f.Status, status)
                .SetProperty(f => f.SummaryJson, summary).SetProperty(f => f.ErrorCode, generated.ErrorCode)
                .SetProperty(f => f.FinishedAt, DateTimeOffset.UtcNow).SetProperty(f => f.LeaseUntil, (DateTimeOffset?)null)
                .SetProperty(f => f.UpdatedAt, DateTimeOffset.UtcNow), token);
            row = await db.PlacementResultFeedback.AsNoTracking().SingleAsync(f => f.Id == row.Id, token);
        }, CancellationToken.None);
        return PlacementFeedbackPolicy.View(row, language, review);
    }
}
