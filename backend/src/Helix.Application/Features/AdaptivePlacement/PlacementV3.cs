using System.Security.Cryptography;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;

namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>
/// The parts of algorithm v3 that need the database: what the bank offers, serving the chosen group, and turning the answers into a result.
/// What to ask and when to stop is decided by the pure <see cref="PlacementPlanner"/> and <see cref="PlacementEstimator"/>.
/// </summary>
internal static class PlacementV3
{
    /// <summary>An eligible set of the bank, with the level its questions sit at (the rounded average of its questions' levels).</summary>
    private sealed record SetOffer(long Id, int Size, int Level);

    private static int[] SmallestPerLevel(IEnumerable<SetOffer> sets)
    {
        var sizes = new int[Levels.Length];
        foreach (var set in sets)
            if (sizes[set.Level] == 0 || set.Size < sizes[set.Level]) sizes[set.Level] = set.Size;
        return sizes;
    }

    /// <summary>One row of what the bank offers: a set that is eligible for the skill and not yet used in this attempt. <see cref="Fresh"/> says the
    /// student has also never seen any of it. Every skill, fresh and all, comes back in one statement.</summary>
    private sealed class OfferRow
    {
        public string Skill { get; set; } = "";
        public bool Fresh { get; set; }
        public long Id { get; set; }
        public int Size { get; set; }
        public double Average { get; set; }
    }

    private static IQueryable<OfferRow> Project(IQueryable<QuestionSetVersion> pool, string skill, bool fresh) => pool.Select(s => new OfferRow
    {
        Skill = EF.Constant(skill),
        Fresh = EF.Constant(fresh),
        Id = s.Id,
        Size = s.Items.Count,
        Average = s.Items.Average(i =>
            i.QuestionVersion.TargetCefr == "PreA1" ? 0.0 : i.QuestionVersion.TargetCefr == "A1" ? 1.0 : i.QuestionVersion.TargetCefr == "A2" ? 2.0 :
            i.QuestionVersion.TargetCefr == "B1" ? 3.0 : i.QuestionVersion.TargetCefr == "B2" ? 4.0 : i.QuestionVersion.TargetCefr == "C1" ? 5.0 : 6.0)
    });

    private static SetOffer Offer(OfferRow r) =>
        new(r.Id, r.Size, Math.Clamp((int)Math.Round(r.Average, MidpointRounding.AwayFromZero), 0, Levels.Length - 1));

    /// <summary>What the bank offers, for every skill, in one round trip: six selections (all and unseen, per skill) joined into one statement.</summary>
    private static async Task<List<OfferRow>> OffersAsync(IApplicationDbContext db, AdaptivePlacementPool.PoolSetup setup, PlacementPolicyInput policy,
        long student, long attempt, CancellationToken ct)
    {
        IQueryable<OfferRow>? union = null;
        foreach (var skill in Skills)
        {
            var all = Project(AdaptivePlacementPool.ForSkill(db, setup.BankId, policy, skill, setup.Skills[skill], null, attempt), skill, false);
            var fresh = Project(AdaptivePlacementPool.ForSkill(db, setup.BankId, policy, skill, setup.Skills[skill], student, attempt), skill, true);
            union = union is null ? all.Concat(fresh) : union.Concat(all).Concat(fresh);
        }
        return await union!.ToListAsync(ct);
    }

    /// <summary>The group just served: the block, and the first question as the screen shows it.</summary>
    internal sealed record Allocation(DeliveryBlock Block, string Skill, string? Passage, PlacementQuestion First);

    /// <summary>
    /// Serves the next group of questions of an attempt. Returns null when the bank has nothing the test may still serve.
    /// <paramref name="known"/> and <paramref name="lastSequence"/> are for callers that already hold the attempt's answers and its newest block
    /// number, which saves reading them again. A block the caller has just finished and marked Submitted in memory is saved together with the
    /// new one (and only then, so a null result leaves it to the caller).
    /// </summary>
    internal static async Task<Allocation?> AllocateAsync(
        AdaptivePlacementSession engine, IApplicationDbContext db, AdaptivePlacementSession.Context c, CancellationToken ct,
        IReadOnlyList<Observation>? known = null, int? lastSequence = null)
    {
        var policy = c.Policy;
        var settings = c.Estimator;
        // The bank, whether it is open, and the skills' ids: one read.
        var setup = await AdaptivePlacementPool.SetupAsync(db, c.Snapshot.BlueprintVersionId, ct);
        if (!setup.Active) return null;

        var history = known ?? await engine.HistoryAsync(c, ct);
        var remaining = policy.MaximumItems - history.Count;
        if (remaining <= 0) return null;
        var posteriors = PlacementEstimator.Build(history, settings, c.PriorMean);

        // What the bank offers, per skill: every set this attempt has not used, and among them the ones this student has never seen.
        var offers = await OffersAsync(db, setup, policy, c.Attempt.StudentId, c.Attempt.Id, ct);
        var pools = new Dictionary<string, PlannerSkillPool>();
        var loads = new Dictionary<string, int?>();
        var unseen = new Dictionary<string, List<SetOffer>>();
        var seenSets = new Dictionary<string, List<SetOffer>>();
        foreach (var skill in Skills)
        {
            var all = offers.Where(o => o.Skill == skill && !o.Fresh).Select(Offer).ToList();
            var fresh = offers.Where(o => o.Skill == skill && o.Fresh).Select(Offer).ToList();
            var freshIds = fresh.Select(s => s.Id).ToHashSet();
            var seen = all.Where(s => !freshIds.Contains(s.Id)).ToList();
            unseen[skill] = fresh;
            seenSets[skill] = seen;
            pools[skill] = new PlannerSkillPool(SmallestPerLevel(fresh), SmallestPerLevel(seen));

            var required = Math.Max(0, policy.MinimumItemsPerSkill - history.Count(a => a.Skill == skill));
            loads[skill] = required <= 0 ? 0 : MinimumLoad(
                all.GroupBy(s => s.Size).SelectMany(g => Enumerable.Repeat(g.Key, Math.Min(g.Count(), remaining / Math.Max(1, g.Key)))), required, remaining);
        }

        var next = PlacementPlanner.ChooseNext(policy, settings, history, posteriors, pools, loads);
        if (next is null) return null;

        var candidates = (next.Seen ? seenSets[next.Skill] : unseen[next.Skill]).Where(s => s.Level == next.Level && s.Size == next.SetSize);
        var chosen = candidates.OrderBy(s => s.Id).First();
        var set = await db.QuestionSetVersions.AsNoTracking().Include(s => s.Items).ThenInclude(i => i.QuestionVersion).ThenInclude(q => q.Options)
            .SingleAsync(s => s.Id == chosen.Id, ct);
        var stimulus = set.StimulusVersionId is long stimulusId
            ? await db.ContentStimulusVersions.AsNoTracking().Where(v => v.Id == stimulusId).Select(v => new { v.Kind, v.Text }).SingleAsync(ct)
            : null;

        var sequence = (lastSequence ?? await db.DeliveryBlocks.Where(b => b.AssessmentAttemptId == c.Attempt.Id).MaxAsync(b => (int?)b.SequenceNo, ct) ?? 0) + 1;
        var block = new DeliveryBlock
        {
            AssessmentAttemptId = c.Attempt.Id, QuestionSetVersionId = set.Id, SequenceNo = sequence,
            IdempotencyKey = $"allocation-{sequence}", PolicySnapshotJson = c.Snapshot.PolicySnapshotJson
        };
        var posterior = posteriors[next.Skill];
        var items = new List<DeliveryItem>();
        foreach (var member in set.Items.OrderBy(i => i.DisplayOrder))
        {
            var keys = member.QuestionVersion.Options.OrderBy(o => o.DisplayOrder).Select(o => o.OptionKey).ToArray();
            for (var i = keys.Length - 1; i > 0; i--)
            {
                var j = RandomNumberGenerator.GetInt32(i + 1);
                (keys[i], keys[j]) = (keys[j], keys[i]);
            }
            items.Add(new()
            {
                Block = block, QuestionVersionId = member.QuestionVersionId, SequenceNo = member.DisplayOrder + 1,
                MaxPointsSnapshot = member.QuestionVersion.MaxPoints, OptionOrderJson = Write(keys),
                SelectionReasonJson = Write(new
                {
                    method = c.Snapshot.AlgorithmVersion, skill = next.Skill, requestedLevel = Levels[next.Level],
                    actualLevel = member.QuestionVersion.TargetCefr, estimateMean = Math.Round(posterior.Mean, 3),
                    estimateSd = Math.Round(posterior.Sd, 3), seenBefore = next.Seen, priorItems = history.Count(a => a.Skill == next.Skill), wholeGroup = true
                })
            });
        }
        // The block and its items go in together (the items point at the block), and the block is opened afterwards: the database refuses a
        // block that is opened before its items exist.
        db.DeliveryBlocks.Add(block);
        db.DeliveryItems.AddRange(items);
        await db.SaveChangesAsync(ct);
        block.Status = "Delivered";
        await db.SaveChangesAsync(ct);

        // The first question is shown at once. A group nobody has seen has no repeated question, which saves asking.
        var firstItem = items.OrderBy(i => i.SequenceNo).First();
        var firstQuestion = set.Items.Single(m => m.QuestionVersionId == firstItem.QuestionVersionId).QuestionVersion;
        var repeated = next.Seen && await db.StudentContentExposures.AnyAsync(e => e.StudentId == c.Attempt.StudentId &&
            e.QuestionFamilyId == firstQuestion.FamilyId && e.BlockId != block.Id, ct);
        db.PlacementItemPresentations.Add(new()
        {
            DeliveryItemId = firstItem.Id,
            AbilitySnapshotJson = Write(new { method = c.Snapshot.AlgorithmVersion, submittedItems = history.Count, repeated,
                skills = PlacementEstimator.Summarize(posteriors).ToDictionary(s => s.Skill, s => new { mean = Math.Round(s.Mean, 3), sd = Math.Round(s.Sd, 3) }) })
        });
        c.Snapshot.ProgressRevision++;
        await db.SaveChangesAsync(ct);

        var order = Read<string[]>(firstItem.OptionOrderJson);
        var question = new PlacementQuestion(firstItem.Id, firstQuestion.Type, firstQuestion.Prompt,
            order.Select(k => new PlacementOption(k, firstQuestion.Options.Single(o => o.OptionKey == k).Content)).ToArray(), []);
        return new Allocation(block, next.Skill, stimulus?.Kind == "Reading" ? stimulus.Text : null, question);
    }

    /// <summary>What a finished v3 attempt says: the evidence per skill, the overall level, and how far apart the skills are.</summary>
    internal static (List<PlacementSkillEvidence> Evidence, Outcome Outcome, int? Spread) Evaluate(
        AdaptivePlacementSession.Context c, IReadOnlyList<Observation> history, IReadOnlyDictionary<string, int> skillIds)
    {
        var posteriors = PlacementEstimator.Build(history, c.Estimator, c.PriorMean);
        var evidence = new List<PlacementSkillEvidence>();
        var levels = new List<int>();
        foreach (var skill in Skills)
        {
            var rows = history.Where(x => x.Skill == skill).ToArray();
            var bands = rows.GroupBy(x => x.Level).OrderBy(g => Rank(g.Key))
                .Select(g => new PlacementBandEvidence(g.Key, g.Count(), g.Sum(x => x.Earned), g.Sum(x => x.Maximum))).ToArray();
            var posterior = posteriors[skill];
            // A skill only has a level once it has the minimum number of questions: before that the estimate is mostly the starting guess.
            var measured = rows.Length >= c.Policy.MinimumItemsPerSkill;
            if (measured) levels.Add(posterior.Level);
            evidence.Add(new(skillIds[skill], skill, rows.Length, rows.Sum(x => x.Earned), rows.Sum(x => x.Maximum),
                measured ? Levels[posterior.Level] : null, bands, Math.Round(posterior.Mean, 3), Math.Round(posterior.Sd, 3)));
        }

        var enough = history.Count >= c.Policy.MinimumItems && levels.Count == Skills.Length;
        var overall = enough ? Levels[PlacementEstimator.OverallLevel(levels)] : null;
        return (evidence, new Outcome(enough, overall, null), enough ? PlacementEstimator.Spread(levels) : null);
    }
}
