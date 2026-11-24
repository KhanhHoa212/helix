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
public sealed record CheckCatalogEntriesBatchCommand(BankType BankType, IReadOnlyList<string> EntryIds)
    : IRequest<IReadOnlyDictionary<string, CatalogCheckDto>>;
public sealed record CatalogCheckDto(long Id, string ContentFingerprint, string ExecutionStatus,
    IReadOnlyList<CatalogQualityFinding> Findings, string? ErrorCode);
public sealed record ApproveCatalogEntryCommand(BankType BankType, string EntryId,
    DateTimeOffset ExpectedUpdatedAt, long QualityCheckId, string? ReviewComment, bool SkipAiCheck = false) : IRequest<CatalogMutationResult>;
public sealed record DeleteCatalogEntryCommand(BankType BankType, string EntryId,
    DateTimeOffset ExpectedUpdatedAt) : IRequest;
public sealed record CatalogDeleteItem(string EntryId, DateTimeOffset? ExpectedUpdatedAt = null);
public sealed record CatalogBatchDeleteResult(int DeletedCount);
public sealed record DeleteCatalogEntriesBatchCommand(BankType BankType, IReadOnlyList<CatalogDeleteItem> Items)
    : IRequest<CatalogBatchDeleteResult>;
public sealed record DeleteAllCatalogDraftsCommand(BankType BankType, string? SkillCode = null)
    : IRequest<CatalogBatchDeleteResult>;

internal sealed record ReviewTarget(QuestionSetVersion Set, QuestionContentVersion[] Questions,
    QuestionContentVersion? Standalone, ContentStimulusVersion? Stimulus)
{
    internal string Fingerprint => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(
        JsonSerializer.Serialize(new
        {
            Version = "catalog-review-v4",
            Questions = Questions.Select(QuestionContentPolicy.DraftFingerprint),
            Source = Stimulus is null ? null : new
            {
                Stimulus.Id, Stimulus.Kind, Stimulus.Title, Stimulus.Text,
                Stimulus.AudioStorageKey, Stimulus.Transcript, Stimulus.DurationMilliseconds,
                Stimulus.ContentHash, Stimulus.SourceSegmentId
            },
            Set.Instructions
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
        return new(set,questions,kind=="question" ? questions.Single(q=>q.Id==id) : null,stimulus);
    }

    internal static async Task<List<CatalogQualityFinding>> FindingsAsync(IApplicationDbContext db, ReviewTarget target, long bankId, CancellationToken ct, bool includeCrossBankSimilarity = true)
    {
        var map = await FindingsForTargetsAsync(db, [target], bankId, ct, includeCrossBankSimilarity);
        return map.TryGetValue(target.EntryId, out var findings) ? findings : [];
    }

    internal static async Task<Dictionary<string, List<CatalogQualityFinding>>> FindingsForTargetsAsync(
        IApplicationDbContext db, IReadOnlyList<ReviewTarget> targets, long bankId, CancellationToken ct,
        bool includeCrossBankSimilarity = true)
    {
        var result = targets.ToDictionary(t => t.EntryId, _ => new List<CatalogQualityFinding>(), StringComparer.Ordinal);
        var allQuestions = targets.SelectMany(t => t.Questions).ToArray();
        if (allQuestions.Length == 0) return result;

        var questionIds = allQuestions.Select(q => q.Id).Distinct().ToArray();

        var fingerprints = allQuestions.Select(q => q.DuplicateFingerprint).Where(f => !string.IsNullOrEmpty(f)).Distinct().ToArray();
        var approvedDuplicates = fingerprints.Length == 0
            ? []
            : await db.QuestionContentVersions.AsNoTracking()
                .Where(v => fingerprints.Contains(v.DuplicateFingerprint) && v.DeletedAt == null && v.ReviewStatus == "Approved")
                .OrderBy(v => v.Id)
                .Select(v => new { v.Id, v.QuestionId, v.BankId, v.DuplicateFingerprint })
                .ToArrayAsync(ct);

        static HashSet<string> Words(string text) => System.Text.RegularExpressions.Regex.Matches(text.ToLowerInvariant(), @"[\p{L}\p{N}]+")
            .Select(m => m.Value).ToHashSet(StringComparer.Ordinal);

        var candidatesBySkill = new Dictionary<int, (long Id, HashSet<string> Words)[]>();
        if (includeCrossBankSimilarity)
        {
            foreach (var skillAreaId in allQuestions.Select(q => q.SkillAreaId).Distinct())
            {
                var rawCandidates = await db.QuestionContentVersions.AsNoTracking()
                    .Where(v => v.BankId != bankId && v.SkillAreaId == skillAreaId && v.DeletedAt == null && v.ReviewStatus == "Approved")
                    .OrderByDescending(v => v.Id).Take(500)
                    .Select(v => new { v.Id, v.Prompt }).ToArrayAsync(ct);
                candidatesBySkill[skillAreaId] = rawCandidates
                    .Select(v => (v.Id, Words(v.Prompt)))
                    .Where(v => v.Item2.Count >= 5)
                    .ToArray();
            }
        }

        var stimulusHashes = targets.Where(t => t.Stimulus is not null).Select(t => t.Stimulus!.ContentHash).Distinct().ToArray();
        var sharedStimulusHashes = new HashSet<string>(StringComparer.Ordinal);
        if (stimulusHashes.Length > 0 && db.ContentStimulusVersions is not null && db.ContentStimuli is not null)
        {
            var shared = await db.ContentStimulusVersions.AsNoTracking()
                .Where(s => stimulusHashes.Contains(s.ContentHash) && db.ContentStimuli.Any(st => st.Id == s.StimulusId && st.BankId != bankId))
                .Select(s => s.ContentHash).Distinct().ToArrayAsync(ct);
            sharedStimulusHashes = shared.ToHashSet(StringComparer.Ordinal);
        }

        foreach (var target in targets)
        {
            var findings = result[target.EntryId];
            var hasSharedStimulus = target.Stimulus is not null && sharedStimulusHashes.Contains(target.Stimulus.ContentHash);
            foreach (var q in target.Questions)
            {
                findings.AddRange(QuestionContentPolicy.PublicationErrors(q)
                    .Select(message => new CatalogQualityFinding("CATALOG_CONTENT_INVALID", "blocker", message, null, $"questions.{q.Id}")));

                var duplicate = approvedDuplicates.FirstOrDefault(v => v.DuplicateFingerprint == q.DuplicateFingerprint && v.QuestionId != q.QuestionId);
                if (duplicate is not null)
                    findings.Add(new(duplicate.BankId == bankId ? "CATALOG_DUPLICATE_IN_BANK" : "CATALOG_DUPLICATE_OTHER_BANK", "blocker",
                        "An approved copy of this question already exists. Use the existing question or create genuinely different content.",
                        $"q-{duplicate.Id}", $"questions.{q.Id}"));

                if (includeCrossBankSimilarity && candidatesBySkill.TryGetValue(q.SkillAreaId, out var candidates) && candidates.Length > 0)
                {
                    var words = Words(q.Prompt);
                    if (words.Count >= 5)
                    {
                        var similar = candidates.FirstOrDefault(v =>
                            (double)words.Intersect(v.Words).Count() / Math.Max(1, words.Union(v.Words).Count()) >= 0.85);
                        if (similar.Id != 0)
                            findings.Add(new("CATALOG_SIMILAR_OTHER_BANK", "warning",
                                "A recent question in the other bank has very similar wording. Review possible practice exposure before approval.",
                                $"q-{similar.Id}", $"questions.{q.Id}"));
                    }
                }

                if (hasSharedStimulus)
                    findings.Add(new("CATALOG_SHARED_SOURCE_OTHER_BANK", "warning",
                        "The same passage or recording is used in the other bank. Consider what students may already have seen.",
                        null, $"questions.{q.Id}.source"));
            }
        }
        return result;
    }

    internal static async Task<List<CatalogReviewQuestion>> BuildReviewQuestionsAsync(
        IApplicationDbContext db, IReadOnlyList<ReviewTarget> targets, CancellationToken ct)
    {
        var allQuestions = targets.SelectMany(t => t.Questions).ToArray();
        if (allQuestions.Length == 0) return [];
        var skillIds = allQuestions.Select(q => q.SkillAreaId).Distinct().ToArray();
        var skills = await db.SkillAreas.AsNoTracking().Where(s => skillIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, s => s.Name, ct);
        var segmentIds = allQuestions.Where(q => q.SourceSegmentId.HasValue).Select(q => q.SourceSegmentId!.Value).Distinct().ToArray();
        var segments = (segmentIds.Length == 0 || db.SourceSegments is null)
            ? new Dictionary<long, string>()
            : await db.SourceSegments.AsNoTracking().Where(s => segmentIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, s => s.ExtractedText, ct);

        var contexts = new List<CatalogReviewQuestion>(allQuestions.Length);
        foreach (var target in targets)
        {
            foreach (var q in target.Questions)
            {
                var source = target.Stimulus?.Text ?? target.Stimulus?.Transcript;
                if (q.SourceSegmentId is long id && segments.TryGetValue(id, out var excerpt) && excerpt is not null)
                    source = (source ?? "") + "\nSource excerpt:\n" + excerpt;
                using var explanation = JsonDocument.Parse(q.ExplanationJson);
                var rationale = explanation.RootElement.TryGetProperty("rationale", out var value) ? value.GetString() ?? "" : "";
                contexts.Add(new(q.Id, q.Prompt, skills[q.SkillAreaId], q.TargetCefr,
                    q.Options.OrderBy(o => o.DisplayOrder).Select(o => new CatalogReviewOption(o.OptionKey, o.Content)).ToArray(),
                    q.Options.Where(o => o.IsCorrect).Select(o => o.OptionKey).ToArray(), rationale, source));
            }
        }
        return contexts;
    }

    internal static bool IsAiFinding(CatalogQualityFinding finding) =>
        finding.Code.StartsWith("AI_", StringComparison.Ordinal) || finding.Code == "AUDIO_REVIEW_REQUIRED";

    // Quote checks recorded before reviewer prompt v6 compared raw text, so a double space or curly quote left by a Word
    // extraction flagged correct evidence. Those findings carry no quotation to re-check, so they are not reused.
    internal static CatalogQualityFinding[] ReusableAiFindings(ContentQualityCheck cached, IEnumerable<CatalogQualityFinding> cachedFindings) =>
        cachedFindings.Where(IsAiFinding)
            .Where(f => f.Code != "AI_UNVERIFIED_QUOTE" || cached.PromptVersion == CatalogAiReviewVersion.Current)
            .ToArray();

    internal static async Task<ContentQualityCheck?> FindCachedCheckAsync(
        IApplicationDbContext db, ReviewTarget target, string fingerprint, CancellationToken ct)
    {
        if (db.ContentQualityChecks is null) return null;
        return await db.ContentQualityChecks.AsNoTracking()
            .Where(r => (target.Standalone == null ? r.SetVersionId == target.Set.Id : r.QuestionVersionId == target.Standalone.Id)
                && r.ContentFingerprint == fingerprint
                && r.PolicyVersion == "catalog-quality-v1"
                && r.ExecutionStatus == "Succeeded"
                && r.Model != "not-run")
            .OrderByDescending(r => r.Id)
            .FirstOrDefaultAsync(ct);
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
        var findings=await CatalogReviewReader.FindingsAsync(db,target,bank.BankId,ct);

        CatalogAiCheckResult result;
        if (findings.Any(f => f.Severity == "blocker"))
        {
            result = new CatalogAiCheckResult("Succeeded", "not-run", "catalog-structure-v1", []);
        }
        else
        {
            var cached = await CatalogReviewReader.FindCachedCheckAsync(db, target, fingerprint, ct);
            if (cached is not null)
            {
                var cachedFindings = JsonSerializer.Deserialize<CatalogQualityFinding[]>(cached.FindingsJson) ?? [];
                var aiFindings = CatalogReviewReader.ReusableAiFindings(cached, cachedFindings);
                findings.AddRange(aiFindings);
                if (JsonSerializer.Serialize(findings) == cached.FindingsJson)
                    return new(cached.Id, fingerprint, cached.ExecutionStatus, findings, cached.ErrorCode);
                result = new CatalogAiCheckResult("Succeeded", cached.Model, cached.PromptVersion, []);
            }
            else
            {
                var contexts = await CatalogReviewReader.BuildReviewQuestionsAsync(db, [target], ct);
                // No network call is made while holding the database authoring lock.
                result = await reviewer.ReviewAsync(contexts, ct);
                findings.AddRange(result.Findings);
            }
        }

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

public sealed class CheckCatalogEntriesBatchHandler(IApplicationDbContext db, ICurrentUserService user, ICatalogAiReviewer reviewer)
    : IRequestHandler<CheckCatalogEntriesBatchCommand, IReadOnlyDictionary<string, CatalogCheckDto>>
{
    public async Task<IReadOnlyDictionary<string, CatalogCheckDto>> Handle(CheckCatalogEntriesBatchCommand request, CancellationToken ct)
    {
        var actor = await CatalogAuthoringAccess.RequireAsync(db, user, ct);
        var bank = await CatalogAuthoringAccess.BankAsync(db, request.BankType, ct);
        var requestedIds = (request.EntryIds ?? [])
            .Where(id => !string.IsNullOrWhiteSpace(id))
            .Select(id => id.Trim())
            .Distinct(StringComparer.Ordinal)
            .Take(20)
            .ToArray();
        if (requestedIds.Length == 0)
            return new Dictionary<string, CatalogCheckDto>(StringComparer.Ordinal);

        var targetsByRequestedId = new Dictionary<string, ReviewTarget>(StringComparer.Ordinal);
        foreach (var entryId in requestedIds)
            targetsByRequestedId[entryId] = await CatalogReviewReader.LoadAsync(db, bank.BankId, entryId, ct, track: false);

        var targets = targetsByRequestedId.Values.DistinctBy(t => t.EntryId).ToArray();
        var fingerprints = targets.ToDictionary(t => t.EntryId, t => t.Fingerprint, StringComparer.Ordinal);
        var findingsByTarget = await CatalogReviewReader.FindingsForTargetsAsync(
            db, targets, bank.BankId, ct);

        var resultsByEntryId = new Dictionary<string, CatalogCheckDto>(StringComparer.Ordinal);
        var targetsNeedingAi = new List<ReviewTarget>();
        var pendingReports = new List<(ReviewTarget Target, string Fingerprint, List<CatalogQualityFinding> Findings, CatalogAiCheckResult AiResult)>();

        foreach (var target in targets)
        {
            var fingerprint = fingerprints[target.EntryId];
            var findings = findingsByTarget[target.EntryId];
            if (findings.Any(f => f.Severity == "blocker"))
            {
                pendingReports.Add((target, fingerprint, findings, new CatalogAiCheckResult("Succeeded", "not-run", "catalog-structure-v1", [])));
                continue;
            }
            var cached = await CatalogReviewReader.FindCachedCheckAsync(db, target, fingerprint, ct);
            if (cached is not null)
            {
                var cachedFindings = JsonSerializer.Deserialize<CatalogQualityFinding[]>(cached.FindingsJson) ?? [];
                var aiFindings = CatalogReviewReader.ReusableAiFindings(cached, cachedFindings);
                findings.AddRange(aiFindings);
                if (JsonSerializer.Serialize(findings) == cached.FindingsJson)
                {
                    resultsByEntryId[target.EntryId] = new(cached.Id, fingerprint, cached.ExecutionStatus, findings, cached.ErrorCode);
                    continue;
                }
                pendingReports.Add((target, fingerprint, findings, new CatalogAiCheckResult("Succeeded", cached.Model, cached.PromptVersion, [])));
                continue;
            }
            targetsNeedingAi.Add(target);
        }

        if (targetsNeedingAi.Count > 0)
        {
            var contexts = await CatalogReviewReader.BuildReviewQuestionsAsync(db, targetsNeedingAi, ct);
            var batchAiResult = await reviewer.ReviewAsync(contexts, ct);
            foreach (var target in targetsNeedingAi)
            {
                var fingerprint = fingerprints[target.EntryId];
                var findings = findingsByTarget[target.EntryId];
                if (batchAiResult.ExecutionStatus == "Succeeded")
                {
                    var questionIds = target.Questions.Select(q => q.Id).ToHashSet();
                    var targetAiFindings = batchAiResult.Findings.Where(f =>
                        f.Field is not null && questionIds.Any(id =>
                            f.Field == $"questions.{id}" || f.Field.StartsWith($"questions.{id}.", StringComparison.Ordinal))).ToArray();
                    findings.AddRange(targetAiFindings);
                }
                pendingReports.Add((target, fingerprint, findings, batchAiResult));
            }
        }

        if (pendingReports.Count > 0)
        {
            var savedReports = new List<(ReviewTarget Target, ContentQualityCheck Report, List<CatalogQualityFinding> Findings)>(pendingReports.Count);
            await db.ExecuteCatalogAuthoringAsync(async token =>
            {
                foreach (var (target, fingerprint, findings, aiResult) in pendingReports)
                {
                    var current = await CatalogReviewReader.LoadAsync(db, bank.BankId, target.EntryId, token);
                    if (current.Fingerprint != fingerprint)
                        throw new ConflictException("The content changed during the check. Run the check again.", "CATALOG_CHECK_STALE");
                    var report = new ContentQualityCheck
                    {
                        QuestionVersionId = target.Standalone?.Id,
                        SetVersionId = target.Standalone is null ? target.Set.Id : null,
                        ContentFingerprint = fingerprint,
                        SourceFingerprint = target.Stimulus?.ContentHash ?? "",
                        Model = aiResult.Model,
                        PromptVersion = aiResult.PromptVersion,
                        ExecutionStatus = aiResult.ExecutionStatus,
                        FindingsJson = JsonSerializer.Serialize(findings),
                        ErrorCode = aiResult.ErrorCode,
                        RequestedBy = actor.Id,
                        FinishedAt = DateTimeOffset.UtcNow
                    };
                    db.ContentQualityChecks.Add(report);
                    savedReports.Add((target, report, findings));
                }
                await db.SaveChangesAsync(token);
            }, ct);

            foreach (var (target, report, findings) in savedReports)
                resultsByEntryId[target.EntryId] = new(report.Id, report.ContentFingerprint, report.ExecutionStatus, findings, report.ErrorCode);
        }

        var response = new Dictionary<string, CatalogCheckDto>(StringComparer.Ordinal);
        foreach (var (requestedId, target) in targetsByRequestedId)
        {
            if (resultsByEntryId.TryGetValue(target.EntryId, out var dto))
                response[requestedId] = dto;
        }
        return response;
    }
}

public sealed class ApproveCatalogEntryHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<ApproveCatalogEntryCommand,CatalogMutationResult>
{
    // Approving one entry is the shared approval core with a group of one, so it behaves exactly as the batch does.
    public async Task<CatalogMutationResult> Handle(ApproveCatalogEntryCommand request,CancellationToken token)
    {
        var actor=await CatalogAuthoringAccess.RequireAsync(db,user,token);
        var bank=await CatalogAuthoringAccess.BankAsync(db,request.BankType,token);
        var item=new CatalogApprovalItem(request.EntryId,request.ExpectedUpdatedAt,request.QualityCheckId,request.ReviewComment,request.SkipAiCheck);
        CatalogMutationResult result=null!;
        await db.ExecuteCatalogAuthoringAsync(async ct=>
        {
            var outcomes=await CatalogApprovalCore.ApproveAsync(db,actor.Id,bank.BankId,[item],failFast:true,ct);
            result=outcomes[0].Result!;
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

public sealed class DeleteCatalogEntriesBatchHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<DeleteCatalogEntriesBatchCommand, CatalogBatchDeleteResult>
{
    public const int MaxItems = 200;

    public async Task<CatalogBatchDeleteResult> Handle(DeleteCatalogEntriesBatchCommand request, CancellationToken token)
    {
        var actor = await CatalogAuthoringAccess.RequireAsync(db, user, token);
        var items = (request.Items ?? [])
            .Where(i => !string.IsNullOrWhiteSpace(i.EntryId))
            .Select(i => i with { EntryId = i.EntryId.Trim() })
            .DistinctBy(i => i.EntryId, StringComparer.Ordinal)
            .ToArray();
        if (items.Length == 0) return new(0);
        if (items.Length > MaxItems)
            throw new ValidationException("Items", $"Delete at most {MaxItems} entries at a time.");

        var deletedCount = 0;
        await db.ExecuteCatalogAuthoringAsync(async ct =>
        {
            var bank = await CatalogAuthoringAccess.BankAsync(db, request.BankType, ct);
            var setIds = new List<long>();
            var standaloneQuestionVersionIds = new List<long>();
            var expectedByEntryId = new Dictionary<string, DateTimeOffset>(StringComparer.Ordinal);
            foreach (var item in items)
            {
                var (kind, id) = CatalogReader.ParseId(item.EntryId);
                if (kind == "questionSet") setIds.Add(id);
                else standaloneQuestionVersionIds.Add(id);
                if (item.ExpectedUpdatedAt is DateTimeOffset expected)
                    expectedByEntryId[item.EntryId] = expected;
            }

            var matchedSets = new List<QuestionSetVersion>();
            if (setIds.Count > 0)
            {
                var found = await db.QuestionSetVersions
                    .Include(s => s.Items).ThenInclude(i => i.QuestionVersion)
                    .Where(s => s.BankId == bank.BankId && s.DeletedAt == null && setIds.Contains(s.Id))
                    .ToArrayAsync(ct);
                foreach (var set in found)
                {
                    var key = $"set-{set.Id}";
                    if (expectedByEntryId.TryGetValue(key, out var expected))
                        CatalogDraftWriter.CheckRevision(set.UpdatedAt, expected);
                    matchedSets.Add(set);
                }
            }

            if (standaloneQuestionVersionIds.Count > 0)
            {
                var found = await db.QuestionSetVersions
                    .Include(s => s.Items).ThenInclude(i => i.QuestionVersion)
                    .Where(s => s.BankId == bank.BankId && s.StimulusVersionId == null && s.DeletedAt == null
                        && s.Items.Any(i => standaloneQuestionVersionIds.Contains(i.QuestionVersionId)))
                    .ToArrayAsync(ct);
                foreach (var set in found)
                {
                    var standalone = set.Items.Select(i => i.QuestionVersion)
                        .FirstOrDefault(q => standaloneQuestionVersionIds.Contains(q.Id));
                    if (standalone is null) continue;
                    var key = $"q-{standalone.Id}";
                    if (expectedByEntryId.TryGetValue(key, out var expected))
                        CatalogDraftWriter.CheckRevision(standalone.UpdatedAt, expected);
                    matchedSets.Add(set);
                }
            }

            var setKeys = matchedSets.Select(s => s.SetKey).Distinct(StringComparer.Ordinal).ToArray();
            if (setKeys.Length == 0) return;

            var now = DateTimeOffset.UtcNow;
            var allSets = await db.QuestionSetVersions
                .Include(s => s.Items).ThenInclude(i => i.QuestionVersion)
                .Where(s => s.BankId == bank.BankId && s.DeletedAt == null && setKeys.Contains(s.SetKey))
                .ToArrayAsync(ct);
            foreach (var set in allSets)
            {
                set.DeletedAt = now;
                set.DeletedBy = actor.Id;
                set.IsCurrentForSelection = false;
            }

            var questionIds = allSets
                .SelectMany(s => s.Items.Select(i => i.QuestionVersion.QuestionId))
                .Distinct()
                .ToArray();
            if (questionIds.Length > 0)
            {
                var sharedQuestionIds = (await db.QuestionSetItems.AsNoTracking()
                    .Where(i => questionIds.Contains(i.QuestionVersion.QuestionId)
                        && !setKeys.Contains(i.SetVersion.SetKey)
                        && i.SetVersion.DeletedAt == null)
                    .Select(i => i.QuestionVersion.QuestionId)
                    .Distinct()
                    .ToArrayAsync(ct)).ToHashSet();

                var unsharedQuestionIds = questionIds.Where(id => !sharedQuestionIds.Contains(id)).ToArray();
                if (unsharedQuestionIds.Length > 0)
                {
                    var versions = await db.QuestionContentVersions
                        .Where(q => unsharedQuestionIds.Contains(q.QuestionId) && q.DeletedAt == null)
                        .ToArrayAsync(ct);
                    foreach (var version in versions)
                    {
                        version.DeletedAt = now;
                        version.DeletedBy = actor.Id;
                        version.IsCurrentForSelection = false;
                    }
                }
            }

            await db.SaveChangesAsync(ct);
            deletedCount = setKeys.Length;
        }, token);

        return new(deletedCount);
    }
}

public sealed class DeleteAllCatalogDraftsHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<DeleteAllCatalogDraftsCommand, CatalogBatchDeleteResult>
{
    public async Task<CatalogBatchDeleteResult> Handle(DeleteAllCatalogDraftsCommand request, CancellationToken token)
    {
        var actor = await CatalogAuthoringAccess.RequireAsync(db, user, token);
        var deletedCount = 0;

        await db.ExecuteCatalogAuthoringAsync(async ct =>
        {
            var bank = await CatalogAuthoringAccess.BankAsync(db, request.BankType, ct);
            int? skillId = null;
            if (!string.IsNullOrWhiteSpace(request.SkillCode))
            {
                var normalized = request.SkillCode.Trim();
                skillId = await db.SkillAreas.AsNoTracking()
                    .Where(x => x.Name == normalized)
                    .Select(x => (int?)x.Id)
                    .SingleOrDefaultAsync(ct);
                if (skillId is null) return;
            }

            IQueryable<QuestionSetVersion> query = db.QuestionSetVersions
                .Include(s => s.Items).ThenInclude(i => i.QuestionVersion)
                .Where(s => s.BankId == bank.BankId && s.DeletedAt == null && s.ReviewStatus != "Approved" && s.ReviewStatus != "Retired");

            if (skillId is int sid)
                query = query.Where(s => s.Items.Any(i => i.QuestionVersion.SkillAreaId == sid));

            var draftSets = await query.ToArrayAsync(ct);
            if (draftSets.Length == 0) return;

            var now = DateTimeOffset.UtcNow;
            var deletedSetIds = draftSets.Select(s => s.Id).ToHashSet();
            foreach (var set in draftSets)
            {
                set.DeletedAt = now;
                set.DeletedBy = actor.Id;
                set.IsCurrentForSelection = false;
            }

            var draftQuestionVersionIds = draftSets
                .SelectMany(s => s.Items.Select(i => i.QuestionVersion))
                .Where(q => q.DeletedAt == null && q.ReviewStatus != "Approved" && q.ReviewStatus != "Retired")
                .Select(q => q.Id)
                .Distinct()
                .ToArray();

            if (draftQuestionVersionIds.Length > 0)
            {
                var sharedVersionIds = (await db.QuestionSetItems.AsNoTracking()
                    .Where(i => draftQuestionVersionIds.Contains(i.QuestionVersionId)
                        && !deletedSetIds.Contains(i.SetVersionId)
                        && i.SetVersion.DeletedAt == null)
                    .Select(i => i.QuestionVersionId)
                    .Distinct()
                    .ToArrayAsync(ct)).ToHashSet();

                var unsharedVersionIds = draftQuestionVersionIds.Where(id => !sharedVersionIds.Contains(id)).ToArray();
                if (unsharedVersionIds.Length > 0)
                {
                    var versions = await db.QuestionContentVersions
                        .Where(q => unsharedVersionIds.Contains(q.Id) && q.DeletedAt == null)
                        .ToArrayAsync(ct);
                    foreach (var version in versions)
                    {
                        version.DeletedAt = now;
                        version.DeletedBy = actor.Id;
                        version.IsCurrentForSelection = false;
                    }
                }
            }

            await db.SaveChangesAsync(ct);
            deletedCount = draftSets.Length;
        }, token);

        return new(deletedCount);
    }
}
