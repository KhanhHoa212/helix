using System.Collections.Concurrent;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.QuestionCatalog;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.SelfStudy.Ai;

/// <summary>What the database says about AI drafts: which may be served, how full a skill and level is, how busy the AI is.</summary>
public static class SelfStudyAiData
{
    /// <summary>
    /// Unreviewed AI drafts of the self-study bank in these skill areas: single Grammar or Vocabulary questions written by a
    /// self-study job. Whether one may be served is decided by <see cref="ServableDraftsAsync"/>.
    /// </summary>
    private static IQueryable<QuestionContentVersion> Drafts(IApplicationDbContext db, IReadOnlyCollection<int> areaIds) =>
        db.QuestionContentVersions.AsNoTracking().Where(q =>
            q.DeletedAt == null && q.ReviewStatus == "Draft" && q.SealedAt == null && q.StimulusVersionId == null &&
            q.Type == "SingleChoice" && areaIds.Contains(q.SkillAreaId) && q.Family.ProtectedPurpose == "None" &&
            db.CatalogBanks.Any(bank => bank.BankId == q.BankId && bank.Status == "Active" && bank.Bank.Type == BankType.Practice) &&
            db.ContentJobs.Any(job => job.Id == q.ContentJobId && job.Kind == SelfStudyAiNames.JobKind));

    /// <summary>
    /// The drafts a student may be given: in a live single-question draft set, with a passed gate record for exactly the content
    /// it has now, and no open report. A coordinator's edit changes the content, so an edited draft stops being served until it is
    /// approved; a report stops it at once.
    /// <para>The list is read fresh each time, in one statement that reads no question text: for each draft its level, knowledge
    /// point, gate records and when it and its options were last saved. A draft's text is read only when it is new to this process or
    /// was saved since (<see cref="SelfStudyDraftContent"/>), so a start no longer carries every draft's text and options (about
    /// 300 kB and half a second on the shared database) to check what has not changed.</para>
    /// </summary>
    public static async Task<List<BankQuestion>> ServableDraftsAsync(IApplicationDbContext db, IReadOnlyCollection<int> areaIds,
        CancellationToken cancellationToken, SelfStudyBankCache? cache = null)
    {
        var content = cache?.DraftContent ?? new SelfStudyDraftContent();
        var rows = await Drafts(db, areaIds)
            .Where(q => db.QuestionSetItems.Count(i => i.QuestionVersionId == q.Id && i.SetVersion.DeletedAt == null &&
                                                       i.SetVersion.ReviewStatus == "Draft" && i.SetVersion.StimulusVersionId == null) == 1)
            .Where(q => !db.SelfStudyQuestionReports.Any(r => r.QuestionVersionId == q.Id && r.Status == SelfStudyReportStatuses.Open))
            .Where(q => db.ContentQualityChecks.Any(c => c.QuestionVersionId == q.Id && c.PolicyVersion == SelfStudyAiNames.GatePolicy &&
                                                         c.ExecutionStatus == "Succeeded"))
            .Select(q => new
            {
                q.Id,
                q.FamilyId,
                q.TargetCefr,
                q.UpdatedAt,
                Options = q.Options.Count(),
                LastOption = q.Options.Max(o => (long?)o.Id),
                LastOptionSavedAt = q.Options.Max(o => (DateTimeOffset?)o.UpdatedAt),
                Passed = db.ContentQualityChecks
                    .Where(c => c.QuestionVersionId == q.Id && c.PolicyVersion == SelfStudyAiNames.GatePolicy &&
                                c.ExecutionStatus == "Succeeded")
                    .Select(c => c.ContentFingerprint).ToList(),
                Label = db.QuestionDetailLabels.Where(l => l.QuestionId == q.QuestionId)
                    .Select(l => new { l.LabelKey, l.Label }).FirstOrDefault(),
            })
            .ToListAsync(cancellationToken);

        var marks = rows.ToDictionary(row => row.Id,
            row => new SelfStudyDraftMark(row.UpdatedAt, row.Options, row.LastOption, row.LastOptionSavedAt));
        var unread = marks.Where(pair => !content.TryGet(pair.Key, pair.Value, out _)).Select(pair => pair.Key).ToList();
        if (unread.Count > 0)
        {
            // The text of the new and the changed drafts only, as the gate fingerprinted it.
            var changed = await db.QuestionContentVersions.AsNoTracking()
                .Where(q => unread.Contains(q.Id))
                .Select(q => new { Version = q, Options = q.Options.ToList() })
                .ToListAsync(cancellationToken);
            foreach (var row in changed)
            {
                var version = row.Version;
                version.Options = row.Options;
                content.Remember(version.Id, SelfStudyDraftMark.Of(version), QuestionContentPolicy.DraftFingerprint(version));
            }
        }

        var servable = new List<BankQuestion>();
        foreach (var row in rows)
        {
            // Saved again between the two reads: left out this time, read again by the next start.
            if (!content.TryGet(row.Id, marks[row.Id], out var fingerprint)) continue;
            if (!row.Passed.Contains(fingerprint, StringComparer.Ordinal)) continue;
            servable.Add(row.Label is { } label
                ? new BankQuestion(row.Id, row.FamilyId, row.TargetCefr, label.LabelKey, label.Label, IsDraft: true)
                : new BankQuestion(row.Id, row.FamilyId, row.TargetCefr, null, null, IsDraft: true));
        }
        return servable;
    }

    /// <summary>
    /// Everything <see cref="SelfStudyAiPlanner"/> needs besides the unseen count, in one statement (one round trip) instead of four:
    /// the four answers are read side by side on the student's own row.
    /// </summary>
    public static async Task<SelfStudyAiCellState> CellStateAsync(IApplicationDbContext db, long studentId, string skill, string level,
        IReadOnlyCollection<int> areaIds, int unseenAtLevel, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var drafts = Drafts(db, areaIds).Where(q => q.TargetCefr == level);
        var dayStart = DayStart(now);
        var cell = CellPrefix(skill, level);
        var jobs = db.ContentJobs.AsNoTracking().Where(j => j.Kind == SelfStudyAiNames.JobKind);
        var state = await db.Users.AsNoTracking().Where(u => u.Id == studentId)
            .Select(u => new
            {
                Drafts = drafts.Count(),
                // Failed jobs never count against the student: either the provider failed or the job died with the API.
                Today = jobs.Count(j => j.RequestedBy == studentId && j.CreatedAt >= dayStart && j.Status != "Failed"),
                Busy = jobs.Any(j => (j.Status == "Queued" || j.Status == "Processing") && j.LeaseUntil > now &&
                                     j.IdempotencyKey != null && j.IdempotencyKey.StartsWith(cell)),
                Failed = jobs.Where(j => j.Status == "Failed" && j.ErrorCode != SelfStudyAiNames.LeaseExpired && j.FinishedAt != null)
                    .Max(j => j.FinishedAt),
            })
            .FirstOrDefaultAsync(cancellationToken) ?? throw new NotFoundException("User", studentId);
        return new SelfStudyAiCellState(unseenAtLevel, state.Drafts, state.Today, state.Busy, state.Failed);
    }

    /// <summary>
    /// A job's skill and level are the start of its idempotency key, so "is this cell busy" is one indexed text comparison. The rest
    /// of the key is unique, so the key never clashes with another job.
    /// </summary>
    public static string CellPrefix(string skill, string level) => $"self-study:{skill}:{level}:";

    public static string NewJobKey(string skill, string level) => CellPrefix(skill, level) + Guid.NewGuid().ToString("N");

    /// <summary>The start of today in Vietnam, where the students are.</summary>
    public static DateTimeOffset DayStart(DateTimeOffset now)
    {
        var today = ActivityDayCalculator.DayOf(now);
        return new DateTimeOffset(today.ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(7)).ToUniversalTime();
    }

    /// <summary>The skill area AI questions of a skill are saved in: the one with exactly that name, as the catalog requires.</summary>
    public static async Task<SkillArea?> SaveAreaAsync(IApplicationDbContext db, string skill, CancellationToken cancellationToken) =>
        await db.SkillAreas.AsNoTracking().FirstOrDefaultAsync(a => a.Name == skill, cancellationToken);

    /// <summary>The skill areas whose questions practise a skill, as self-study reads them.</summary>
    public static async Task<List<int>> AreaIdsAsync(IApplicationDbContext db, string skill, CancellationToken cancellationToken)
    {
        var areas = await db.SkillAreas.AsNoTracking().Select(a => new { a.Id, a.Name }).ToListAsync(cancellationToken);
        return SelfStudyBank.AreaIds(areas.Select(a => (a.Id, a.Name)), skill);
    }
}

/// <summary>
/// How an AI draft looks from outside its text: when it was last saved, and how many options it has, the newest of them and when
/// one was last saved. The catalog's editor saves a new time and new options on every edit of a draft, so any edit changes it.
/// </summary>
public readonly record struct SelfStudyDraftMark(DateTimeOffset SavedAt, int Options, long? LastOption, DateTimeOffset? LastOptionSavedAt)
{
    public static SelfStudyDraftMark Of(QuestionContentVersion version) => new(version.UpdatedAt, version.Options.Count,
        version.Options.Max(o => (long?)o.Id), version.Options.Max(o => (DateTimeOffset?)o.UpdatedAt));
}

/// <summary>
/// The content fingerprint of each AI draft as it was when this API process last read it, with the draft's
/// <see cref="SelfStudyDraftMark"/> then. Kept in <see cref="SelfStudyBankCache"/>: a fingerprint is a hash, never a question's text.
/// A draft whose mark has changed since is read again, so an edit is never missed.
/// </summary>
public sealed class SelfStudyDraftContent
{
    /// <summary>Far more drafts than the bank holds (100 per skill and level); past it everything is read again once.</summary>
    private const int MaxEntries = 20_000;

    private readonly ConcurrentDictionary<long, (SelfStudyDraftMark Mark, string Fingerprint)> _known = new();

    public bool TryGet(long versionId, SelfStudyDraftMark mark, out string fingerprint)
    {
        if (_known.TryGetValue(versionId, out var known) && known.Mark == mark)
        {
            fingerprint = known.Fingerprint;
            return true;
        }
        fingerprint = "";
        return false;
    }

    public void Remember(long versionId, SelfStudyDraftMark mark, string fingerprint)
    {
        if (_known.Count >= MaxEntries) _known.Clear();
        _known[versionId] = (mark, fingerprint);
    }
}
