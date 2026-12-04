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
    /// </summary>
    public static async Task<List<BankQuestion>> ServableDraftsAsync(IApplicationDbContext db, IReadOnlyCollection<int> areaIds,
        CancellationToken cancellationToken)
    {
        // One statement (one round trip) instead of three: each draft comes with its options, the fingerprints of its passed gate
        // records and its knowledge point. Nothing is cached, so a report or an edit still stops a draft at once.
        var rows = await Drafts(db, areaIds)
            .Where(q => db.QuestionSetItems.Count(i => i.QuestionVersionId == q.Id && i.SetVersion.DeletedAt == null &&
                                                       i.SetVersion.ReviewStatus == "Draft" && i.SetVersion.StimulusVersionId == null) == 1)
            .Where(q => !db.SelfStudyQuestionReports.Any(r => r.QuestionVersionId == q.Id && r.Status == SelfStudyReportStatuses.Open))
            .Where(q => db.ContentQualityChecks.Any(c => c.QuestionVersionId == q.Id && c.PolicyVersion == SelfStudyAiNames.GatePolicy &&
                                                         c.ExecutionStatus == "Succeeded"))
            .Select(q => new
            {
                Version = q,
                Options = q.Options.ToList(),
                Passed = db.ContentQualityChecks
                    .Where(c => c.QuestionVersionId == q.Id && c.PolicyVersion == SelfStudyAiNames.GatePolicy &&
                                c.ExecutionStatus == "Succeeded")
                    .Select(c => c.ContentFingerprint).ToList(),
                Label = db.QuestionDetailLabels.Where(l => l.QuestionId == q.QuestionId)
                    .Select(l => new { l.LabelKey, l.Label }).FirstOrDefault(),
            })
            .ToListAsync(cancellationToken);

        var servable = new List<BankQuestion>();
        foreach (var row in rows)
        {
            var version = row.Version;
            version.Options = row.Options; // the fingerprint reads the options as the draft has them now
            if (!row.Passed.Contains(QuestionContentPolicy.DraftFingerprint(version), StringComparer.Ordinal)) continue;
            servable.Add(row.Label is { } label
                ? new BankQuestion(version.Id, version.FamilyId, version.TargetCefr, label.LabelKey, label.Label, IsDraft: true)
                : new BankQuestion(version.Id, version.FamilyId, version.TargetCefr, null, null, IsDraft: true));
        }
        return servable;
    }

    /// <summary>Everything <see cref="SelfStudyAiPlanner"/> needs besides the unseen count.</summary>
    public static async Task<SelfStudyAiCellState> CellStateAsync(IApplicationDbContext db, long studentId, string skill, string level,
        IReadOnlyCollection<int> areaIds, int unseenAtLevel, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var drafts = await Drafts(db, areaIds).CountAsync(q => q.TargetCefr == level, cancellationToken);
        var dayStart = DayStart(now);
        var cell = CellPrefix(skill, level);
        var jobs = db.ContentJobs.AsNoTracking().Where(j => j.Kind == SelfStudyAiNames.JobKind);
        // Failed jobs never count against the student: either the provider failed or the job died with the API.
        var today = await jobs.CountAsync(j => j.RequestedBy == studentId && j.CreatedAt >= dayStart && j.Status != "Failed",
            cancellationToken);
        var busy = await jobs.AnyAsync(j => (j.Status == "Queued" || j.Status == "Processing") && j.LeaseUntil > now &&
                                            j.IdempotencyKey != null && j.IdempotencyKey.StartsWith(cell), cancellationToken);
        var failed = await jobs.Where(j => j.Status == "Failed" && j.ErrorCode != SelfStudyAiNames.LeaseExpired && j.FinishedAt != null)
            .MaxAsync(j => j.FinishedAt, cancellationToken);
        return new SelfStudyAiCellState(unseenAtLevel, drafts, today, busy, failed);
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
