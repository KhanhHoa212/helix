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
    /// <summary>Whether there is enough of the student's own work to write about. A result with a level has it by
    /// definition; one without needs at least the policy's minimum number of answered questions. Below that a summary
    /// would describe a handful of answers as if it knew the student, and would use up a provider call for nothing.</summary>
    internal static bool EnoughEvidence(string? level,int answered,int minimumItems)=>level is not null || answered>=minimumItems;
    internal static async Task<bool> HasEnoughEvidenceAsync(IApplicationDbContext db,AdaptivePlacementResult result,CancellationToken ct)
    {
        if(result.EstimatedCefr is not null) return true;
        var snapshot=await db.AttemptDeliverySnapshots.AsNoTracking().Where(s=>s.AttemptId==result.AttemptId)
            .Select(s=>s.PolicySnapshotJson).SingleOrDefaultAsync(ct);
        // Every adaptive attempt has its pinned policy; without one there is no threshold to hold the result against.
        return snapshot is null || EnoughEvidence(null,result.Skills.Sum(s=>s.Count),FromSnapshot(snapshot).MinimumItems);
    }
    internal static PlacementFeedbackView NotEnoughEvidence(string language)=>new("Failed",language,null,null,"ADAPTIVE_NO_EVIDENCE");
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
        var placement = await new GetAdaptivePlacementResultHandler(db, user).Handle(new(request.AttemptId), ct);
        var row = await (from feedback in db.PlacementResultFeedback.AsNoTracking()
            join result in db.ResultEstimates.AsNoTracking() on feedback.ResultEstimateId equals result.Id
            where result.AttemptId == request.AttemptId && result.IsCurrent && feedback.Language == language &&
                feedback.PromptVersion == PlacementFeedbackPolicy.PromptVersion select feedback).SingleOrDefaultAsync(ct);
        // Said here too, so the page does not have to ask for a summary just to be told there will not be one. A summary that
        // was already written (before this rule) is still shown.
        if (row?.Status != "Completed" && !await PlacementFeedbackPolicy.HasEnoughEvidenceAsync(db, placement, ct))
            return PlacementFeedbackPolicy.NotEnoughEvidence(language);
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
        // Before anything is read for the provider: no summary is requested for a result with too little behind it.
        if (!await PlacementFeedbackPolicy.HasEnoughEvidenceAsync(db, result, ct)) return PlacementFeedbackPolicy.NotEnoughEvidence(language);
        var review = await new GetPlacementReviewHandler(db, user).Handle(new(request.AttemptId), ct);
        if (review.All(item => item.Earned is null)) return PlacementFeedbackPolicy.NotEnoughEvidence(language);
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
