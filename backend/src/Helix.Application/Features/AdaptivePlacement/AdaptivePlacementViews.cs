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
    private sealed record Counts(int Submitted,int Delivered);
    internal sealed record LatestResult(long AttemptId,DateTimeOffset SavedAt);
    /// <summary>The student's newest saved placement result, which is what starts the retake cooldown.</summary>
    internal static Task<LatestResult?> LatestResultAsync(IApplicationDbContext db,long student,CancellationToken ct)=>
        (from e in db.ResultEstimates.AsNoTracking() join a in db.AssessmentAttempts.AsNoTracking() on e.AttemptId equals a.Id
            where a.StudentId==student && e.IsCurrent && SupportedAlgorithms.Contains(e.MethodVersion)
            orderby e.CreatedAt descending,e.Id descending select new LatestResult(a.Id,e.CreatedAt)).FirstOrDefaultAsync(ct);
    /// <summary>The state name the client sees. "Cancelled" has no result to fetch, unlike "Completed" and "Expired".</summary>
    internal static string StatusOf(AttemptStatus status)=>status switch
    {
        AttemptStatus.InProgress=>"Running",
        AttemptStatus.Expired=>"Expired",
        AttemptStatus.Cancelled=>"Cancelled",
        _=>"Completed"
    };
    // known: the caller's already-loaded context from the same DbContext. Its tracked attempt/snapshot already reflect every
    // write the request made, so reusing it skips two reads; callers without one (plain GET) load it as before.
    internal static async Task<AdaptivePlacementState> StateAsync(IApplicationDbContext db,long attempt,long student,CancellationToken ct,
        AdaptivePlacementSession.Context? known=null)
    {
        var context=known ?? await new AdaptivePlacementSession(db).OwnedAsync(attempt,student,ct,false);
        PlacementBlock? view=null;
        if(context.Attempt.Status==AttemptStatus.InProgress)
        {
            // One read for the whole open block (it was about ten). Listening blocks, and attempts that still grade whole blocks, keep the
            // older reads: they also need the audio grants or every question of the block.
            if(context.PerItem)
            {
                var rows=await PlacementBundle.LoadAsync(db,attempt,null,false,ct);
                if(rows.Count>0 && rows[0].StimulusKind!="Listening")
                    view=ViewOf(context,rows,rows.Where(r=>r.Presentation is not null && !r.Responded).ToList());
                else if(rows.Count>0) view=await LegacyViewAsync(db,context,attempt,ct);
            }
            else view=await LegacyViewAsync(db,context,attempt,ct);
        }
        // Both progress counters in one round-trip (they were two separate queries).
        var counts = context.PerItem
            ? await db.AssessmentAttempts.AsNoTracking().Where(a => a.Id == attempt).Select(a => new Counts(
                db.DeliveryResponses.Count(r => db.DeliveryItems.Any(i => i.Id == r.DeliveryItemId &&
                    db.DeliveryBlocks.Any(b => b.Id == i.BlockId && b.AssessmentAttemptId == attempt))),
                db.PlacementItemPresentations.Count(p => db.DeliveryItems.Any(i => i.Id == p.DeliveryItemId &&
                    db.DeliveryBlocks.Any(b => b.Id == i.BlockId && b.AssessmentAttemptId == attempt))))).SingleAsync(ct)
            : await db.AssessmentAttempts.AsNoTracking().Where(a => a.Id == attempt).Select(a => new Counts(
                db.DeliveryResponses.Count(r => db.DeliveryItems.Any(i => i.Id == r.DeliveryItemId &&
                    db.DeliveryBlocks.Any(b => b.Id == i.BlockId && b.AssessmentAttemptId == attempt))),
                db.DeliveryItems.Count(i => db.DeliveryBlocks.Any(b => b.Id == i.BlockId && b.AssessmentAttemptId == attempt)))).SingleAsync(ct);
        var submitted = counts.Submitted;
        var delivered = counts.Delivered;
        return Compose(context,attempt,view,submitted,delivered);
    }
    private static async Task<PlacementBlock?> LegacyViewAsync(IApplicationDbContext db,AdaptivePlacementSession.Context context,long attempt,CancellationToken ct)
    {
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
            // Audio grants can only exist for Listening blocks (RequestAdaptivePlacementAudioHandler rejects any other kind),
            // so skip both lookups for the Grammar/Vocabulary/Reading blocks that make up every current test.
            var listening=stimulus?.Kind=="Listening";
            var audioKey=listening?await db.ContentAudioAccesses.AsNoTracking().Where(a=>a.BlockId==current.Id && a.Status=="Granted")
                .OrderByDescending(a=>a.GrantNumber).Select(a=>a.RequestKey).FirstOrDefaultAsync(ct):null;
            var audioUsed=listening?await db.ContentAudioAccesses.AsNoTracking().CountAsync(a=>a.BlockId==current.Id && a.Status=="Granted",ct):0;
            view=new(current.Id,current.SequenceNo,skill,stimulus?.Kind=="Reading"?stimulus.Text:null,listening,
                audioUsed,context.Policy.AudioGrants,
                items.Select(item=>
                {
                    var q=questions[item.QuestionVersionId];var keys=Read<string[]>(item.OptionOrderJson);
                    return new PlacementQuestion(item.Id,q.Type,q.Prompt,keys.Select(k=>new PlacementOption(k,q.Options.Single(o=>o.OptionKey==k).Content)).ToArray(),
                        drafts.TryGetValue(item.Id,out var d)?Read<AdaptivePlacementSession.SavedAnswer>(d.ResponseJson).SelectedKeys:[]);
                }).ToArray(),audioKey);
        }
        return view;
    }
    /// <summary>The state a client receives, from a block view and the two progress counters.</summary>
    internal static AdaptivePlacementState Compose(AdaptivePlacementSession.Context context,long attempt,PlacementBlock? view,int submitted,int delivered)=>
        new(attempt,StatusOf(context.Attempt.Status),
            context.Snapshot.ProgressRevision,DateTimeOffset.UtcNow,context.Attempt.StartedAt.AddMinutes(context.Policy.Minutes),submitted,delivered,Summary(context.Policy),view,context.PerItem);
    /// <summary>The screen of an open block: the passage, and the questions that are on show (<paramref name="shown"/>).</summary>
    internal static PlacementBlock? ViewOf(AdaptivePlacementSession.Context context,IReadOnlyList<BundleItem> rows,IReadOnlyList<BundleItem> shown)
    {
        if(shown.Count==0) return null;
        var first=rows[0];var listening=first.StimulusKind=="Listening";
        return new(first.Block.Id,first.Block.SequenceNo,first.SkillName,first.StimulusKind=="Reading"?first.StimulusText:null,listening,
            0,context.Policy.AudioGrants,shown.Select(Question).ToArray(),null);
    }
    internal static PlacementQuestion Question(BundleItem row)
    {
        var keys=Read<string[]>(row.Item.OptionOrderJson);
        return new(row.Item.Id,row.Type,row.Prompt,keys.Select(k=>new PlacementOption(k,row.Options.Single(o=>o.OptionKey==k).Content)).ToArray(),
            row.Draft is null?[]:Read<AdaptivePlacementSession.SavedAnswer>(row.Draft).SelectedKeys);
    }
    internal static async Task<AdaptivePlacementResult> ResultAsync(IApplicationDbContext db,long attempt,CancellationToken ct)
    {
        var json=await db.ResultEstimates.AsNoTracking().Where(r=>r.AttemptId==attempt && r.IsCurrent && SupportedAlgorithms.Contains(r.MethodVersion))
            .Select(r=>r.EvidenceSummaryJson).SingleOrDefaultAsync(ct);
        return json is null?throw Error("ADAPTIVE_RESULT_PENDING"):Read<AdaptivePlacementResult>(json);
    }
}
