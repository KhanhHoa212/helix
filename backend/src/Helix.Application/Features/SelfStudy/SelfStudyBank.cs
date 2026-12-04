using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.SelfStudy;

/// <summary>Reads the approved bank for self-study. Choosing from what it returns is <see cref="SelfStudySelector"/>'s job.</summary>
public static class SelfStudyBank
{
    /// <summary>The skill areas whose questions practise a skill. A combined area ("Grammar &amp; Vocabulary") counts for both.</summary>
    public static List<int> AreaIds(IEnumerable<(int Id, string Name)> areas, string skill) =>
        areas.Where(area => CompanionSkills.FromSkillArea(area.Name).Any(share => share.Skill == skill)).Select(area => area.Id).ToList();

    /// <summary>
    /// The single questions of those areas, without their text: only what choosing needs. Questions that belong to a passage or a
    /// recording are left out, because they cannot be understood without it.
    /// </summary>
    public static async Task<List<BankQuestion>> QuestionsAsync(IApplicationDbContext db, List<int> areaIds,
        CancellationToken cancellationToken)
    {
        var rows = await (
                from set in SelfStudyCatalog.UsableSets(db)
                where set.StimulusVersionId == null
                from item in set.Items
                where item.QuestionVersion.StimulusVersionId == null && areaIds.Contains(item.QuestionVersion.SkillAreaId)
                from label in db.QuestionDetailLabels.AsNoTracking()
                    .Where(l => l.QuestionId == item.QuestionVersion.QuestionId).DefaultIfEmpty()
                select new
                {
                    item.QuestionVersionId, item.QuestionVersion.FamilyId, item.QuestionVersion.TargetCefr,
                    LabelKey = label == null ? null : label.LabelKey, Label = label == null ? null : label.Label,
                })
            .ToListAsync(cancellationToken);

        return rows.Select(r => new BankQuestion(r.QuestionVersionId, r.FamilyId, r.TargetCefr, r.LabelKey, r.Label)).ToList();
    }

    /// <summary>
    /// Which of these approved questions are still in a usable set right now. A small read by id, for the questions a new session
    /// picked from a cached bank: a question retired or replaced since the bank was read must not be served.
    /// </summary>
    public static async Task<HashSet<long>> StillUsableAsync(IApplicationDbContext db, IReadOnlyCollection<long> versionIds,
        CancellationToken cancellationToken)
    {
        var ids = versionIds.Distinct().ToList();
        if (ids.Count == 0) return [];
        return (await (
                from item in db.QuestionSetItems.AsNoTracking()
                where ids.Contains(item.QuestionVersionId)
                let set = item.SetVersion
                let version = item.QuestionVersion
                where set.DeletedAt == null && set.ReviewStatus == "Approved" && set.EligibilityStatus == "Eligible" &&
                      set.IsCurrentForSelection && set.SealedAt != null &&
                      version.DeletedAt == null && version.ReviewStatus == "Approved" && version.EligibilityStatus == "Eligible" &&
                      version.SealedAt != null
                select item.QuestionVersionId)
            .Distinct().ToListAsync(cancellationToken)).ToHashSet();
    }

    /// <summary>The reading passages with text, each with all its questions in the order the set shows them.</summary>
    public static async Task<List<BankPassage>> PassagesAsync(IApplicationDbContext db, List<int> areaIds,
        CancellationToken cancellationToken)
    {
        var rows = await (
                from set in SelfStudyCatalog.UsableSets(db)
                where set.StimulusVersionId != null && db.ContentStimulusVersions.Any(s =>
                    s.Id == set.StimulusVersionId && s.Kind == "Reading" && s.Text != null && s.Text != "")
                from item in set.Items
                where areaIds.Contains(item.QuestionVersion.SkillAreaId)
                from label in db.QuestionDetailLabels.AsNoTracking()
                    .Where(l => l.QuestionId == item.QuestionVersion.QuestionId).DefaultIfEmpty()
                select new
                {
                    SetId = set.Id, StimulusVersionId = set.StimulusVersionId!.Value, item.DisplayOrder,
                    item.QuestionVersionId, item.QuestionVersion.FamilyId, item.QuestionVersion.TargetCefr,
                    LabelKey = label == null ? null : label.LabelKey, Label = label == null ? null : label.Label,
                })
            .ToListAsync(cancellationToken);

        return rows.GroupBy(r => r.SetId)
            .Select(group => new BankPassage(group.Key, group.First().StimulusVersionId, group
                .OrderBy(r => r.DisplayOrder).ThenBy(r => r.QuestionVersionId)
                .Select(r => new BankQuestion(r.QuestionVersionId, r.FamilyId, r.TargetCefr, r.LabelKey, r.Label))
                .ToList()))
            .ToList();
    }

    /// <summary>The chosen questions as the session will keep them.</summary>
    public static async Task<Dictionary<long, QuestionSnapshot>> SnapshotsAsync(IApplicationDbContext db,
        IReadOnlyCollection<long> versionIds, CancellationToken cancellationToken)
    {
        var ids = versionIds.ToList();
        var rows = await db.QuestionContentVersions.AsNoTracking()
            .Where(question => ids.Contains(question.Id))
            .Select(question => new
            {
                question.Id, question.Prompt, question.Instructions, question.Type, question.TargetCefr, question.ExplanationJson,
                Options = question.Options.OrderBy(o => o.DisplayOrder)
                    .Select(o => new { o.OptionKey, o.Content, o.IsCorrect }).ToList(),
            })
            .ToListAsync(cancellationToken);

        return rows.ToDictionary(r => r.Id, r => new QuestionSnapshot(
            r.Prompt, r.Instructions, r.Type, r.TargetCefr,
            r.Options.Select(o => new SnapshotOption(o.OptionKey, o.Content)).ToList(),
            r.Options.Where(o => o.IsCorrect).Select(o => o.OptionKey).ToList(),
            SelfStudySnapshots.Explanation(r.ExplanationJson)));
    }

    /// <summary>
    /// <see cref="SnapshotsAsync"/> and, in the same read, which of those questions are still usable
    /// (<see cref="StillUsableAsync"/> asks the same of the database, with the same conditions, one round trip later). A
    /// question that is not in the usable set has been retired, edited or unsealed since the cached bank was read.
    /// </summary>
    public static async Task<(Dictionary<long, QuestionSnapshot> Snapshots, HashSet<long> Usable)> SnapshotsWithUsabilityAsync(
        IApplicationDbContext db, IReadOnlyCollection<long> versionIds, CancellationToken cancellationToken)
    {
        var ids = versionIds.ToList();
        var rows = await db.QuestionContentVersions.AsNoTracking()
            .Where(question => ids.Contains(question.Id))
            .Select(question => new
            {
                question.Id, question.Prompt, question.Instructions, question.Type, question.TargetCefr, question.ExplanationJson,
                Options = question.Options.OrderBy(o => o.DisplayOrder)
                    .Select(o => new { o.OptionKey, o.Content, o.IsCorrect }).ToList(),
                Usable = db.QuestionSetItems.Any(item => item.QuestionVersionId == question.Id &&
                    item.SetVersion.DeletedAt == null && item.SetVersion.ReviewStatus == "Approved" &&
                    item.SetVersion.EligibilityStatus == "Eligible" && item.SetVersion.IsCurrentForSelection &&
                    item.SetVersion.SealedAt != null &&
                    question.DeletedAt == null && question.ReviewStatus == "Approved" && question.EligibilityStatus == "Eligible" &&
                    question.SealedAt != null),
            })
            .ToListAsync(cancellationToken);

        var snapshots = rows.ToDictionary(r => r.Id, r => new QuestionSnapshot(
            r.Prompt, r.Instructions, r.Type, r.TargetCefr,
            r.Options.Select(o => new SnapshotOption(o.OptionKey, o.Content)).ToList(),
            r.Options.Where(o => o.IsCorrect).Select(o => o.OptionKey).ToList(),
            SelfStudySnapshots.Explanation(r.ExplanationJson)));
        return (snapshots, rows.Where(r => r.Usable).Select(r => r.Id).ToHashSet());
    }

    public static async Task<PassageSnapshot> PassageAsync(IApplicationDbContext db, long stimulusVersionId,
        CancellationToken cancellationToken)
    {
        var passage = await db.ContentStimulusVersions.AsNoTracking()
            .Where(s => s.Id == stimulusVersionId).Select(s => new { s.Title, s.Text })
            .FirstAsync(cancellationToken);
        return new PassageSnapshot(passage.Title, passage.Text ?? "");
    }
}
