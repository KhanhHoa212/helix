using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AdaptivePlacement;

public sealed class GetPlacementReviewHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<GetPlacementReviewQuery, IReadOnlyList<PlacementReviewItem>>
{
    public async Task<IReadOnlyList<PlacementReviewItem>> Handle(GetPlacementReviewQuery request, CancellationToken ct)
    {
        var result = await new GetAdaptivePlacementResultHandler(db, user).Handle(new(request.AttemptId), ct);
        var perItem = result.MethodVersion == AdaptivePlacementPolicy.Algorithm;
        var rows = await (from block in db.DeliveryBlocks.AsNoTracking()
            join item in db.DeliveryItems.AsNoTracking() on block.Id equals item.BlockId
            where block.AssessmentAttemptId == request.AttemptId &&
                (!perItem || db.PlacementItemPresentations.Any(p => p.DeliveryItemId == item.Id))
            orderby block.SequenceNo, item.SequenceNo
            select new { block, item }).ToArrayAsync(ct);
        var versionIds = rows.Select(row => row.item.QuestionVersionId).ToArray();
        var questions = await db.QuestionContentVersions.AsNoTracking().Include(q => q.Options)
            .Where(q => versionIds.Contains(q.Id)).ToDictionaryAsync(q => q.Id, ct);
        var skills = await db.SkillAreas.AsNoTracking().ToDictionaryAsync(s => s.Id, s => s.Name, ct);
        var itemIds = rows.Select(row => row.item.Id).ToArray();
        var responses = await db.DeliveryResponses.AsNoTracking().Where(r => itemIds.Contains(r.DeliveryItemId))
            .ToDictionaryAsync(r => r.DeliveryItemId, ct);
        var responseIds = responses.Values.Select(r => r.Id).ToArray();
        var scores = await db.ResponseEvaluations.AsNoTracking().Where(e => responseIds.Contains(e.ResponseId) && e.IsCurrent && e.State == "Published")
            .ToDictionaryAsync(e => e.ResponseId, e => e.EarnedPoints, ct);
        var setIds = rows.Select(row => row.block.QuestionSetVersionId).Distinct().ToArray();
        var contexts = await (from set in db.QuestionSetVersions.AsNoTracking()
            join stimulus in db.ContentStimulusVersions.AsNoTracking() on set.StimulusVersionId equals (long?)stimulus.Id
            where setIds.Contains(set.Id) select new { set.Id, stimulus }).ToDictionaryAsync(x => x.Id, x => x.stimulus, ct);
        return rows.Select(row =>
        {
            var q = questions[row.item.QuestionVersionId];
            var keys = AdaptivePlacementPolicy.Read<string[]>(row.item.OptionOrderJson);
            var response = responses.GetValueOrDefault(row.item.Id);
            var selected = response is null ? [] : AdaptivePlacementPolicy.Read<AdaptivePlacementSession.SavedAnswer>(response.ResponsePayloadJson).SelectedKeys;
            var context = contexts.GetValueOrDefault(row.block.QuestionSetVersionId);
            return new PlacementReviewItem(row.item.Id, row.block.Id, skills[q.SkillAreaId], q.Prompt, q.Type, q.TargetCefr!,
                keys.Select(key => new PlacementOption(key, q.Options.Single(o => o.OptionKey == key).Content)).ToArray(), selected,
                q.Options.Where(o => o.IsCorrect).Select(o => o.OptionKey).ToArray(),
                JsonSerializer.Deserialize<JsonElement>(q.ExplanationJson), response is null ? null : scores.GetValueOrDefault(response.Id),
                row.item.MaxPointsSnapshot, context?.Kind == "Reading" ? context.Text : null,
                context?.Kind == "Listening", context?.Kind == "Listening" ? context.Transcript : null);
        }).ToArray();
    }
}

public sealed class GetPlacementReviewAudioHandler(IApplicationDbContext db, ICurrentUserService user, IFileStorageService storage)
    : IRequestHandler<GetPlacementReviewAudioQuery, string>
{
    public async Task<string> Handle(GetPlacementReviewAudioQuery request, CancellationToken ct)
    {
        await new GetAdaptivePlacementResultHandler(db, user).Handle(new(request.AttemptId), ct);
        var key = await (from block in db.DeliveryBlocks.AsNoTracking()
            join set in db.QuestionSetVersions.AsNoTracking() on block.QuestionSetVersionId equals set.Id
            join stimulus in db.ContentStimulusVersions.AsNoTracking() on set.StimulusVersionId equals (long?)stimulus.Id
            where block.Id == request.BlockId && block.AssessmentAttemptId == request.AttemptId && stimulus.Kind == "Listening"
            select stimulus.AudioStorageKey).SingleOrDefaultAsync(ct);
        if (string.IsNullOrWhiteSpace(key)) throw new NotFoundException("Listening recording", request.BlockId);
        return await storage.GetPresignedUrlAsync(key, TimeSpan.FromMinutes(5), ct);
    }
}
