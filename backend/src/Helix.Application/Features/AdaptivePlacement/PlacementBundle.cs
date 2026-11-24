using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AdaptivePlacement;

internal sealed class BundleOption
{
    public string OptionKey { get; set; } = "";
    public string Content { get; set; } = "";
    public bool IsCorrect { get; set; }
}

/// <summary>
/// One question of a delivered block with everything an answer or the screen needs about it: the block, the allocation, the question and its
/// options, the passage, whether it has been answered or shown, and any saved draft. Read for the whole block in a single round trip, because a
/// student waits for those round trips (each is a trip to the database) every time they press Next.
/// </summary>
internal sealed class BundleItem
{
    public DeliveryBlock Block { get; set; } = null!;
    public DeliveryItem Item { get; set; } = null!;
    public string Type { get; set; } = "";
    public string Prompt { get; set; } = "";
    public long FamilyId { get; set; }
    public string? TargetCefr { get; set; }
    public string GradingPolicyVersion { get; set; } = "";
    public string SkillName { get; set; } = "";
    public List<BundleOption> Options { get; set; } = [];
    public long? StimulusId { get; set; }
    public string? StimulusKind { get; set; }
    public string? StimulusText { get; set; }
    public bool Responded { get; set; }
    /// <summary>The ability snapshot written when the question was shown; null while it has not been shown.</summary>
    public string? Presentation { get; set; }
    public string? Draft { get; set; }
}

internal static class PlacementBundle
{
    /// <summary>The block of an attempt that is open (Delivered), or one block by id, as its questions in order. Tracked, so that the caller can
    /// move the block on; pass <paramref name="track"/> false for a plain read.</summary>
    internal static async Task<List<BundleItem>> LoadAsync(IApplicationDbContext db, long attemptId, long? blockId, bool track, CancellationToken ct)
    {
        // AsNoTracking applies to a whole query, so every source follows the same choice: with tracking, only the block and the item that
        // come back as entities are tracked, which is what the caller needs to move the block on.
        IQueryable<T> Source<T>(IQueryable<T> set) where T : class => track ? set : set.AsNoTracking();
        var items = Source(db.DeliveryItems);
        var blocks = Source(db.DeliveryBlocks);
        var rows = await (
            from i in items
            join b in blocks on i.BlockId equals b.Id
            join q in Source(db.QuestionContentVersions) on i.QuestionVersionId equals q.Id
            join k in Source(db.SkillAreas) on q.SkillAreaId equals k.Id
            join s in Source(db.QuestionSetVersions) on b.QuestionSetVersionId equals s.Id
            join v0 in Source(db.ContentStimulusVersions) on s.StimulusVersionId equals (long?)v0.Id into stimuli
            from v in stimuli.DefaultIfEmpty()
            where b.AssessmentAttemptId == attemptId && (blockId == null ? b.Status == "Delivered" : b.Id == blockId)
            orderby i.SequenceNo
            select new BundleItem
            {
                Block = b, Item = i, Type = q.Type, Prompt = q.Prompt, FamilyId = q.FamilyId, TargetCefr = q.TargetCefr,
                GradingPolicyVersion = q.GradingPolicyVersion, SkillName = k.Name,
                Options = q.Options.OrderBy(o => o.DisplayOrder).Select(o => new BundleOption { OptionKey = o.OptionKey, Content = o.Content, IsCorrect = o.IsCorrect }).ToList(),
                StimulusId = v == null ? null : (long?)v.StimulusId, StimulusKind = v == null ? null : v.Kind, StimulusText = v == null ? null : v.Text,
                Responded = db.DeliveryResponses.Any(r => r.DeliveryItemId == i.Id),
                Presentation = db.PlacementItemPresentations.Where(p => p.DeliveryItemId == i.Id).Select(p => p.AbilitySnapshotJson).FirstOrDefault(),
                Draft = db.DeliveryResponseDrafts.Where(d => d.DeliveryItemId == i.Id).Select(d => d.ResponseJson).FirstOrDefault()
            }).ToListAsync(ct);
        return rows;
    }
}
