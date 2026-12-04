using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;
using Helix.Application.Common.Responses;
using Helix.Application.Features.Assessments.Queries.GetPlacementOverview;

namespace Helix.Application.Features.AdaptivePlacement;

public sealed class GetPlacementHistoryHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<GetPlacementHistoryQuery,PagedResponse<PlacementHistoryRow>>
{
    public async Task<PagedResponse<PlacementHistoryRow>> Handle(GetPlacementHistoryQuery r,CancellationToken ct)
    {
        var actor=await CurrentActorResolver.GetRequiredAsync(db,user,ct);
        if(actor.Role!=UserRole.Coordinator && (actor.Role!=UserRole.Student || actor.Id!=r.StudentId)) throw new ForbiddenAccessException();
        if(r.PageNumber<1 || r.PageSize is <1 or >100) throw new ValidationException("Pagination","Choose a valid page and size.");
        var query=GetPlacementOverviewQueryHandler.BuildResultsQuery(db,new(ProgramId:r.ProgramId),await db.HasCatalogAuthoringSchemaAsync(ct))
            .Where(x=>x.StudentId==r.StudentId);
        var count=await query.CountAsync(ct);
        var rows=await query.OrderByDescending(x=>x.CreatedAt).ThenByDescending(x=>x.AttemptId).Skip((r.PageNumber-1)*r.PageSize).Take(r.PageSize).ToArrayAsync(ct);
        // The score fact does not carry the evidence, so read it for this page's attempts only.
        var attemptIds=rows.Select(x=>x.AttemptId).ToArray();
        var evidence=(await db.ResultEstimates.AsNoTracking().Where(e=>e.IsCurrent && attemptIds.Contains(e.AttemptId))
            .Select(e=>new{e.AttemptId,e.EvidenceSummaryJson}).ToArrayAsync(ct))
            .GroupBy(e=>e.AttemptId).ToDictionary(g=>g.Key,g=>PlacementHistoryEvidence.Read(g.First().EvidenceSummaryJson));
        return new(){Items=rows.Select(x=>{
                var summary=evidence.GetValueOrDefault(x.AttemptId);
                return new PlacementHistoryRow(x.AttemptId,x.AssessmentId,x.AssessmentTitle!,x.TotalScore,x.MaxScore,x.Percent,
                    x.CreatedAt,x.EstimatedCefr,x.EstimationStatus,summary.CompletionReason,summary.AnsweredItems,summary.NotReachedLevel);
            }).ToArray(),
            PageNumber=r.PageNumber,PageSize=r.PageSize,TotalCount=count};
    }
}

public sealed class GetAdaptivePlacementAvailabilityHandler(IApplicationDbContext db,ICurrentUserService user,ILogger<GetAdaptivePlacementAvailabilityHandler>? logger=null,
    RuntimeCooldown? runtimeCooldown=null)
    : IRequestHandler<GetAdaptivePlacementAvailabilityQuery,AdaptivePlacementAvailability>
{
    public async Task<AdaptivePlacementAvailability> Handle(GetAdaptivePlacementAvailabilityQuery r,CancellationToken ct)
    {
        var actor=await CurrentActorResolver.GetRequiredAsync(db,user,ct);
        if(actor.Role!=UserRole.Student) throw new ForbiddenAccessException();
        if(!await db.HasCatalogAuthoringSchemaAsync(ct)) return new(false,"CATALOG_SCHEMA_REQUIRED",null,null,null);
        if (!await db.HasPlacementCompletionSchemaAsync(ct)) return new(false,"ADAPTIVE_SCHEMA_REQUIRED",null,null,null);
        var open=await (from s in db.AttemptDeliverySnapshots.AsNoTracking() join a in db.AssessmentAttempts.AsNoTracking() on s.AttemptId equals a.Id
            where a.StudentId==actor.Id && a.Status==AttemptStatus.InProgress && SupportedAlgorithms.Contains(s.AlgorithmVersion)
            orderby a.StartedAt descending,a.Id descending select new{a.Id,a.StartedAt,s.PolicySnapshotJson}).ToArrayAsync(ct);
        // A test whose time ran out is not offered for resuming. Settle it now, so the student sees what came of it (a
        // result, or nothing if too little was answered) rather than a test that cannot be continued.
        var now=DateTimeOffset.UtcNow;
        var lapsed=open.Where(x=>now>=ExpiresAt(x.StartedAt,FromSnapshot(x.PolicySnapshotJson))).Select(x=>x.Id).ToArray();
        if(lapsed.Length>0)
        {
            var engine=new AdaptivePlacementSession(db,logger);
            try
            {
                await db.ExecutePlacementSessionAsync(actor.Id,async token=>
                {
                    foreach(var id in lapsed)
                    {
                        var context=await engine.OwnedAsync(id,actor.Id,token);
                        if(AdaptivePlacementSession.Expired(context)) await engine.FinishAsync(context,"TimeExpired",token);
                    }
                },ct);
                await engine.RecordLearningAsync(ct);
            }
            catch(ConflictException){/* the test or bank changed under it; the next read settles it */}
        }
        var resume=open.FirstOrDefault(x=>!lapsed.Contains(x.Id));
        // The latest result and the current level from the same rows, read once.
        var results=await CurrentLevels.ResultsOfAsync(db,actor.Id,false,ct);
        var last=CurrentLevels.Latest(results) is { } newest?new AdaptivePlacementViews.LatestResult(newest.AttemptId,newest.CreatedAt):null;
        var current=CurrentLevels.Of(results);
        // The wait after a saved result. It does not hold back a test already running, and it says nothing about a test that
        // is not open at all (that reason comes first).
        var retakeAt=last is null?(DateTimeOffset?)null:RetakeAvailableAt(last.SavedAt,runtimeCooldown?.RetakeCooldown);
        var cooling=retakeAt>DateTimeOffset.UtcNow;
        // The shared placement bank, its published policy and whether a published assessment delivers it: one statement.
        var setup=await PlacementConfigurationReader.LiveSetupAsync(db,ct);
        var policy=setup?.Policy;
        var live=setup is { Retired: true, Policy: not null, Delivered: true };
        var resumePolicy=resume is null?null:FromSnapshot(resume.PolicySnapshotJson);
        return new(live && !cooling, !live ? "ADAPTIVE_NOT_AVAILABLE" : cooling ? "ADAPTIVE_RETAKE_COOLDOWN" : null, resume?.Id, last?.AttemptId,
            resumePolicy is not null?Summary(resumePolicy):policy is null?null:Summary(PlacementConfigurationReader.Policy(policy)),live,
            resumePolicy is null?null:ExpiresAt(resume!.StartedAt,resumePolicy),cooling?retakeAt:null,
            current.Confirmed,current.Latest,current.Holding);
    }
}
public sealed class StartAdaptivePlacementHandler(IApplicationDbContext db,ICurrentUserService user,ILogger<StartAdaptivePlacementHandler>? logger=null,
    PlacementAccelerator? accelerator=null,RuntimeCooldown? runtimeCooldown=null)
    : IRequestHandler<StartAdaptivePlacementCommand,AdaptivePlacementState>
{
    public async Task<AdaptivePlacementState> Handle(StartAdaptivePlacementCommand r,CancellationToken ct)
    {
        var student=await AdaptivePlacementViews.StudentAsync(db,user,ct);long id=0;AdaptivePlacementState? composed=null;
        var engine=new AdaptivePlacementSession(db,logger);
        await db.ExecutePlacementSessionAsync(student,async token=>
        {
            var existing=await (from s in db.AttemptDeliverySnapshots.AsNoTracking() join a in db.AssessmentAttempts.AsNoTracking() on s.AttemptId equals a.Id
                where a.StudentId==student && a.Status==AttemptStatus.InProgress && SupportedAlgorithms.Contains(s.AlgorithmVersion)
                orderby a.StartedAt descending,a.Id descending select (long?)a.Id).FirstOrDefaultAsync(token);
            if(existing is long ongoing)
            {
                id=ongoing;var context=await engine.OwnedAsync(id,student,token);
                if(!AdaptivePlacementSession.Expired(context)) return; // resume it
                await engine.FinishAsync(context,"TimeExpired",token);
                // With a result, that is what the student sees. If too little was answered the test was cancelled: nothing
                // to show, so go on and start a fresh one.
                if(context.Attempt.Status!=AttemptStatus.Cancelled) return;
            }
            // A new test is only offered a while after the last saved result. Resuming a test that is already running (above)
            // and starting again after a cancelled one are not held back: neither is a retake of a result.
            var latest=await AdaptivePlacementViews.LatestResultAsync(db,student,token);
            if(latest is not null && RetakeAvailableAt(latest.SavedAt,runtimeCooldown?.RetakeCooldown)>DateTimeOffset.UtcNow) throw Error("ADAPTIVE_RETAKE_COOLDOWN");
            var bank=await db.CatalogBanks.AsNoTracking().SingleOrDefaultAsync(b=>b.ManagementScope==CatalogWorkflowPolicy.SharedScope &&
                b.Status=="Active" && b.Bank.Type==BankType.Placement && b.LegacyPlacementRetiredAt!=null,token)
                ?? throw Error("ADAPTIVE_NOT_AVAILABLE");
            var policy=await PlacementConfigurationReader.CurrentAsync(db,bank.BankId,token) ?? throw Error("ADAPTIVE_NOT_AVAILABLE");
            var input=PlacementConfigurationReader.Policy(policy);
            var assessment=await db.AssessmentDeliveryConfigs.AsNoTracking().Where(c=>c.BlueprintVersionId==policy.Id &&
                db.Assessments.Any(a=>a.Id==c.AssessmentId && a.Status==AssessmentStatus.Published)).Select(c=>(long?)c.AssessmentId).SingleOrDefaultAsync(token)
                ?? throw Error("ADAPTIVE_NOT_AVAILABLE");
            var nextNumber = (await db.AssessmentAttempts.Where(a => a.AssessmentId == assessment && a.StudentId == student)
                .MaxAsync(a => (int?)a.AttemptNumber, token) ?? 0) + 1;
            if (nextNumber > short.MaxValue) throw Error("ADAPTIVE_ATTEMPT_LIMIT");
            var skills=await AdaptivePlacementPool.RequireReadyAsync(db,bank.BankId,input,token);
            var attempt=new AssessmentAttempt { AssessmentId=assessment,StudentId=student,AttemptNumber=(short)nextNumber,StartedAt=DateTimeOffset.UtcNow,MaxScore=0 };
            db.AssessmentAttempts.Add(attempt);await db.SaveChangesAsync(token);id=attempt.Id;
            var snapshot=new AttemptDeliverySnapshot { AttemptId=id,BlueprintVersionId=policy.Id,AlgorithmVersion=policy.AlgorithmVersion,
                PolicySnapshotJson=Snapshot(input,skills) };
            db.AttemptDeliverySnapshots.Add(snapshot);await db.SaveChangesAsync(token);
            var started=new AdaptivePlacementSession.Context(attempt,snapshot,input);
            if(started.IsV3)
            {
                // Nothing answered yet and no block yet: the first group is chosen without reading either again, and what the student sees
                // first is composed from it.
                var first=await PlacementV3.AllocateAsync(engine,db,started,token,[],0) ?? throw Error("ADAPTIVE_POOL_EXHAUSTED");
                composed=AdaptivePlacementViews.Compose(started,id,new PlacementBlock(first.Block.Id,first.Block.SequenceNo,first.Skill,first.Passage,false,0,
                    input.AudioGrants,[first.First],null),0,1);
            }
            else if(!await engine.AllocateAsync(started,token)) throw Error("ADAPTIVE_POOL_EXHAUSTED");
        },ct);
        Committed(engine,accelerator,student);
        await engine.RecordLearningAsync(ct);
        return composed ?? await AdaptivePlacementViews.StateAsync(db,id,student,ct);
    }
    /// <summary>After the transaction committed: keep what the next answer needs, and prepare the group that follows the question on show.</summary>
    internal static void Committed(AdaptivePlacementSession engine,PlacementAccelerator? accelerator,long student)
    {
        if(accelerator is null) return;
        if(engine.Memory is {} memory) accelerator.Remember(memory);
        if(engine.LastOfBlockShown is {} shown) accelerator.Schedule(shown,student,engine.Memory);
    }
}
public sealed class GetAdaptivePlacementStateHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<GetAdaptivePlacementStateQuery,AdaptivePlacementState>
{
    public async Task<AdaptivePlacementState> Handle(GetAdaptivePlacementStateQuery r,CancellationToken ct)=>
        await AdaptivePlacementViews.StateAsync(db,r.AttemptId,await AdaptivePlacementViews.StudentAsync(db,user,ct),ct);
}
public sealed class SaveAdaptivePlacementAnswersHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<SaveAdaptivePlacementAnswersCommand,AdaptivePlacementState>
{
    public async Task<AdaptivePlacementState> Handle(SaveAdaptivePlacementAnswersCommand r,CancellationToken ct)
    {
        PlacementAnswerValidation.Require(r.ExpectedRevision,r.Answers);var student=await AdaptivePlacementViews.StudentAsync(db,user,ct);
        AdaptivePlacementSession.Context? known=null;
        await db.ExecutePlacementSessionAsync(student,async token=>
        {
            var engine=new AdaptivePlacementSession(db);var context=await engine.OwnedAsync(r.AttemptId,student,token);known=context;
            if(context.Attempt.Status!=AttemptStatus.InProgress) throw Error("ADAPTIVE_ALREADY_FINISHED");
            if(AdaptivePlacementSession.Expired(context)) throw Error("ADAPTIVE_TIME_EXPIRED");
            AdaptivePlacementSession.Revision(context,r.ExpectedRevision);
            var block=await engine.CurrentAsync(r.AttemptId,token);
            if(block?.Id!=r.BlockId) throw Error("ADAPTIVE_BLOCK_CHANGED");
            await engine.SaveDraftsAsync(block,r.Answers,token,context.PerItem);context.Snapshot.ProgressRevision++;await db.SaveChangesAsync(token);
        },ct);
        return await AdaptivePlacementViews.StateAsync(db,r.AttemptId,student,ct,known);
    }
}
public sealed class SubmitAdaptivePlacementBlockHandler(IApplicationDbContext db,ICurrentUserService user,ILogger<SubmitAdaptivePlacementBlockHandler>? logger=null,
    PlacementAccelerator? accelerator=null)
    : IRequestHandler<SubmitAdaptivePlacementBlockCommand,AdaptivePlacementState>
{
    public async Task<AdaptivePlacementState> Handle(SubmitAdaptivePlacementBlockCommand r,CancellationToken ct)
    {
        PlacementAnswerValidation.Require(r.ExpectedRevision,r.Answers);var student=await AdaptivePlacementViews.StudentAsync(db,user,ct);
        AdaptivePlacementSession.Context? known=null;AdaptivePlacementState? composed=null;
        var engine=new AdaptivePlacementSession(db,logger);
        await db.ExecutePlacementSessionAsync(student,async token=>
        {
            composed=null;
            var context=await engine.OwnedAsync(r.AttemptId,student,token);known=context;
            if(context.Attempt.Status!=AttemptStatus.InProgress) return;
            if(AdaptivePlacementSession.Expired(context)){await engine.FinishAsync(context,"TimeExpired",token);return;}
            // v3 answers take the short path: few round trips, and the state to return is composed from what it already holds.
            if(context.IsV3){composed=await PlacementAnswerPath.SubmitAsync(engine,db,context,r,token,accelerator);return;}
            // Tracked on purpose: when this is the Delivered block it is also the block we grade below, so the separate
            // CurrentAsync lookup (same row) is unnecessary. Any other state still ends in ADAPTIVE_BLOCK_CHANGED.
            var previous=await db.DeliveryBlocks.SingleOrDefaultAsync(b=>b.Id==r.BlockId && b.AssessmentAttemptId==r.AttemptId,token);
            if(previous?.Status=="Submitted") return; // lost response: never apply an old batch to the new group
            if (context.PerItem && r.Answers.Length == 1 && await db.DeliveryResponses.AnyAsync(response =>
                response.DeliveryItemId == r.Answers[0].ItemId && db.DeliveryItems.Any(item => item.Id == response.DeliveryItemId &&
                    db.DeliveryBlocks.Any(parent => parent.Id == item.BlockId && parent.AssessmentAttemptId == r.AttemptId)), token)) return;
            AdaptivePlacementSession.Revision(context,r.ExpectedRevision);
            var block=previous?.Status=="Delivered"?previous:null;
            if(block?.Id!=r.BlockId) throw Error("ADAPTIVE_BLOCK_CHANGED");
            if (context.PerItem && r.Answers.Length != 1) throw Error("ADAPTIVE_ANSWERS_INVALID");
            await engine.SaveDraftsAsync(block,r.Answers,token,context.PerItem);
            if (context.PerItem)
            {
                await engine.SubmitItemAsync(context, block, token);
                if (block.Status == "Delivered")
                {
                    await engine.PresentNextAsync(context, block, token);
                    return;
                }
            }
            else await engine.GradeAsync(block,true,token);
            var history=await engine.HistoryAsync(context,token);
            if(history.Count>=context.Policy.MaximumItems) await engine.FinishAsync(context,"MaximumItems",token);
            else if(await engine.CanStopAsync(context,history,token)) await engine.FinishAsync(context,"StableEvidence",token);
            else if(!await engine.AllocateAsync(context,token)) await engine.FinishAsync(context,"PoolExhausted",token);
        },ct);
        StartAdaptivePlacementHandler.Committed(engine,accelerator,student);
        await engine.RecordLearningAsync(ct);
        return composed ?? await AdaptivePlacementViews.StateAsync(db,r.AttemptId,student,ct,known);
    }
}
public sealed class CancelAdaptivePlacementHandler(IApplicationDbContext db,ICurrentUserService user,ILogger<CancelAdaptivePlacementHandler>? logger=null)
    : IRequestHandler<CancelAdaptivePlacementCommand,AdaptivePlacementState>
{
    public async Task<AdaptivePlacementState> Handle(CancelAdaptivePlacementCommand r,CancellationToken ct)
    {
        var student=await AdaptivePlacementViews.StudentAsync(db,user,ct);
        // Until the migration is applied the database cannot record a cancelled test; say so instead of failing on a constraint.
        if(!await db.HasPlacementCancelSchemaAsync(ct)) throw Error("ADAPTIVE_CANCEL_SCHEMA_REQUIRED");
        var engine=new AdaptivePlacementSession(db,logger);
        await db.ExecutePlacementSessionAsync(student,async token=>
        {
            var context=await engine.OwnedAsync(r.AttemptId,student,token);
            if(context.Attempt.Status!=AttemptStatus.InProgress) return; // already ended: report how
            // Time already ran out: settle it by the normal rule (a result if enough was answered) rather than discard it.
            if(AdaptivePlacementSession.Expired(context)) await engine.FinishAsync(context,"TimeExpired",token);
            else await engine.CancelAsync(context,token);
        },ct);
        await engine.RecordLearningAsync(ct); // nothing to record for a quit; a test settled by the clock may have a result
        return await AdaptivePlacementViews.StateAsync(db,r.AttemptId,student,ct);
    }
}
public sealed class FinishAdaptivePlacementHandler(IApplicationDbContext db,ICurrentUserService user,ILogger<FinishAdaptivePlacementHandler>? logger=null)
    : IRequestHandler<FinishAdaptivePlacementCommand,AdaptivePlacementState>
{
    public async Task<AdaptivePlacementState> Handle(FinishAdaptivePlacementCommand r,CancellationToken ct)
    {
        PlacementAnswerValidation.Require(r.ExpectedRevision,r.Answers);var student=await AdaptivePlacementViews.StudentAsync(db,user,ct);
        var engine=new AdaptivePlacementSession(db,logger);
        await db.ExecutePlacementSessionAsync(student,async token=>
        {
            var context=await engine.OwnedAsync(r.AttemptId,student,token);
            if(context.Attempt.Status!=AttemptStatus.InProgress) return;
            var expired=AdaptivePlacementSession.Expired(context);
            if(!expired)
            {
                AdaptivePlacementSession.Revision(context,r.ExpectedRevision);var block=await engine.CurrentAsync(r.AttemptId,token);
                if(block?.Id!=r.BlockId) throw Error("ADAPTIVE_BLOCK_CHANGED");
                if(block is not null) await engine.SaveDraftsAsync(block,r.Answers,token);
            }
            await engine.FinishAsync(context,expired?"TimeExpired":"StudentFinished",token);
        },ct);
        await engine.RecordLearningAsync(ct);
        return await AdaptivePlacementViews.StateAsync(db,r.AttemptId,student,ct);
    }
}
public sealed class GetAdaptivePlacementResultHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<GetAdaptivePlacementResultQuery,AdaptivePlacementResult>
{
    public async Task<AdaptivePlacementResult> Handle(GetAdaptivePlacementResultQuery r,CancellationToken ct)
    {
        var actor=await CurrentActorResolver.GetRequiredAsync(db,user,ct);
        if(actor.Role is not (UserRole.Student or UserRole.Coordinator)) throw new ForbiddenAccessException();
        if(!await db.HasCatalogAuthoringSchemaAsync(ct)) throw Error("CATALOG_SCHEMA_REQUIRED");
        var student=await db.AssessmentAttempts.AsNoTracking().Where(a=>a.Id==r.AttemptId).Select(a=>(long?)a.StudentId).SingleOrDefaultAsync(ct);
        if(student is null || actor.Role==UserRole.Student && actor.Id!=student) throw new NotFoundException("Placement result",r.AttemptId);
        return await AdaptivePlacementViews.ResultAsync(db,r.AttemptId,ct);
    }
}
public sealed class RequestAdaptivePlacementAudioHandler(IApplicationDbContext db,ICurrentUserService user,IFileStorageService storage)
    : IRequestHandler<RequestAdaptivePlacementAudioCommand,PlacementAudioGrant>
{
    public async Task<PlacementAudioGrant> Handle(RequestAdaptivePlacementAudioCommand r,CancellationToken ct)
    {
        if(string.IsNullOrWhiteSpace(r.RequestKey) || r.RequestKey.Length>100) throw Error("ADAPTIVE_ANSWERS_INVALID");
        var student=await AdaptivePlacementViews.StudentAsync(db,user,ct);PlacementAudioGrant result=null!;
        await db.ExecutePlacementSessionAsync(student,async token=>
        {
            var engine=new AdaptivePlacementSession(db);var context=await engine.OwnedAsync(r.AttemptId,student,token);
            if(context.Attempt.Status!=AttemptStatus.InProgress || AdaptivePlacementSession.Expired(context)) throw Error("ADAPTIVE_TIME_EXPIRED");
            var block=await engine.CurrentAsync(r.AttemptId,token);if(block?.Id!=r.BlockId) throw Error("ADAPTIVE_BLOCK_CHANGED");
            var stimulus=await (from s in db.QuestionSetVersions.AsNoTracking() join v in db.ContentStimulusVersions.AsNoTracking()
                on s.StimulusVersionId equals (long?)v.Id where s.Id==block.QuestionSetVersionId && v.Kind=="Listening" select v).SingleOrDefaultAsync(token)
                ?? throw Error("ADAPTIVE_AUDIO_UNAVAILABLE");
            var old=await db.ContentAudioAccesses.AsNoTracking().SingleOrDefaultAsync(a=>a.BlockId==block.Id && a.RequestKey==r.RequestKey,token);
            var number=old?.GrantNumber ?? await db.ContentAudioAccesses.CountAsync(a=>a.BlockId==block.Id && a.Status=="Granted",token)+1;
            if(number>context.Policy.AudioGrants) throw Error("ADAPTIVE_AUDIO_LIMIT");
            var expiry=DateTimeOffset.UtcNow.AddSeconds(90);var deadline=context.Attempt.StartedAt.AddMinutes(context.Policy.Minutes);
            if(expiry>deadline) expiry=deadline;
            var url=await storage.GetPresignedUrlAsync(stimulus.AudioStorageKey!,expiry-DateTimeOffset.UtcNow,token);
            if(old is null)
            {db.ContentAudioAccesses.Add(new(){BlockId=block.Id,StimulusVersionId=stimulus.Id,RequestKey=r.RequestKey,GrantNumber=number});await db.SaveChangesAsync(token);}
            result=new(url,number,context.Policy.AudioGrants,expiry);
        },ct);
        return result;
    }
}
