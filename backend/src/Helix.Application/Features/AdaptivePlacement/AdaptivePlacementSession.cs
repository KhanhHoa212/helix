using System.Security.Cryptography;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Helix.Application.Features.LearningCompanion;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;

namespace Helix.Application.Features.AdaptivePlacement;

internal sealed class AdaptivePlacementSession(IApplicationDbContext db,ILogger? logger=null)
{
    // Attempts that got a saved result during this session's operations; their evidence is written once that has committed.
    private readonly List<long> finished=[];
    /// <summary>Set when an operation showed the last unanswered question of a block: once committed, the group after it can be prepared
    /// (<see cref="PlacementAccelerator"/>).</summary>
    internal LookaheadKey? LastOfBlockShown { get; set; }
    /// <summary>What the attempt's next answer needs, as this operation leaves it: kept once committed (<see cref="PlacementAccelerator"/>).</summary>
    internal PlacementMemory? Memory { get; set; }
    internal sealed record Context(AssessmentAttempt Attempt,AttemptDeliverySnapshot Snapshot,PlacementPolicyInput Policy)
    {
        internal AlgorithmKind Kind => KindOf(Snapshot.AlgorithmVersion);
        internal bool PerItem => Kind != AlgorithmKind.V1;
        internal bool IsV3 => Kind == AlgorithmKind.V3;
        // v3 only: the settings the attempt started under, and where its estimate starts before the first answer.
        internal PlacementEstimatorSettings Estimator => Policy.Estimator ?? PlacementEstimatorSettings.Default;
        internal double PriorMean => Estimator.PriorMeanFor(Policy.StartingLevel);
        // Filled on first use and kept for the rest of the request: the bank does not change while one answer is handled.
        internal IReadOnlyDictionary<string,string[]>? RoutableLevels { get; set; }
    }
    internal async Task<Context> OwnedAsync(long attemptId,long studentId,CancellationToken ct,bool track=true)
    {
        // The attempt and its snapshot in one round trip (they were two).
        var attempts=track?db.AssessmentAttempts:db.AssessmentAttempts.AsNoTracking();
        var snapshots=track?db.AttemptDeliverySnapshots:db.AttemptDeliverySnapshots.AsNoTracking();
        var found=await (from t in attempts join s in snapshots on t.Id equals s.AttemptId
            where t.Id==attemptId && t.StudentId==studentId select new{Attempt=t,Snapshot=s}).SingleOrDefaultAsync(ct);
        if(found is null)
        {
            if(!await db.AssessmentAttempts.AsNoTracking().AnyAsync(t=>t.Id==attemptId && t.StudentId==studentId,ct))
                throw new NotFoundException("Placement attempt",attemptId);
            throw Error("ADAPTIVE_ATTEMPT_REQUIRED");
        }
        var attempt=found.Attempt;var snapshot=found.Snapshot;
        if(!SupportedAlgorithms.Contains(snapshot.AlgorithmVersion)) throw Error("ADAPTIVE_POLICY_UNSUPPORTED");
        return new(attempt,snapshot,FromSnapshot(snapshot.PolicySnapshotJson));
    }
    internal static bool Expired(Context c)=>DateTimeOffset.UtcNow>=ExpiresAt(c.Attempt.StartedAt,c.Policy);
    /// <summary>The student quit, or time ran out before enough was answered: the attempt ends with no result. Answers already
    /// given stay as evidence; only the test itself is closed, and the question on screen is withdrawn.</summary>
    internal async Task CancelAsync(Context c,CancellationToken ct)
    {
        if(c.Attempt.Status!=AttemptStatus.InProgress) return;
        var current=await CurrentAsync(c.Attempt.Id,ct);
        if(current is not null){current.Status="Invalidated";current.Revision++;}
        c.Attempt.Status=AttemptStatus.Cancelled;c.Attempt.SubmittedAt=DateTimeOffset.UtcNow;
        c.Snapshot.ProgressRevision++;await db.SaveChangesAsync(ct);
    }
    internal static void Revision(Context c,long expected)
    {if(c.Snapshot.ProgressRevision!=expected) throw Error("ADAPTIVE_REVISION_CONFLICT");}
    internal Task<DeliveryBlock?> CurrentAsync(long attemptId,CancellationToken ct)=>db.DeliveryBlocks.SingleOrDefaultAsync(b=>
        b.AssessmentAttemptId==attemptId && b.Status=="Delivered",ct);
    internal async Task<IReadOnlyList<Observation>> HistoryAsync(long attemptId,CancellationToken ct)=>await (
        from b in db.DeliveryBlocks.AsNoTracking()
        join i in db.DeliveryItems.AsNoTracking() on b.Id equals i.BlockId
        join q in db.QuestionContentVersions.AsNoTracking() on i.QuestionVersionId equals q.Id
        join s in db.SkillAreas.AsNoTracking() on q.SkillAreaId equals s.Id
        join r in db.DeliveryResponses.AsNoTracking() on i.Id equals r.DeliveryItemId
        join e in db.ResponseEvaluations.AsNoTracking() on r.Id equals e.ResponseId
        where b.AssessmentAttemptId==attemptId && e.IsCurrent && e.State=="Published" && e.EarnedPoints!=null
        orderby b.SequenceNo,i.SequenceNo
        select new Observation(s.Name,q.TargetCefr!,e.EarnedPoints!.Value,e.MaxPoints,(long)b.SequenceNo*1000+i.SequenceNo)).ToArrayAsync(ct);

    /// <summary>The answers of an attempt. For v3 each also says whether the question had been seen in an earlier attempt (such an answer
    /// counts for less).</summary>
    internal Task<IReadOnlyList<Observation>> HistoryAsync(Context c,CancellationToken ct)=>
        c.IsV3?HistoryWithRepeatsAsync(c.Attempt.Id,ct):HistoryAsync(c.Attempt.Id,ct);
    private async Task<IReadOnlyList<Observation>> HistoryWithRepeatsAsync(long attemptId,CancellationToken ct)
    {
        var rows=await (
            from b in db.DeliveryBlocks.AsNoTracking()
            join i in db.DeliveryItems.AsNoTracking() on b.Id equals i.BlockId
            join q in db.QuestionContentVersions.AsNoTracking() on i.QuestionVersionId equals q.Id
            join s in db.SkillAreas.AsNoTracking() on q.SkillAreaId equals s.Id
            join r in db.DeliveryResponses.AsNoTracking() on i.Id equals r.DeliveryItemId
            join e in db.ResponseEvaluations.AsNoTracking() on r.Id equals e.ResponseId
            join p in db.PlacementItemPresentations.AsNoTracking() on i.Id equals p.DeliveryItemId into presentations
            from p in presentations.DefaultIfEmpty()
            where b.AssessmentAttemptId==attemptId && e.IsCurrent && e.State=="Published" && e.EarnedPoints!=null
            orderby b.SequenceNo,i.SequenceNo
            select new{Skill=s.Name,Level=q.TargetCefr!,Earned=e.EarnedPoints!.Value,Maximum=e.MaxPoints,
                Sequence=(long)b.SequenceNo*1000+i.SequenceNo,Snapshot=p==null?null:p.AbilitySnapshotJson}).ToArrayAsync(ct);
        return rows.Select(r=>new Observation(r.Skill,r.Level,r.Earned,r.Maximum,r.Sequence,WasSeenBefore(r.Snapshot))).ToArray();
    }
    internal static bool WasSeenBefore(string? snapshot)
    {
        if(string.IsNullOrWhiteSpace(snapshot)) return false;
        try{using var document=JsonDocument.Parse(snapshot);return document.RootElement.TryGetProperty("repeated",out var flag) && flag.ValueKind==JsonValueKind.True;}
        catch(JsonException){return false;}
    }
    /// <summary>Whether the test may end now because every skill is known well enough (v3), or every skill has settled (v2).</summary>
    internal async Task<bool> CanStopAsync(Context c,IReadOnlyList<Observation> history,CancellationToken ct)=>
        c.IsV3 ? PlacementPlanner.ShouldStop(c.Policy,c.Estimator,history,PlacementEstimator.Build(history,c.Estimator,c.PriorMean))
               : CanStop(c.Policy,history,await RoutableAsync(c,ct));

    internal Task<long> BankAsync(Context c,CancellationToken ct)=>
        db.PlacementBlueprintVersions.AsNoTracking().Where(p=>p.Id==c.Snapshot.BlueprintVersionId).Select(p=>p.BankId).SingleAsync(ct);
    /// <summary>Per skill, the levels the router can both enter and leave. See <see cref="AdaptivePlacementPolicy.RoutingLevels"/>.</summary>
    internal async Task<IReadOnlyDictionary<string,string[]>> RoutableAsync(Context c,CancellationToken ct)
    {
        if(c.RoutableLevels is not null) return c.RoutableLevels;
        var skills=await AdaptivePlacementPool.SkillsAsync(db,ct);var bank=await BankAsync(c,ct);
        var levels=new Dictionary<string,string[]>();
        foreach(var skill in Skills)
            levels[skill]=await AdaptivePlacementPool.RoutableLevelsAsync(db,bank,c.Policy,skill,skills[skill],ct);
        return c.RoutableLevels=levels;
    }

    internal async Task<bool> AllocateAsync(Context c,CancellationToken ct)
    {
        if(c.IsV3) return await PlacementV3.AllocateAsync(this,db,c,ct) is not null;
        var policy=c.Policy;var skills=await AdaptivePlacementPool.SkillsAsync(db,ct);
        var bank=await BankAsync(c,ct);
        if(!await db.CatalogBanks.AsNoTracking().AnyAsync(b=>b.BankId==bank && b.Status=="Active",ct)) return false;
        var history=await HistoryAsync(c.Attempt.Id,ct);var remaining=policy.MaximumItems-history.Count;
        if(remaining<=0) return false;
        var loads=new Dictionary<string,int?>();
        foreach(var skill in Skills)
            loads[skill]=await AdaptivePlacementPool.MinimumLoadAsync(AdaptivePlacementPool.ForSkill(db,bank,policy,skill,skills[skill],null,c.Attempt.Id),
                Math.Max(0,policy.MinimumItemsPerSkill-history.Count(x=>x.Skill==skill)),remaining,ct);
        foreach(var skill in Skills.OrderBy(s=>history.Count(x=>x.Skill==s)).ThenBy(s=>Array.IndexOf(Skills,s)))
        {
            var others=Skills.Where(s=>s!=skill).ToArray();
            if(others.Any(s=>loads[s] is null)) continue;
            var budget=remaining-others.Sum(s=>loads[s]!.Value);if(budget<1) continue;
            var routable=(await RoutableAsync(c,ct))[skill];
            var route=RouteFor(policy,skill,history,routable);var target=Rank(route.Level);
            // Once a skill has its minimum answers, a set far from the level the router asked for tells the router
            // nothing (it only counts answers at its own level) and just spends the test. Until then, whatever is
            // nearest is still served, so every skill gets its minimum evidence.
            var near=policy.AllowedLevels.Where(l=>Math.Abs(Rank(l)-target)<=1).ToArray();
            var needsEvidence=history.Count(x=>x.Skill==skill)<policy.MinimumItemsPerSkill;
            // Prefer sets this student has not seen. Ask the (expensive) eligibility query for the best fresh
            // set directly and only fall back to the full pool when none exists, instead of first running a
            // separate AnyAsync over the same query — same result, one fewer heavy round-trip per skill.
            Task<long?> Best(IQueryable<QuestionSetVersion> pool)=>(needsEvidence?pool:AdaptivePlacementPool.WithinLevels(pool,near))
                .Where(s=>s.Items.Count<=budget)
                .OrderBy(s=>Math.Abs(s.Items.Average(i=>
                    i.QuestionVersion.TargetCefr=="PreA1"?0.0:i.QuestionVersion.TargetCefr=="A1"?1.0:i.QuestionVersion.TargetCefr=="A2"?2.0:
                    i.QuestionVersion.TargetCefr=="B1"?3.0:i.QuestionVersion.TargetCefr=="B2"?4.0:i.QuestionVersion.TargetCefr=="C1"?5.0:6.0)-target))
                .ThenBy(s=>s.Items.Count).ThenBy(s=>s.Id).Select(s=>(long?)s.Id).FirstOrDefaultAsync(ct);
            var id=await Best(AdaptivePlacementPool.ForSkill(db,bank,policy,skill,skills[skill],c.Attempt.StudentId,c.Attempt.Id))
                ?? await Best(AdaptivePlacementPool.ForSkill(db,bank,policy,skill,skills[skill],null,c.Attempt.Id));
            if(id is null) continue;
            var set=await db.QuestionSetVersions.AsNoTracking().Include(s=>s.Items).ThenInclude(i=>i.QuestionVersion).ThenInclude(q=>q.Options)
                .SingleAsync(s=>s.Id==id,ct);
            var sequence=(await db.DeliveryBlocks.Where(b=>b.AssessmentAttemptId==c.Attempt.Id).MaxAsync(b=>(int?)b.SequenceNo,ct)??0)+1;
            var block=new DeliveryBlock { AssessmentAttemptId=c.Attempt.Id,QuestionSetVersionId=set.Id,SequenceNo=sequence,
                IdempotencyKey=$"allocation-{sequence}",PolicySnapshotJson=c.Snapshot.PolicySnapshotJson };
            db.DeliveryBlocks.Add(block);await db.SaveChangesAsync(ct);
            foreach(var member in set.Items.OrderBy(i=>i.DisplayOrder))
            {
                var keys=member.QuestionVersion.Options.OrderBy(o=>o.DisplayOrder).Select(o=>o.OptionKey).ToArray();
                for(var i=keys.Length-1;i>0;i--){var j=RandomNumberGenerator.GetInt32(i+1);(keys[i],keys[j])=(keys[j],keys[i]);}
                db.DeliveryItems.Add(new(){BlockId=block.Id,QuestionVersionId=member.QuestionVersionId,SequenceNo=member.DisplayOrder+1,
                    MaxPointsSnapshot=member.QuestionVersion.MaxPoints,OptionOrderJson=Write(keys),
                    SelectionReasonJson=Write(new{method=c.Snapshot.AlgorithmVersion,skill,requestedLevel=route.Level,actualLevel=member.QuestionVersion.TargetCefr,
                        routableLevels=routable,priorItems=history.Count(x=>x.Skill==skill),wholeGroup=true})});
            }
            await db.SaveChangesAsync(ct);block.Status="Delivered";await db.SaveChangesAsync(ct);
            if (c.PerItem)
            {
                await PresentNextAsync(c, block, ct, history);
                c.Snapshot.ProgressRevision++;
                await db.SaveChangesAsync(ct);
                return true;
            }
            foreach(var family in set.Items.Select(i=>i.QuestionVersion.FamilyId).Distinct())
                db.StudentContentExposures.Add(new(){StudentId=c.Attempt.StudentId,BlockId=block.Id,QuestionFamilyId=family});
            if(set.StimulusVersionId is long stimulus)
            {
                var parent=await db.ContentStimulusVersions.AsNoTracking().Where(v=>v.Id==stimulus).Select(v=>v.StimulusId).SingleAsync(ct);
                db.StudentContentExposures.Add(new(){StudentId=c.Attempt.StudentId,BlockId=block.Id,StimulusId=parent});
            }
            c.Snapshot.ProgressRevision++;await db.SaveChangesAsync(ct);return true;
        }
        return false;
    }

    internal Task<DeliveryItem?> PendingItemAsync(long blockId, CancellationToken ct) =>
        db.DeliveryItems.AsNoTracking().Where(item => item.BlockId == blockId &&
            !db.DeliveryResponses.Any(response => response.DeliveryItemId == item.Id))
            .OrderBy(item => item.SequenceNo).FirstOrDefaultAsync(ct);

    // history: callers that already loaded this attempt's observations (and have not graded anything since)
    // pass them in to skip a second identical multi-join query.
    internal async Task PresentNextAsync(Context context, DeliveryBlock block, CancellationToken ct, IReadOnlyList<Observation>? loadedHistory = null)
    {
        var item = await PendingItemAsync(block.Id, ct);
        if (item is null || await db.PlacementItemPresentations.AnyAsync(p => p.DeliveryItemId == item.Id, ct)) return;
        var history = loadedHistory ?? await HistoryAsync(context, ct);
        var routable = context.IsV3 ? null : await RoutableAsync(context, ct);
        var question = await db.QuestionContentVersions.AsNoTracking().SingleAsync(q => q.Id == item.QuestionVersionId, ct);
        var repeated = await db.StudentContentExposures.AnyAsync(e => e.StudentId == context.Attempt.StudentId &&
            e.QuestionFamilyId == question.FamilyId && e.BlockId != block.Id, ct);
        db.PlacementItemPresentations.Add(new()
        {
            DeliveryItemId = item.Id,
            AbilitySnapshotJson = context.IsV3
                ? Write(new { method = context.Snapshot.AlgorithmVersion, submittedItems = history.Count, repeated,
                    skills = PlacementEstimator.Summarize(PlacementEstimator.Build(history, context.Estimator, context.PriorMean))
                        .ToDictionary(s => s.Skill, s => new { mean = Math.Round(s.Mean, 3), sd = Math.Round(s.Sd, 3) }) })
                : Write(new { method = context.Snapshot.AlgorithmVersion, submittedItems = history.Count, repeated,
                    skills = Skills.ToDictionary(skill => skill, skill => RouteFor(context.Policy, skill, history, routable![skill])) })
        });
        // v2 counts a question as seen from the moment it is shown. v3 counts it once it is answered (SubmitItemAsync), so a test that is
        // quit does not use up the questions the student never got to answer.
        if (!context.IsV3) await RecordExposureAsync(context, block, question, ct);
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Marks the question, and the passage it belongs to, as seen by the student (once per block).</summary>
    private async Task RecordExposureAsync(Context context, DeliveryBlock block, QuestionContentVersion question, CancellationToken ct)
    {
        if (!await db.StudentContentExposures.AnyAsync(e => e.BlockId == block.Id && e.QuestionFamilyId == question.FamilyId, ct))
            db.StudentContentExposures.Add(new() { StudentId = context.Attempt.StudentId, BlockId = block.Id, QuestionFamilyId = question.FamilyId });
        var stimulus = await (from set in db.QuestionSetVersions.AsNoTracking()
            join version in db.ContentStimulusVersions.AsNoTracking() on set.StimulusVersionId equals (long?)version.Id
            where set.Id == block.QuestionSetVersionId select (long?)version.StimulusId).SingleOrDefaultAsync(ct);
        if (stimulus is long stimulusId && !await db.StudentContentExposures.AnyAsync(e => e.BlockId == block.Id && e.StimulusId == stimulusId, ct))
            db.StudentContentExposures.Add(new() { StudentId = context.Attempt.StudentId, BlockId = block.Id, StimulusId = stimulusId });
    }

    internal async Task SubmitItemAsync(Context context, DeliveryBlock block, CancellationToken ct)
    {
        var item = await PendingItemAsync(block.Id, ct) ?? throw Error("ADAPTIVE_BLOCK_CHANGED");
        if (!await db.PlacementItemPresentations.AnyAsync(p => p.DeliveryItemId == item.Id, ct)) throw Error("ADAPTIVE_BLOCK_CHANGED");
        var draft = await db.DeliveryResponseDrafts.AsNoTracking().SingleOrDefaultAsync(d => d.DeliveryItemId == item.Id, ct);
        var keys = draft is null ? [] : Read<SavedAnswer>(draft.ResponseJson).SelectedKeys;
        if (keys.Length == 0) throw Error("ADAPTIVE_UNANSWERED");
        var question = await db.QuestionContentVersions.AsNoTracking().Include(q => q.Options).SingleAsync(q => q.Id == item.QuestionVersionId, ct);
        var response = new DeliveryResponse { DeliveryItemId = item.Id, QuestionVersionId = question.Id,
            ResponsePayloadJson = Write(new { selectedKeys = keys }) };
        db.DeliveryResponses.Add(response);
        await db.SaveChangesAsync(ct);
        foreach (var key in keys)
            db.ResponseSelectedOptions.Add(new() { ResponseId = response.Id, QuestionVersionId = question.Id, OptionKey = key });
        await db.SaveChangesAsync(ct);
        var earned = question.Options.Where(option => option.IsCorrect).Select(option => option.OptionKey)
            .ToHashSet(StringComparer.Ordinal).SetEquals(keys) ? item.MaxPointsSnapshot : 0m;
        db.ResponseEvaluations.Add(new() { ResponseId = response.Id, State = "Published", EvaluatorKind = "System",
            GradingPolicyVersion = question.GradingPolicyVersion, EarnedPoints = earned, MaxPoints = item.MaxPointsSnapshot });
        await db.SaveChangesAsync(ct);
        if (context.IsV3) await RecordExposureAsync(context, block, question, ct);
        context.Snapshot.ProgressRevision++;
        if (await PendingItemAsync(block.Id, ct) is null)
        {
            block.Status = "Submitted";
            block.Revision++;
        }
        await db.SaveChangesAsync(ct);
    }

    // perItem: callers holding the attempt's Context already know the algorithm; passing it skips a snapshot read.
    internal async Task SaveDraftsAsync(DeliveryBlock block,PlacementAnswer[] answers,CancellationToken ct,bool? perItem=null)
    {
        var items=await db.DeliveryItems.AsNoTracking().Where(i=>i.BlockId==block.Id).ToDictionaryAsync(i=>i.Id,ct);
        var isPerItem = perItem ?? IsPerItem(await db.AttemptDeliverySnapshots.AsNoTracking().Where(snapshot => snapshot.AttemptId == block.AssessmentAttemptId)
            .Select(snapshot => snapshot.AlgorithmVersion).SingleAsync(ct));
        if (isPerItem)
        {
            var current = await PendingItemAsync(block.Id, ct);
            if (answers.Any(answer => answer.ItemId != current?.Id) ||
                current is not null && !await db.PlacementItemPresentations.AnyAsync(p => p.DeliveryItemId == current.Id, ct))
                throw Error("ADAPTIVE_BLOCK_CHANGED");
        }
        var versions=await db.QuestionContentVersions.AsNoTracking().Include(q=>q.Options)
            .Where(q=>items.Values.Select(i=>i.QuestionVersionId).Contains(q.Id)).ToDictionaryAsync(q=>q.Id,ct);
        var drafts=await db.DeliveryResponseDrafts.Where(d=>items.Keys.Contains(d.DeliveryItemId)).ToDictionaryAsync(d=>d.DeliveryItemId,ct);
        foreach(var answer in answers)
        {
            if(!items.TryGetValue(answer.ItemId,out var item)) throw Error("ADAPTIVE_ANSWERS_INVALID");
            var q=versions[item.QuestionVersionId];
            if(answer.OptionKeys.Any(k=>!q.Options.Any(o=>o.OptionKey==k)) || q.Type=="SingleChoice" && answer.OptionKeys.Length>1)
                throw Error("ADAPTIVE_ANSWERS_INVALID");
            if(!drafts.TryGetValue(item.Id,out var draft))
            {draft=new(){DeliveryItemId=item.Id};db.DeliveryResponseDrafts.Add(draft);drafts.Add(item.Id,draft);}
            draft.ResponseJson=Write(new{selectedKeys=answer.OptionKeys});draft.Revision++;draft.UpdatedAt=DateTimeOffset.UtcNow;
        }
        await db.SaveChangesAsync(ct);
    }
    internal async Task GradeAsync(DeliveryBlock block,bool requireAll,CancellationToken ct)
    {
        var items=await db.DeliveryItems.AsNoTracking().Where(i=>i.BlockId==block.Id).OrderBy(i=>i.SequenceNo).ToArrayAsync(ct);
        var ids=items.Select(i=>i.QuestionVersionId).ToArray();
        var versions=await db.QuestionContentVersions.AsNoTracking().Include(q=>q.Options).Where(q=>ids.Contains(q.Id)).ToDictionaryAsync(q=>q.Id,ct);
        var itemIds=items.Select(i=>i.Id).ToArray();
        var drafts=await db.DeliveryResponseDrafts.AsNoTracking().Where(d=>itemIds.Contains(d.DeliveryItemId)).ToDictionaryAsync(d=>d.DeliveryItemId,ct);
        foreach(var item in items)
        {
            var keys=drafts.TryGetValue(item.Id,out var draft)?Read<SavedAnswer>(draft.ResponseJson).SelectedKeys:[];
            if(requireAll && keys.Length==0) throw Error("ADAPTIVE_UNANSWERED");
            var q=versions[item.QuestionVersionId];
            var response=new DeliveryResponse { DeliveryItemId=item.Id,QuestionVersionId=q.Id,ResponsePayloadJson=Write(new{selectedKeys=keys}) };
            db.DeliveryResponses.Add(response);await db.SaveChangesAsync(ct);
            foreach(var key in keys) db.ResponseSelectedOptions.Add(new(){ResponseId=response.Id,QuestionVersionId=q.Id,OptionKey=key});
            await db.SaveChangesAsync(ct);
            var earned=q.Options.Where(o=>o.IsCorrect).Select(o=>o.OptionKey).ToHashSet(StringComparer.Ordinal).SetEquals(keys)?item.MaxPointsSnapshot:0m;
            db.ResponseEvaluations.Add(new(){ResponseId=response.Id,State="Published",EvaluatorKind="System",GradingPolicyVersion=q.GradingPolicyVersion,
                EarnedPoints=earned,MaxPoints=item.MaxPointsSnapshot,FeedbackJson="{}"});
        }
        await db.SaveChangesAsync(ct);block.Status="Submitted";block.Revision++;await db.SaveChangesAsync(ct);
    }
    /// <param name="knownHistory">The attempt's answers, from a caller that has just answered the last question of the open block and closed it.
    /// There is then no open block to settle and nothing to read again.</param>
    internal async Task FinishAsync(Context c,string reason,CancellationToken ct,IReadOnlyList<Observation>? knownHistory=null)
    {
        if(c.Attempt.Status!=AttemptStatus.InProgress) return;
        var current = knownHistory is not null ? null : await CurrentAsync(c.Attempt.Id, ct);
        if (current is not null && c.PerItem)
        {
            var pending = await PendingItemAsync(current.Id, ct);
            var draft = pending is null ? null : await db.DeliveryResponseDrafts.AsNoTracking().SingleOrDefaultAsync(d => d.DeliveryItemId == pending.Id, ct);
            if (draft is not null && Read<SavedAnswer>(draft.ResponseJson).SelectedKeys.Length > 0)
                await SubmitItemAsync(c, current, ct);
            if (current.Status == "Delivered")
            {
                current.Status = "Invalidated";
                current.Revision++;
                await db.SaveChangesAsync(ct);
            }
        }
        else if (current is not null) await GradeAsync(current, false, ct);
        var history=knownHistory ?? await HistoryAsync(c,ct);
        // A result is saved only once enough is answered. Below that, the student asking to finish is refused (this
        // rolls back the answer submitted just above) and time running out cancels the test.
        switch(Settle(reason,history.Count,c.Policy,reason=="TimeExpired" && await db.HasPlacementCancelSchemaAsync(ct)))
        {
            case Settlement.TooEarly: throw Error("ADAPTIVE_FINISH_TOO_EARLY");
            case Settlement.Cancel: await CancelAsync(c,ct); return;
        }
        var skillIds=await AdaptivePlacementPool.SkillsAsync(db,ct);
        var evidence=new List<PlacementSkillEvidence>();
        foreach(var skill in c.IsV3?Array.Empty<string>():Skills) // v3 builds its evidence below
        {
            var rows=history.Where(x=>x.Skill==skill).ToArray();
            var bands=rows.GroupBy(x=>x.Level).OrderBy(g=>Rank(g.Key))
                .Select(g=>new PlacementBandEvidence(g.Key,g.Count(),g.Sum(x=>x.Earned),g.Sum(x=>x.Maximum))).ToArray();
            var supported=rows.Length>=c.Policy.MinimumItemsPerSkill ? bands.Where(b=>b.Count>=c.Policy.MinimumItemsPerBand &&
                b.Maximum>0 && 100m*b.Earned/b.Maximum>=c.Policy.UpThresholdPercent).OrderByDescending(b=>Rank(b.Level)).FirstOrDefault()?.Level : null;
            evidence.Add(new(skillIds[skill],skill,rows.Length,rows.Sum(x=>x.Earned),rows.Sum(x=>x.Maximum),supported,bands));
        }
        Outcome outcome;int? spread=null;
        if(c.IsV3) (evidence,outcome,spread)=PlacementV3.Evaluate(c,history,skillIds);
        else outcome=Decide(c.Policy,history.Count,evidence);
        var enough=outcome.Enough;var level=outcome.Level;
        var now=DateTimeOffset.UtcNow;var maximum=history.Sum(x=>x.Maximum);var earned=history.Sum(x=>x.Earned);
        c.Attempt.Status=reason=="TimeExpired"?AttemptStatus.Expired:AttemptStatus.Graded;c.Attempt.SubmittedAt=now;
        c.Attempt.TotalScore=earned;c.Attempt.MaxScore=maximum;c.Attempt.Percent=maximum>0?Math.Round(100m*earned/maximum,2):0;
        var repeatedItems = 0;
        // Every question that was shown has been answered when the caller holds the answers, so they say it all.
        if (c.PerItem && knownHistory is not null) repeatedItems = history.Count(x => x.Repeated);
        else if (c.PerItem)
        {
            var presentations = await db.PlacementItemPresentations.AsNoTracking().Where(p => db.DeliveryItems.Any(i =>
                i.Id == p.DeliveryItemId && db.DeliveryBlocks.Any(b => b.Id == i.BlockId && b.AssessmentAttemptId == c.Attempt.Id)))
                .Select(p => p.AbilitySnapshotJson).ToArrayAsync(ct);
            repeatedItems = presentations.Count(json => Read<System.Text.Json.JsonElement>(json).TryGetProperty("repeated", out var flag) && flag.GetBoolean());
        }
        var result=new AdaptivePlacementResult(c.Attempt.Id,c.Attempt.StudentId,now,c.Attempt.Status==AttemptStatus.Expired?"Expired":"Completed",
            reason,enough?"Provisional":"InsufficientEvidence",level,maximum>0?earned:null,maximum>0?maximum:null,c.Snapshot.AlgorithmVersion,evidence,repeatedItems,outcome.NotReachedLevel,spread);
        db.ResultEstimates.Add(new(){AttemptId=c.Attempt.Id,MethodVersion=c.Snapshot.AlgorithmVersion,EstimationStatus=result.EstimationStatus,EstimatedCefr=level,
            EarnedPoints=result.Earned,MaxPoints=result.Maximum,EstimatedScopeJson=Write(new{skills=Skills,provisional=true,meaning="supported_question_difficulty_not_certification"}),
            EvidenceSummaryJson=Write(result)});
        c.Snapshot.ProgressRevision++;await db.SaveChangesAsync(ct);
        finished.Add(c.Attempt.Id);
    }
    /// <summary>
    /// Call after the transaction that finished attempts has committed: writes their evidence to the learning ledger and refreshes
    /// the skill state. Best effort on purpose. The saved placement result is the record and the ledger is derived from it, so a
    /// failure here is logged and never reaches the student; the backfill command fills in whatever was missed.
    /// </summary>
    internal async Task RecordLearningAsync(CancellationToken ct)
    {
        if(finished.Count==0) return;
        var attempts=finished.Distinct().ToArray();finished.Clear();
        try
        {
            var now=DateTimeOffset.UtcNow;var students=new HashSet<long>();
            foreach(var attempt in attempts)
                if(await PlacementLedger.RecordAttemptAsync(db,attempt,now,ct) is {Added:>0} entry) students.Add(entry.StudentId);
            if(students.Count==0) return;
            await db.SaveChangesAsync(ct);
            foreach(var student in students) await LearningStateWriter.RefreshAsync(db,student,now,ct,logger);
        }
        catch(OperationCanceledException){throw;}
        catch(Exception ex){logger?.LogWarning(ex,"The evidence of finished placement attempts {Attempts} could not be recorded; the saved results are intact and the backfill repairs it.",string.Join(",",attempts));}
    }
    internal sealed record SavedAnswer(string[] SelectedKeys);
}
