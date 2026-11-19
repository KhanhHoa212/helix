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

    private static async Task<List<SetOffer>> OffersAsync(IQueryable<QuestionSetVersion> pool, CancellationToken ct)
    {
        var rows = await pool.Select(s => new
        {
            s.Id,
            Size = s.Items.Count,
            Average = s.Items.Average(i =>
                i.QuestionVersion.TargetCefr == "PreA1" ? 0.0 : i.QuestionVersion.TargetCefr == "A1" ? 1.0 : i.QuestionVersion.TargetCefr == "A2" ? 2.0 :
                i.QuestionVersion.TargetCefr == "B1" ? 3.0 : i.QuestionVersion.TargetCefr == "B2" ? 4.0 : i.QuestionVersion.TargetCefr == "C1" ? 5.0 : 6.0)
        }).ToListAsync(ct);
        return rows.Select(r => new SetOffer(r.Id, r.Size, Math.Clamp((int)Math.Round(r.Average, MidpointRounding.AwayFromZero), 0, Levels.Length - 1))).ToList();
    }

    /// <summary>Serves the next group of questions of an attempt. Returns false when the bank has nothing the test may still serve.</summary>
    internal static async Task<bool> AllocateAsync(
        AdaptivePlacementSession engine, IApplicationDbContext db, AdaptivePlacementSession.Context c, CancellationToken ct)
    {
        var policy = c.Policy;
        var settings = c.Estimator;
        var skillIds = await AdaptivePlacementPool.SkillsAsync(db, ct);
        var bank = await engine.BankAsync(c, ct);
        if (!await db.CatalogBanks.AsNoTracking().AnyAsync(b => b.BankId == bank && b.Status == "Active", ct)) return false;

        var history = await engine.HistoryAsync(c, ct);
        var remaining = policy.MaximumItems - history.Count;
        if (remaining <= 0) return false;
        var posteriors = PlacementEstimator.Build(history, settings, c.PriorMean);

        // What the bank offers, per skill: every set this attempt has not used, and among them the ones this student has never seen.
        var pools = new Dictionary<string, PlannerSkillPool>();
        var loads = new Dictionary<string, int?>();
        var unseen = new Dictionary<string, List<SetOffer>>();
        var seenSets = new Dictionary<string, List<SetOffer>>();
        foreach (var skill in Skills)
        {
            var all = await OffersAsync(AdaptivePlacementPool.ForSkill(db, bank, policy, skill, skillIds[skill], null, c.Attempt.Id), ct);
            var fresh = await OffersAsync(AdaptivePlacementPool.ForSkill(db, bank, policy, skill, skillIds[skill], c.Attempt.StudentId, c.Attempt.Id), ct);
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
        if (next is null) return false;

        var candidates = (next.Seen ? seenSets[next.Skill] : unseen[next.Skill]).Where(s => s.Level == next.Level && s.Size == next.SetSize);
        var chosen = candidates.OrderBy(s => s.Id).First();
        var set = await db.QuestionSetVersions.AsNoTracking().Include(s => s.Items).ThenInclude(i => i.QuestionVersion).ThenInclude(q => q.Options)
            .SingleAsync(s => s.Id == chosen.Id, ct);

        var sequence = (await db.DeliveryBlocks.Where(b => b.AssessmentAttemptId == c.Attempt.Id).MaxAsync(b => (int?)b.SequenceNo, ct) ?? 0) + 1;
        var block = new DeliveryBlock
        {
            AssessmentAttemptId = c.Attempt.Id, QuestionSetVersionId = set.Id, SequenceNo = sequence,
            IdempotencyKey = $"allocation-{sequence}", PolicySnapshotJson = c.Snapshot.PolicySnapshotJson
        };
        db.DeliveryBlocks.Add(block);
        await db.SaveChangesAsync(ct);

        var posterior = posteriors[next.Skill];
        foreach (var member in set.Items.OrderBy(i => i.DisplayOrder))
        {
            var keys = member.QuestionVersion.Options.OrderBy(o => o.DisplayOrder).Select(o => o.OptionKey).ToArray();
            for (var i = keys.Length - 1; i > 0; i--)
            {
                var j = RandomNumberGenerator.GetInt32(i + 1);
                (keys[i], keys[j]) = (keys[j], keys[i]);
            }
            db.DeliveryItems.Add(new()
            {
                BlockId = block.Id, QuestionVersionId = member.QuestionVersionId, SequenceNo = member.DisplayOrder + 1,
                MaxPointsSnapshot = member.QuestionVersion.MaxPoints, OptionOrderJson = Write(keys),
                SelectionReasonJson = Write(new
                {
                    method = c.Snapshot.AlgorithmVersion, skill = next.Skill, requestedLevel = Levels[next.Level],
                    actualLevel = member.QuestionVersion.TargetCefr, estimateMean = Math.Round(posterior.Mean, 3),
                    estimateSd = Math.Round(posterior.Sd, 3), seenBefore = next.Seen, priorItems = history.Count(a => a.Skill == next.Skill), wholeGroup = true
                })
            });
        }
        await db.SaveChangesAsync(ct);
        block.Status = "Delivered";
        await db.SaveChangesAsync(ct);
        await engine.PresentNextAsync(c, block, ct, history);
        c.Snapshot.ProgressRevision++;
        await db.SaveChangesAsync(ct);
        return true;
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
