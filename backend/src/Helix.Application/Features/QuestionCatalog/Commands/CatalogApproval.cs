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

public sealed record CatalogApprovalItem(string EntryId, DateTimeOffset ExpectedUpdatedAt, long QualityCheckId, string? ReviewComment, bool SkipAiCheck = false);
public sealed record ApproveCatalogEntriesBatchCommand(BankType BankType, IReadOnlyList<CatalogApprovalItem> Items)
    : IRequest<IReadOnlyList<CatalogApprovalOutcome>>;
/// <summary>The result for one requested entry: the approved entry as stored, or why it was left as it was.</summary>
/// <param name="Blockers">For <c>CATALOG_REVIEW_BLOCKED</c>: the findings that block it, so the coordinator sees what to fix.</param>
public sealed record CatalogApprovalOutcome(string EntryId, CatalogEntryDto? Entry, string? ErrorCode, string? Message,
    IReadOnlyList<CatalogApprovalBlocker>? Blockers = null);

/// <summary>One finding that blocks an approval: its code (the screen translates it) and its evidence, such as the copy it duplicates.</summary>
public sealed record CatalogApprovalBlocker(string Code, string? Evidence)
{
    /// <summary>Evidence can be a quoted passage; the screen needs a short pointer.</summary>
    public static CatalogApprovalBlocker Of(string code, string? evidence) =>
        new(code, string.IsNullOrWhiteSpace(evidence) ? null : evidence.Length <= 80 ? evidence : evidence[..77] + "...");
}

/// <summary>An approval refused because of blocking findings, carrying them.</summary>
public sealed class CatalogReviewBlockedException(IReadOnlyList<CatalogApprovalBlocker> blockers)
    : ConflictException("Resolve the blocking issues before approving this content.", "CATALOG_REVIEW_BLOCKED")
{
    public IReadOnlyList<CatalogApprovalBlocker> Blockers { get; } = blockers;
}

/// <summary>
/// Approves any number of drafts in one pass. The work that used to be repeated for every question (actor and bank lookups,
/// the authoring lock, the transaction, and a dozen statements) is done once for the whole group, so approving six
/// questions costs little more than approving one. Approving a single entry is the same code with a group of one, so the
/// two cannot drift apart.
/// </summary>
internal static class CatalogApprovalCore
{
    private sealed class Slot(CatalogApprovalItem item)
    {
        public CatalogApprovalItem Item { get; } = item;
        public ReviewTarget? Target { get; set; }
        public ContentQualityCheck? Report { get; set; }
        public Exception? Failure { get; set; }
        public CatalogMutationResult? Result { get; set; }
        public bool Ready => Failure is null && Target is not null;
    }

    internal sealed record Outcome(CatalogApprovalItem Item, CatalogMutationResult? Result, Exception? Failure);

    /// <summary>
    /// Must run inside <c>ExecuteCatalogAuthoringAsync</c>. With <paramref name="failFast"/> the first problem is thrown, which
    /// is how a single approval reports it; otherwise a problem with one entry is recorded for that entry and the others
    /// continue. A database error always aborts the whole group, because nothing has been committed yet.
    /// </summary>
    internal static async Task<IReadOnlyList<Outcome>> ApproveAsync(IApplicationDbContext db, long actorId, long bankId,
        IReadOnlyList<CatalogApprovalItem> items, bool failFast, CancellationToken ct)
    {
        var slots = items.Select(i => new Slot(i)).ToArray();

        async Task Guard(Slot slot, Func<Task> step)
        {
            try { await step(); }
            catch (Exception e) when (!failFast && e is NotFoundException or ConflictException or ValidationException) { slot.Failure = e; }
        }

        // Which entries and which questions are already claimed by an earlier entry of this group.
        var claimedSets = new HashSet<long>();
        var claimedSetKeys = new HashSet<string>(StringComparer.Ordinal);
        var claimedQuestions = new HashSet<long>();
        foreach (var slot in slots)
            await Guard(slot, async () =>
            {
                var target = await CatalogReviewReader.LoadAsync(db, bankId, slot.Item.EntryId, ct);
                CatalogDraftWriter.CheckRevision(target.UpdatedAt, slot.Item.ExpectedUpdatedAt);
                if (target.Set.ReviewStatus != "Draft" || target.Set.SealedAt is not null
                    || !claimedSets.Add(target.Set.Id) || !claimedSetKeys.Add(target.Set.SetKey)
                    || target.Questions.Any(q => !claimedQuestions.Add(q.QuestionId)))
                    throw new ConflictException("This content is already reviewed. Reload it before continuing.", "CATALOG_VERSION_SEALED");
                slot.Target = target;
            });

        // One read for every check, matched to its entry exactly as the single query used to.
        var checkedCandidates = slots.Where(s => s.Ready && !s.Item.SkipAiCheck).ToArray();
        if (checkedCandidates.Length > 0)
        {
            var reportIds = checkedCandidates.Select(s => s.Item.QualityCheckId).Distinct().ToArray();
            var reports = await db.ContentQualityChecks.AsNoTracking().Where(r => reportIds.Contains(r.Id)).ToArrayAsync(ct);
            foreach (var slot in checkedCandidates)
                await Guard(slot, () =>
                {
                    var target = slot.Target!;
                    var report = reports.SingleOrDefault(r => r.Id == slot.Item.QualityCheckId &&
                        (target.Standalone == null ? r.SetVersionId == target.Set.Id : r.QuestionVersionId == target.Standalone.Id));
                    if (report is null || report.ContentFingerprint != target.Fingerprint || report.PolicyVersion != "catalog-quality-v1")
                        throw new ConflictException("Run a check against the current content before approval.", "CATALOG_CHECK_STALE");
                    if (report.ExecutionStatus != "Succeeded")
                        throw new ConflictException("The AI check did not complete. The content remains a draft.", report.ErrorCode ?? "CATALOG_CHECK_FAILED");
                    slot.Report = report;
                    return Task.CompletedTask;
                });
        }

        var candidates = slots.Where(s => s.Ready).ToArray();
        if (candidates.Length > 0)
        {
            var current = await CatalogReviewReader.FindingsForTargetsAsync(db, candidates.Select(s => s.Target!).ToArray(), bankId, ct,
                includeCrossBankSimilarity: false);
            // Approving one question makes it an approved copy for the next, exactly as approving them one after another did.
            var approvedInGroup = new Dictionary<string, long>(StringComparer.Ordinal);
            foreach (var slot in candidates)
                await Guard(slot, () =>
                {
                    var target = slot.Target!;
                    var findings = slot.Report is null
                        ? []
                        : JsonSerializer.Deserialize<CatalogQualityFinding[]>(slot.Report.FindingsJson) ?? [];
                    var issues = findings.Concat(current[target.EntryId]).ToArray();
                    var duplicatesAGroupMember = target.Questions.Any(q => !string.IsNullOrEmpty(q.DuplicateFingerprint)
                        && approvedInGroup.TryGetValue(q.DuplicateFingerprint, out var otherQuestion) && otherQuestion != q.QuestionId);
                    if (duplicatesAGroupMember || issues.Any(f => f.Severity == "blocker"))
                    {
                        var blockers = issues.Where(f => f.Severity == "blocker")
                            .Select(f => CatalogApprovalBlocker.Of(f.Code, f.Evidence))
                            .Concat(duplicatesAGroupMember
                                ? new[] { CatalogApprovalBlocker.Of("CATALOG_DUPLICATE_IN_BANK", null) }
                                : Array.Empty<CatalogApprovalBlocker>())
                            .DistinctBy(b => (b.Code, b.Evidence)).ToList();
                        throw new CatalogReviewBlockedException(blockers);
                    }
                    if (!slot.Item.SkipAiCheck && issues.Any(f => f.Severity == "warning") && string.IsNullOrWhiteSpace(slot.Item.ReviewComment))
                        throw new ConflictException("Review the warnings and record the reason for your decision.", "CATALOG_REVIEW_NOTE_REQUIRED");
                    foreach (var q in target.Questions)
                        if (!string.IsNullOrEmpty(q.DuplicateFingerprint)) approvedInGroup.TryAdd(q.DuplicateFingerprint, q.QuestionId);
                    return Task.CompletedTask;
                });
        }

        var ready = slots.Where(s => s.Ready).ToArray();
        if (ready.Length > 0) await WriteAsync(db, actorId, bankId, ready, ct);
        return slots.Select(s => new Outcome(s.Item, s.Result, s.Failure)).ToArray();
    }

    private static async Task WriteAsync(IApplicationDbContext db, long actorId, long bankId, Slot[] ready, CancellationToken ct)
    {
        var sets = ready.Select(s => s.Target!.Set).ToArray();
        var setIds = sets.Select(s => s.Id).ToArray();
        foreach (var set in sets) set.ReviewStatus = "InReview";
        await db.SaveChangesAsync(ct);
        // Sealing a set also seals its members; reload the database hashes, never use client fingerprints as review hashes.
        await db.ReloadCatalogSealedContentAsync(setIds, ct);

        foreach (var slot in ready)
            foreach (var q in slot.Target!.Questions)
                db.QuestionReviewDecisions.Add(new QuestionReviewDecision { QuestionVersionId = q.Id, Decision = "Approved",
                    ReviewerId = actorId, Comment = slot.Item.ReviewComment ?? "", ContentHash = q.ContentHash });
        await db.SaveChangesAsync(ct);

        // Retire the earlier current versions of everything approved here with one query each, not one per question.
        var questions = ready.SelectMany(s => s.Target!.Questions).ToArray();
        var approvedVersionIds = questions.Select(q => q.Id).ToArray();
        var approvedBaseIds = questions.Select(q => q.QuestionId).Distinct().ToArray();
        var older = await db.QuestionContentVersions
            .Where(v => approvedBaseIds.Contains(v.QuestionId) && !approvedVersionIds.Contains(v.Id) && v.IsCurrentForSelection).ToArrayAsync(ct);
        foreach (var version in older) version.IsCurrentForSelection = false;
        var setKeys = sets.Select(s => s.SetKey).Distinct().ToArray();
        var previousSets = await db.QuestionSetVersions
            .Where(s => setKeys.Contains(s.SetKey) && !setIds.Contains(s.Id) && s.IsCurrentForSelection).ToArrayAsync(ct);
        foreach (var set in previousSets) set.IsCurrentForSelection = false;
        await db.SaveChangesAsync(ct);

        foreach (var q in questions) { q.ReviewStatus = "Approved"; q.EligibilityStatus = "Eligible"; q.IsCurrentForSelection = true; }
        await db.SaveChangesAsync(ct);

        var approvedLabels = await db.QuestionDetailLabels.Where(l => approvedBaseIds.Contains(l.QuestionId)).ToDictionaryAsync(l => l.QuestionId, ct);
        var labelSyncNow = DateTimeOffset.UtcNow;
        foreach (var q in questions)
        {
            if (!approvedLabels.TryGetValue(q.QuestionId, out var detailLabel) || detailLabel.SkillAreaId == q.SkillAreaId)
                continue;
            var matchingInSkill = await db.QuestionDetailLabels.AsNoTracking()
                .Where(x => x.BankId == bankId && x.SkillAreaId == q.SkillAreaId && x.LabelKey == detailLabel.LabelKey && x.QuestionId != q.QuestionId)
                .ToArrayAsync(ct);
            detailLabel.SkillAreaId = q.SkillAreaId;
            detailLabel.Label = CatalogDetailLabel.ResolveCanonicalSpelling(matchingInSkill, detailLabel.Label, detailLabel.LabelKey);
            detailLabel.UpdatedAt = labelSyncNow;
            detailLabel.UpdatedBy = actorId;
        }

        foreach (var slot in ready)
            db.QuestionSetReviewDecisions.Add(new QuestionSetReviewDecision { SetVersionId = slot.Target!.Set.Id, Decision = "Approved",
                ReviewerId = actorId, Comment = slot.Item.ReviewComment ?? "", ContentHash = slot.Target.Set.ContentHash });
        await db.SaveChangesAsync(ct);
        foreach (var set in sets) { set.ReviewStatus = "Approved"; set.EligibilityStatus = "Eligible"; set.IsCurrentForSelection = true; }
        await db.SaveChangesAsync(ct);

        // The stored revisions, which the database sets, so a caller can keep editing without another read.
        var standaloneIds = ready.Where(s => s.Target!.Standalone is not null).Select(s => s.Target!.Id).ToArray();
        var revisions = standaloneIds.Length == 0
            ? []
            : await db.QuestionContentVersions.AsNoTracking().Where(q => standaloneIds.Contains(q.Id)).ToDictionaryAsync(q => q.Id, q => q.UpdatedAt, ct);
        var groupIds = ready.Where(s => s.Target!.Standalone is null).Select(s => s.Target!.Id).ToArray();
        var groupRevisions = groupIds.Length == 0
            ? []
            : await db.QuestionSetVersions.AsNoTracking().Where(q => groupIds.Contains(q.Id)).ToDictionaryAsync(q => q.Id, q => q.UpdatedAt, ct);
        foreach (var slot in ready)
        {
            var target = slot.Target!;
            slot.Result = new(target.EntryId, target.Id, target.Standalone is not null ? revisions[target.Id] : groupRevisions[target.Id]);
        }
    }
}

public sealed class ApproveCatalogEntriesBatchHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<ApproveCatalogEntriesBatchCommand, IReadOnlyList<CatalogApprovalOutcome>>
{
    public const int MaxItems = 20;

    public async Task<IReadOnlyList<CatalogApprovalOutcome>> Handle(ApproveCatalogEntriesBatchCommand request, CancellationToken ct)
    {
        var actor = await CatalogAuthoringAccess.RequireAsync(db, user, ct);
        var bank = await CatalogAuthoringAccess.BankAsync(db, request.BankType, ct);
        var items = (request.Items ?? []).Where(i => !string.IsNullOrWhiteSpace(i.EntryId))
            .Select(i => i with { EntryId = i.EntryId.Trim() }).DistinctBy(i => i.EntryId, StringComparer.Ordinal).ToArray();
        if (items.Length == 0) return [];
        if (items.Length > MaxItems)
            throw new ValidationException("Items", $"Approve at most {MaxItems} entries at a time.");

        IReadOnlyList<CatalogApprovalCore.Outcome> outcomes = [];
        await db.ExecuteCatalogAuthoringAsync(async token =>
            outcomes = await CatalogApprovalCore.ApproveAsync(db, actor.Id, bank.BankId, items, failFast: false, token), ct);

        // Read the approved entries back in one query set, outside the lock, so the caller needs no request per entry.
        var now = DateTimeOffset.UtcNow;
        var rows = outcomes.Where(o => o.Result is not null).Select(o =>
        {
            var (kind, versionId) = CatalogReader.ParseId(o.Result!.EntryId);
            return new DirectoryRow(kind, versionId, versionId, now);
        }).ToArray();
        var entries = (await CatalogReader.EntriesAsync(db, bank.Bank, rows, ct)).ToDictionary(e => e.Id, StringComparer.Ordinal);

        return outcomes.Select(o => o.Failure switch
        {
            null => entries.TryGetValue(o.Result!.EntryId, out var entry)
                ? new CatalogApprovalOutcome(o.Item.EntryId, entry, null, null)
                : new CatalogApprovalOutcome(o.Item.EntryId, null, "CATALOG_ENTRY_UNAVAILABLE", "The approved content could not be read back. Reload it."),
            CatalogReviewBlockedException b => new CatalogApprovalOutcome(o.Item.EntryId, null, b.Code, b.Message, b.Blockers),
            ConflictException c => new CatalogApprovalOutcome(o.Item.EntryId, null, c.Code ?? "CATALOG_CONFLICT", c.Message),
            NotFoundException n => new CatalogApprovalOutcome(o.Item.EntryId, null, "CATALOG_ENTRY_NOT_FOUND", n.Message),
            var other => new CatalogApprovalOutcome(o.Item.EntryId, null, "CATALOG_REQUEST_INVALID", other.Message)
        }).ToArray();
    }
}
