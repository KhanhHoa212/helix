using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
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
        return new(){Items=rows.Select(x=>new PlacementHistoryRow(x.AttemptId,x.AssessmentId,x.AssessmentTitle!,x.TotalScore,x.MaxScore,x.Percent,
            x.CreatedAt,x.EstimatedCefr,x.EstimationStatus)).ToArray(),
            PageNumber=r.PageNumber,PageSize=r.PageSize,TotalCount=count};
    }
}

public sealed class GetAdaptivePlacementAvailabilityHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<GetAdaptivePlacementAvailabilityQuery,AdaptivePlacementAvailability>
{
    public async Task<AdaptivePlacementAvailability> Handle(GetAdaptivePlacementAvailabilityQuery r,CancellationToken ct)
    {
        var actor=await CurrentActorResolver.GetRequiredAsync(db,user,ct);
        if(actor.Role!=UserRole.Student) throw new ForbiddenAccessException();
        if(!await db.HasCatalogAuthoringSchemaAsync(ct)) return new(false,"CATALOG_SCHEMA_REQUIRED",null,null,null);
        if (!await db.HasPlacementCompletionSchemaAsync(ct)) return new(false,"ADAPTIVE_SCHEMA_REQUIRED",null,null,null);
        var resume=await (from s in db.AttemptDeliverySnapshots.AsNoTracking() join a in db.AssessmentAttempts.AsNoTracking() on s.AttemptId equals a.Id
            where a.StudentId==actor.Id && a.Status==AttemptStatus.InProgress && SupportedAlgorithms.Contains(s.AlgorithmVersion)
            orderby a.StartedAt descending,a.Id descending select new{a.Id,s.PolicySnapshotJson}).FirstOrDefaultAsync(ct);
        var last=await (from e in db.ResultEstimates.AsNoTracking() join a in db.AssessmentAttempts.AsNoTracking() on e.AttemptId equals a.Id
            where a.StudentId==actor.Id && e.IsCurrent && SupportedAlgorithms.Contains(e.MethodVersion) orderby e.CreatedAt descending,e.Id descending select (long?)a.Id).FirstOrDefaultAsync(ct);
        var bank=await db.CatalogBanks.AsNoTracking().SingleOrDefaultAsync(b=>b.ManagementScope==CatalogWorkflowPolicy.SharedScope && b.Status=="Active" && b.Bank.Type==BankType.Placement,ct);
        var policy=bank is null?null:await PlacementConfigurationReader.CurrentAsync(db,bank.BankId,ct);
        var live=bank?.LegacyPlacementRetiredAt is not null && policy is not null && await db.AssessmentDeliveryConfigs.AnyAsync(c=>c.BlueprintVersionId==policy.Id &&
            db.Assessments.Any(a=>a.Id==c.AssessmentId && a.Status==AssessmentStatus.Published),ct);
        return new(live, live ? null : "ADAPTIVE_NOT_AVAILABLE", resume?.Id, last,
            resume is not null?Summary(FromSnapshot(resume.PolicySnapshotJson)):policy is null?null:Summary(PlacementConfigurationReader.Policy(policy)),live);
    }
}
public sealed class StartAdaptivePlacementHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<StartAdaptivePlacementCommand,AdaptivePlacementState>
{
    public async Task<AdaptivePlacementState> Handle(StartAdaptivePlacementCommand r,CancellationToken ct)
    {
        var student=await AdaptivePlacementViews.StudentAsync(db,user,ct);long id=0;
        await db.ExecutePlacementSessionAsync(student,async token=>
        {
            var engine=new AdaptivePlacementSession(db);
            var existing=await (from s in db.AttemptDeliverySnapshots.AsNoTracking() join a in db.AssessmentAttempts.AsNoTracking() on s.AttemptId equals a.Id
                where a.StudentId==student && a.Status==AttemptStatus.InProgress && SupportedAlgorithms.Contains(s.AlgorithmVersion)
                orderby a.StartedAt descending,a.Id descending select (long?)a.Id).FirstOrDefaultAsync(token);
            if(existing is long ongoing)
            {
                id=ongoing;var context=await engine.OwnedAsync(id,student,token);
                if(AdaptivePlacementSession.Expired(context)) await engine.FinishAsync(context,"TimeExpired",token);
                return;
            }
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
            await AdaptivePlacementPool.RequireReadyAsync(db,bank.BankId,input,token);
            var attempt=new AssessmentAttempt { AssessmentId=assessment,StudentId=student,AttemptNumber=(short)nextNumber,StartedAt=DateTimeOffset.UtcNow,MaxScore=0 };
            db.AssessmentAttempts.Add(attempt);await db.SaveChangesAsync(token);id=attempt.Id;
            var snapshot=new AttemptDeliverySnapshot { AttemptId=id,BlueprintVersionId=policy.Id,AlgorithmVersion=policy.AlgorithmVersion,
                PolicySnapshotJson=Snapshot(input,await AdaptivePlacementPool.SkillsAsync(db,token)) };
            db.AttemptDeliverySnapshots.Add(snapshot);await db.SaveChangesAsync(token);
            if(!await engine.AllocateAsync(new(attempt,snapshot,input),token)) throw Error("ADAPTIVE_POOL_EXHAUSTED");
        },ct);
        return await AdaptivePlacementViews.StateAsync(db,id,student,ct);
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
public sealed class SubmitAdaptivePlacementBlockHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<SubmitAdaptivePlacementBlockCommand,AdaptivePlacementState>
{
    public async Task<AdaptivePlacementState> Handle(SubmitAdaptivePlacementBlockCommand r,CancellationToken ct)
    {
        PlacementAnswerValidation.Require(r.ExpectedRevision,r.Answers);var student=await AdaptivePlacementViews.StudentAsync(db,user,ct);
        AdaptivePlacementSession.Context? known=null;
        await db.ExecutePlacementSessionAsync(student,async token=>
        {
            var engine=new AdaptivePlacementSession(db);var context=await engine.OwnedAsync(r.AttemptId,student,token);known=context;
            if(context.Attempt.Status!=AttemptStatus.InProgress) return;
            if(AdaptivePlacementSession.Expired(context)){await engine.FinishAsync(context,"TimeExpired",token);return;}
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
            var history=await engine.HistoryAsync(r.AttemptId,token);
            if(history.Count>=context.Policy.MaximumItems) await engine.FinishAsync(context,"MaximumItems",token);
            else if(CanStop(context.Policy,history)) await engine.FinishAsync(context,"StableEvidence",token);
            else if(!await engine.AllocateAsync(context,token)) await engine.FinishAsync(context,"PoolExhausted",token);
        },ct);
        return await AdaptivePlacementViews.StateAsync(db,r.AttemptId,student,ct,known);
    }
}
public sealed class FinishAdaptivePlacementHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<FinishAdaptivePlacementCommand,AdaptivePlacementState>
{
    public async Task<AdaptivePlacementState> Handle(FinishAdaptivePlacementCommand r,CancellationToken ct)
    {
        PlacementAnswerValidation.Require(r.ExpectedRevision,r.Answers);var student=await AdaptivePlacementViews.StudentAsync(db,user,ct);
        await db.ExecutePlacementSessionAsync(student,async token=>
        {
            var engine=new AdaptivePlacementSession(db);var context=await engine.OwnedAsync(r.AttemptId,student,token);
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
