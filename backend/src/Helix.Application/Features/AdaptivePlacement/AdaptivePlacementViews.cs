using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;

namespace Helix.Application.Features.AdaptivePlacement;

internal static class AdaptivePlacementViews
{
    internal static async Task<long> StudentAsync(IApplicationDbContext db,ICurrentUserService user,CancellationToken ct)
    {
        var actor=await CurrentActorResolver.GetRequiredAsync(db,user,ct);
        if(actor.Role!=UserRole.Student) throw new ForbiddenAccessException();
        if(!await db.HasCatalogAuthoringSchemaAsync(ct)) throw Error("CATALOG_SCHEMA_REQUIRED");
        if (!await db.HasPlacementCompletionSchemaAsync(ct)) throw Error("ADAPTIVE_SCHEMA_REQUIRED");
        return actor.Id;
    }
    internal static async Task<AdaptivePlacementState> StateAsync(IApplicationDbContext db,long attempt,long student,CancellationToken ct)
    {
        var context=await new AdaptivePlacementSession(db).OwnedAsync(attempt,student,ct,false);
        var current=await db.DeliveryBlocks.AsNoTracking().SingleOrDefaultAsync(b=>b.AssessmentAttemptId==attempt && b.Status=="Delivered",ct);
        PlacementBlock? view=null;
        if(current is not null && context.Attempt.Status==AttemptStatus.InProgress)
        {
            var set=await db.QuestionSetVersions.AsNoTracking().SingleAsync(s=>s.Id==current.QuestionSetVersionId,ct);
            var allocated = db.DeliveryItems.AsNoTracking().Where(i => i.BlockId == current.Id);
            if (context.PerItem)
                allocated = allocated.Where(i => db.PlacementItemPresentations.Any(p => p.DeliveryItemId == i.Id) &&
                    !db.DeliveryResponses.Any(r => r.DeliveryItemId == i.Id));
            var items = await allocated.OrderBy(i => i.SequenceNo).ToArrayAsync(ct);
            var ids=items.Select(i=>i.QuestionVersionId).ToArray();
            var questions=await db.QuestionContentVersions.AsNoTracking().Include(q=>q.Options).Where(q=>ids.Contains(q.Id)).ToDictionaryAsync(q=>q.Id,ct);
            var itemIds=items.Select(i=>i.Id).ToArray();
            var drafts=await db.DeliveryResponseDrafts.AsNoTracking().Where(d=>itemIds.Contains(d.DeliveryItemId)).ToDictionaryAsync(d=>d.DeliveryItemId,ct);
            var skill=await db.SkillAreas.AsNoTracking().Where(s=>s.Id==questions.Values.First().SkillAreaId).Select(s=>s.Name).SingleAsync(ct);
            var stimulus=set.StimulusVersionId is long stimulusId?await db.ContentStimulusVersions.AsNoTracking().SingleAsync(s=>s.Id==stimulusId,ct):null;
            var audioKey=await db.ContentAudioAccesses.AsNoTracking().Where(a=>a.BlockId==current.Id && a.Status=="Granted")
                .OrderByDescending(a=>a.GrantNumber).Select(a=>a.RequestKey).FirstOrDefaultAsync(ct);
            view=new(current.Id,current.SequenceNo,skill,stimulus?.Kind=="Reading"?stimulus.Text:null,stimulus?.Kind=="Listening",
                await db.ContentAudioAccesses.AsNoTracking().CountAsync(a=>a.BlockId==current.Id && a.Status=="Granted",ct),context.Policy.AudioGrants,
                items.Select(item=>
                {
                    var q=questions[item.QuestionVersionId];var keys=Read<string[]>(item.OptionOrderJson);
                    return new PlacementQuestion(item.Id,q.Type,q.Prompt,keys.Select(k=>new PlacementOption(k,q.Options.Single(o=>o.OptionKey==k).Content)).ToArray(),
                        drafts.TryGetValue(item.Id,out var d)?Read<AdaptivePlacementSession.SavedAnswer>(d.ResponseJson).SelectedKeys:[]);
                }).ToArray(),audioKey);
        }
        var submitted=await (from b in db.DeliveryBlocks.AsNoTracking() join i in db.DeliveryItems.AsNoTracking() on b.Id equals i.BlockId
            join r in db.DeliveryResponses.AsNoTracking() on i.Id equals r.DeliveryItemId where b.AssessmentAttemptId==attempt select r.Id).CountAsync(ct);
        var delivered = context.PerItem
            ? await db.PlacementItemPresentations.CountAsync(p => db.DeliveryItems.Any(i => i.Id == p.DeliveryItemId &&
                db.DeliveryBlocks.Any(b => b.Id == i.BlockId && b.AssessmentAttemptId == attempt)), ct)
            : await db.DeliveryItems.CountAsync(i => db.DeliveryBlocks.Any(b => b.Id == i.BlockId && b.AssessmentAttemptId == attempt), ct);
        return new(attempt,context.Attempt.Status==AttemptStatus.InProgress?"Running":context.Attempt.Status==AttemptStatus.Expired?"Expired":"Completed",
            context.Snapshot.ProgressRevision,DateTimeOffset.UtcNow,context.Attempt.StartedAt.AddMinutes(context.Policy.Minutes),submitted,delivered,Summary(context.Policy),view);
    }
    internal static async Task<AdaptivePlacementResult> ResultAsync(IApplicationDbContext db,long attempt,CancellationToken ct)
    {
        var json=await db.ResultEstimates.AsNoTracking().Where(r=>r.AttemptId==attempt && r.IsCurrent && SupportedAlgorithms.Contains(r.MethodVersion))
            .Select(r=>r.EvidenceSummaryJson).SingleOrDefaultAsync(ct);
        return json is null?throw Error("ADAPTIVE_RESULT_PENDING"):Read<AdaptivePlacementResult>(json);
    }
}
