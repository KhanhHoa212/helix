using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Application.Features.QuestionCatalog.Queries;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog.Commands;

public sealed record CheckCatalogEntryCommand(BankType BankType, string EntryId) : IRequest<CatalogCheckDto>;
public sealed record CatalogCheckDto(long Id, string ContentFingerprint, string ExecutionStatus,
    IReadOnlyList<CatalogQualityFinding> Findings, string? ErrorCode);
public sealed record ApproveCatalogEntryCommand(BankType BankType, string EntryId,
    DateTimeOffset ExpectedUpdatedAt, long QualityCheckId, string? ReviewComment) : IRequest<CatalogMutationResult>;
public sealed record DeleteCatalogEntryCommand(BankType BankType, string EntryId,
    DateTimeOffset ExpectedUpdatedAt) : IRequest;

internal sealed record ReviewTarget(QuestionSetVersion Set, QuestionContentVersion[] Questions,
    QuestionContentVersion? Standalone, ContentStimulusVersion? Stimulus, string TopicFingerprint)
{
    internal string Fingerprint => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(
        JsonSerializer.Serialize(new
        {
            Version = "catalog-review-v2",
            Questions = Questions.Select(QuestionContentPolicy.DraftFingerprint),
            Source = Stimulus is null ? null : new
            {
                Stimulus.Id, Stimulus.Kind, Stimulus.Title, Stimulus.Text,
                Stimulus.AudioStorageKey, Stimulus.Transcript, Stimulus.DurationMilliseconds,
                Stimulus.ContentHash, Stimulus.SourceSegmentId
            },
            Set.Instructions,
            TopicFingerprint
        }))));
    internal DateTimeOffset UpdatedAt => Standalone?.UpdatedAt ?? Set.UpdatedAt;
    internal long Id => Standalone?.Id ?? Set.Id;
    internal string EntryId => Standalone is null ? $"set-{Set.Id}" : $"q-{Standalone.Id}";
}

internal static class CatalogReviewReader
{
    internal static async Task<ReviewTarget> LoadAsync(IApplicationDbContext db, long bankId, string entryId, CancellationToken ct, bool track = true)
    {
        var (kind,id)=CatalogReader.ParseId(entryId);
        IQueryable<QuestionSetVersion> setQuery=db.QuestionSetVersions.Include(s=>s.Items).ThenInclude(i=>i.QuestionVersion).ThenInclude(q=>q.Options);
        if (!track) setQuery=setQuery.AsNoTracking();
        var set=kind=="questionSet"
            ? await setQuery.SingleOrDefaultAsync(s=>s.Id==id && s.BankId==bankId && s.DeletedAt==null,ct)
            : await setQuery.SingleOrDefaultAsync(s=>s.BankId==bankId && s.StimulusVersionId==null && s.DeletedAt==null && s.Items.Any(i=>i.QuestionVersionId==id),ct);
        if (set is null) throw new NotFoundException("Catalog entry",id);
        var questions=set.Items.OrderBy(i=>i.DisplayOrder).Select(i=>i.QuestionVersion).ToArray();
        if (questions.Length==0 || questions.Any(q=>q.DeletedAt!=null))
            throw new ConflictException("This set contains removed content. Create or open a complete draft.","CATALOG_INCOMPLETE_SET");
        var stimulus=set.StimulusVersionId is long sid ? await db.ContentStimulusVersions.AsNoTracking().SingleAsync(s=>s.Id==sid,ct) : null;
        var ids=questions.Select(q=>q.Id).ToArray();
        var objectiveQuery=db.QuestionObjectiveLinks.Where(o=>ids.Contains(o.QuestionVersionId));
        var objectiveLinks=await (track ? objectiveQuery : objectiveQuery.AsNoTracking()).ToArrayAsync(ct);
        if (!track) foreach(var question in questions) question.Objectives=objectiveLinks.Where(o=>o.QuestionVersionId==question.Id).ToList();
        var topics=await db.QuestionTopicLinks.AsNoTracking().Where(t=>ids.Contains(t.QuestionVersionId))
            .OrderBy(t=>t.QuestionVersionId).ThenBy(t=>t.TopicId).Select(t=>new{t.QuestionVersionId,t.TopicId}).ToArrayAsync(ct);
        var topicFingerprint=string.Join(',',topics.Select(t=>$"{t.QuestionVersionId}:{t.TopicId}"));
        return new(set,questions,kind=="question" ? questions.Single(q=>q.Id==id) : null,stimulus,topicFingerprint);
    }

    internal static async Task<List<CatalogQualityFinding>> FindingsAsync(IApplicationDbContext db, ReviewTarget target, long bankId, CancellationToken ct, bool placement = true)
    {
        var findings=new List<CatalogQualityFinding>();
        foreach(var q in target.Questions)
        {
            var topics=await (from link in db.QuestionTopicLinks join topic in db.ContentTopics on link.TopicId equals topic.Id
                where link.QuestionVersionId==q.Id && topic.IsActive select link.Id).CountAsync(ct);
            var primary=await (from link in db.QuestionObjectiveLinks join objective in db.LearningObjectives on link.ObjectiveId equals objective.Id
                where link.QuestionVersionId==q.Id && link.IsPrimary && objective.IsActive && objective.SkillAreaId==q.SkillAreaId select link.Id).CountAsync(ct);
            findings.AddRange(QuestionContentPolicy.PublicationErrors(q,primary,topics)
                .Select(message=>new CatalogQualityFinding("CATALOG_CONTENT_INVALID","blocker",message,null,$"questions.{q.Id}")));
            var duplicate=await db.QuestionContentVersions.AsNoTracking()
                .Where(v=>v.DuplicateFingerprint==q.DuplicateFingerprint && v.QuestionId!=q.QuestionId && v.DeletedAt==null && v.ReviewStatus=="Approved")
                .OrderBy(v=>v.Id).Select(v=>new{v.Id,v.BankId}).FirstOrDefaultAsync(ct);
            if(duplicate is not null)
                findings.Add(new(duplicate.BankId==bankId ? "CATALOG_DUPLICATE_IN_BANK" : "CATALOG_DUPLICATE_OTHER_BANK","blocker",
                    "An approved copy of this question already exists. Use the existing question or create genuinely different content.",
                    $"q-{duplicate.Id}",$"questions.{q.Id}"));
            var candidates=await db.QuestionContentVersions.AsNoTracking().Where(v=>v.BankId!=bankId && v.SkillAreaId==q.SkillAreaId &&
                v.DeletedAt==null && v.ReviewStatus=="Approved").OrderByDescending(v=>v.Id).Take(500)
                .Select(v=>new{v.Id,v.Prompt,v.StimulusVersionId}).ToArrayAsync(ct);
            static HashSet<string> Words(string text)=>System.Text.RegularExpressions.Regex.Matches(text.ToLowerInvariant(),@"[\p{L}\p{N}]+")
                .Select(m=>m.Value).ToHashSet(StringComparer.Ordinal);
            var words=Words(q.Prompt);
            var similar=candidates.FirstOrDefault(v=>{ var other=Words(v.Prompt);return words.Count>=5 &&
                (double)words.Intersect(other).Count()/Math.Max(1,words.Union(other).Count())>=0.85; });
            if(similar is not null) findings.Add(new("CATALOG_SIMILAR_OTHER_BANK","warning",
                "A recent question in the other bank has very similar wording. Review possible practice exposure before approval.",$"q-{similar.Id}",$"questions.{q.Id}"));
            if(target.Stimulus is not null && await db.ContentStimulusVersions.AsNoTracking().AnyAsync(s=>s.ContentHash==target.Stimulus.ContentHash &&
                db.ContentStimuli.Any(st=>st.Id==s.StimulusId && st.BankId!=bankId),ct))
                findings.Add(new("CATALOG_SHARED_SOURCE_OTHER_BANK","warning","The same passage or recording is used in the other bank. Consider what students may already have seen.",null,$"questions.{q.Id}.source"));
            // Historical Practice assessments may reference a question that still belongs to a Placement bank.
            // Inspect actual use, not only the bank label, when flagging previously exposed material.
            var text=q.Prompt.ToLower();
            var legacyCandidates=await db.Questions.AsNoTracking().Include(old=>old.Options)
                .Where(old=>old.Content.ToLower()==text && db.AssessmentQuestions.Any(aq=>aq.QuestionId==old.Id &&
                    db.Assessments.Any(a=>a.Id==aq.AssessmentId && a.Purpose==AssessmentPurpose.Practice)))
                .Take(100).ToArrayAsync(ct);
            if(placement && legacyCandidates.Any(old=>CatalogWorkflowPolicy.Fingerprint(old.Content,old.Options.Select(o=>o.Content),target.Stimulus?.Text ?? target.Stimulus?.ContentHash)==q.DuplicateFingerprint))
                findings.Add(new("CATALOG_PREVIOUS_PRACTICE_EXPOSURE","blocker",
                    "This question was previously included in practice. Do not reuse it as an unseen Placement question.",null,$"questions.{q.Id}"));
        }
        return findings;
    }
}

public sealed class CheckCatalogEntryHandler(IApplicationDbContext db, ICurrentUserService user, ICatalogAiReviewer reviewer)
    : IRequestHandler<CheckCatalogEntryCommand,CatalogCheckDto>
{
    public async Task<CatalogCheckDto> Handle(CheckCatalogEntryCommand request,CancellationToken ct)
    {
        var actor=await CatalogAuthoringAccess.RequireAsync(db,user,ct);
        var bank=await CatalogAuthoringAccess.BankAsync(db,request.BankType,ct);
        var target=await CatalogReviewReader.LoadAsync(db,bank.BankId,request.EntryId,ct,track:false);
        var fingerprint=target.Fingerprint;
        var findings=await CatalogReviewReader.FindingsAsync(db,target,bank.BankId,ct,request.BankType==BankType.Placement);
        var skillIds=target.Questions.Select(q=>q.SkillAreaId).Distinct().ToArray();
        var skills=await db.SkillAreas.AsNoTracking().Where(s=>skillIds.Contains(s.Id)).ToDictionaryAsync(s=>s.Id,s=>s.Name,ct);
        var contexts=new List<CatalogReviewQuestion>();
        foreach(var q in target.Questions)
        {
            var source=target.Stimulus?.Text ?? target.Stimulus?.Transcript;
            if(q.SourceSegmentId is long id) { var excerpt=await db.SourceSegments.Where(s=>s.Id==id).Select(s=>s.ExtractedText).SingleOrDefaultAsync(ct); if(excerpt is not null) source=(source ?? "")+"\nSource excerpt:\n"+excerpt; }
            using var explanation=JsonDocument.Parse(q.ExplanationJson);
            var rationale=explanation.RootElement.TryGetProperty("rationale",out var value) ? value.GetString() ?? "" : "";
            contexts.Add(new(q.Id,q.Prompt,skills[q.SkillAreaId],q.TargetCefr,
                q.Options.OrderBy(o=>o.DisplayOrder).Select(o=>new CatalogReviewOption(o.OptionKey,o.Content)).ToArray(),
                q.Options.Where(o=>o.IsCorrect).Select(o=>o.OptionKey).ToArray(),rationale,source));
        }
        // No network call is made while holding the database authoring lock.
        var result=findings.Any(f=>f.Severity=="blocker")
            ? new CatalogAiCheckResult("Succeeded","not-run","catalog-structure-v1",[])
            : await reviewer.ReviewAsync(contexts,ct);
        findings.AddRange(result.Findings);
        var report=new ContentQualityCheck
        {
            QuestionVersionId=target.Standalone?.Id,SetVersionId=target.Standalone is null ? target.Set.Id : null,
            ContentFingerprint=fingerprint,SourceFingerprint=target.Stimulus?.ContentHash ?? "",
            Model=result.Model,PromptVersion=result.PromptVersion,ExecutionStatus=result.ExecutionStatus,
            FindingsJson=JsonSerializer.Serialize(findings),ErrorCode=result.ErrorCode,RequestedBy=actor.Id,FinishedAt=DateTimeOffset.UtcNow
        };
        // Reload after external I/O so an old check can never authorize a concurrent edit.
        await db.ExecuteCatalogAuthoringAsync(async token=>
        {
            var current=await CatalogReviewReader.LoadAsync(db,bank.BankId,request.EntryId,token);
            if(current.Fingerprint!=fingerprint)
                throw new ConflictException("The content changed during the check. Run the check again.","CATALOG_CHECK_STALE");
            db.ContentQualityChecks.Add(report); await db.SaveChangesAsync(token);
        },ct);
        return new(report.Id,fingerprint,result.ExecutionStatus,findings,result.ErrorCode);
    }
}

public sealed class ApproveCatalogEntryHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<ApproveCatalogEntryCommand,CatalogMutationResult>
{
    public async Task<CatalogMutationResult> Handle(ApproveCatalogEntryCommand request,CancellationToken token)
    {
        var actor=await CatalogAuthoringAccess.RequireAsync(db,user,token);
        CatalogMutationResult result=null!;
        await db.ExecuteCatalogAuthoringAsync(async ct=>
        {
            var bank=await CatalogAuthoringAccess.BankAsync(db,request.BankType,ct);
            var target=await CatalogReviewReader.LoadAsync(db,bank.BankId,request.EntryId,ct);
            CatalogDraftWriter.CheckRevision(target.UpdatedAt,request.ExpectedUpdatedAt);
            if(target.Set.ReviewStatus!="Draft" || target.Set.SealedAt is not null)
                throw new ConflictException("This content is already reviewed. Reload it before continuing.","CATALOG_VERSION_SEALED");
            var report=await db.ContentQualityChecks.AsNoTracking().SingleOrDefaultAsync(r=>r.Id==request.QualityCheckId &&
                (target.Standalone==null ? r.SetVersionId==target.Set.Id : r.QuestionVersionId==target.Standalone.Id),ct);
            if(report is null || report.ContentFingerprint!=target.Fingerprint || report.PolicyVersion!="catalog-quality-v1")
                throw new ConflictException("Run a check against the current content before approval.","CATALOG_CHECK_STALE");
            if(report.ExecutionStatus!="Succeeded")
                throw new ConflictException("The AI check did not complete. The content remains a draft.",report.ErrorCode ?? "CATALOG_CHECK_FAILED");
            var findings=JsonSerializer.Deserialize<CatalogQualityFinding[]>(report.FindingsJson) ?? [];
            var currentIssues=await CatalogReviewReader.FindingsAsync(db,target,bank.BankId,ct,request.BankType==BankType.Placement);
            if(findings.Concat(currentIssues).Any(f=>f.Severity=="blocker"))
                throw new ConflictException("Resolve the blocking issues before approving this content.","CATALOG_REVIEW_BLOCKED");
            if(findings.Concat(currentIssues).Any(f=>f.Severity=="warning") && string.IsNullOrWhiteSpace(request.ReviewComment))
                throw new ConflictException("Review the warnings and record the reason for your decision.","CATALOG_REVIEW_NOTE_REQUIRED");
            target.Set.ReviewStatus="InReview";
            await db.SaveChangesAsync(ct);
            // Set sealing also seals its members; reload database hashes, never use client fingerprints as review hashes.
            await db.ReloadCatalogSealedContentAsync(target.Set.Id,ct);
            target=await CatalogReviewReader.LoadAsync(db,bank.BankId,request.EntryId,ct);
            foreach(var q in target.Questions)
                db.QuestionReviewDecisions.Add(new QuestionReviewDecision { QuestionVersionId=q.Id,Decision="Approved",ReviewerId=actor.Id,Comment=request.ReviewComment ?? "",ContentHash=q.ContentHash });
            await db.SaveChangesAsync(ct);
            foreach(var q in target.Questions)
            {
                var older=await db.QuestionContentVersions.Where(v=>v.QuestionId==q.QuestionId && v.Id!=q.Id && v.IsCurrentForSelection).ToArrayAsync(ct);
                foreach(var version in older) version.IsCurrentForSelection=false;
            }
            var previousSets=await db.QuestionSetVersions.Where(s=>s.SetKey==target.Set.SetKey && s.Id!=target.Set.Id && s.IsCurrentForSelection).ToArrayAsync(ct);
            foreach(var set in previousSets) set.IsCurrentForSelection=false;
            await db.SaveChangesAsync(ct);
            foreach(var q in target.Questions) { q.ReviewStatus="Approved"; q.EligibilityStatus="Eligible"; q.IsCurrentForSelection=true; }
            await db.SaveChangesAsync(ct);
            db.QuestionSetReviewDecisions.Add(new QuestionSetReviewDecision { SetVersionId=target.Set.Id,Decision="Approved",ReviewerId=actor.Id,Comment=request.ReviewComment ?? "",ContentHash=target.Set.ContentHash });
            await db.SaveChangesAsync(ct);
            target.Set.ReviewStatus="Approved"; target.Set.EligibilityStatus="Eligible"; target.Set.IsCurrentForSelection=true;
            await db.SaveChangesAsync(ct);
            var storedRevision=target.Standalone is not null
                ? await db.QuestionContentVersions.AsNoTracking().Where(q=>q.Id==target.Id).Select(q=>q.UpdatedAt).SingleAsync(ct)
                : await db.QuestionSetVersions.AsNoTracking().Where(q=>q.Id==target.Id).Select(q=>q.UpdatedAt).SingleAsync(ct);
            result=new(target.EntryId,target.Id,storedRevision);
        },token);
        return result;
    }
}

public sealed class DeleteCatalogEntryHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<DeleteCatalogEntryCommand>
{
    public async Task Handle(DeleteCatalogEntryCommand request,CancellationToken token)
    {
        var actor=await CatalogAuthoringAccess.RequireAsync(db,user,token);
        await db.ExecuteCatalogAuthoringAsync(async ct=>
        {
            var bank=await CatalogAuthoringAccess.BankAsync(db,request.BankType,ct);
            var target=await CatalogReviewReader.LoadAsync(db,bank.BankId,request.EntryId,ct);
            CatalogDraftWriter.CheckRevision(target.UpdatedAt,request.ExpectedUpdatedAt);
            var now=DateTimeOffset.UtcNow;
            var sets=await db.QuestionSetVersions.Include(s=>s.Items).Where(s=>s.SetKey==target.Set.SetKey).ToArrayAsync(ct);
            foreach(var set in sets) { set.DeletedAt=now;set.DeletedBy=actor.Id;set.IsCurrentForSelection=false; }
            var questionIds=target.Questions.Select(q=>q.QuestionId).ToArray();
            foreach(var id in questionIds)
            {
                var shared=await db.QuestionSetItems.AnyAsync(i=>i.QuestionVersion.QuestionId==id && i.SetVersion.SetKey!=target.Set.SetKey && i.SetVersion.DeletedAt==null,ct);
                if(shared) continue;
                foreach(var version in await db.QuestionContentVersions.Where(q=>q.QuestionId==id).ToArrayAsync(ct))
                { version.DeletedAt=now;version.DeletedBy=actor.Id;version.IsCurrentForSelection=false; }
            }
            await db.SaveChangesAsync(ct);
        },token);
    }
}
