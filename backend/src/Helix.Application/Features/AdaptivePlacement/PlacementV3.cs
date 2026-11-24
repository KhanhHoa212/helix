using System.Security.Cryptography;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;

namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>
/// The parts of algorithm v3 that need the database: what the bank offers, serving the chosen group, and turning the answers into a result.
/// What to ask and when to stop is decided by the pure <see cref="PlacementPlanner"/> and <see cref="PlacementEstimator"/>.
/// </summary>
internal static class PlacementV3
{
    /// <summary>
    /// Eligible sets of one skill that share whether the student has seen them, their level (the rounded average of their questions' levels)
    /// and their size: how many there are and the smallest id. That is all the planner reads of the bank (the smallest size per level, how many
    /// sets of each size, and the first set of the level and size it asks for), so the bank is read as a few dozen of these rather than a row
    /// per set.
    /// </summary>
    internal sealed class OfferGroup
    {
        public string Skill { get; set; } = "";
        public bool Fresh { get; set; }
        public int Level { get; set; }
        public int Size { get; set; }
        public int Count { get; set; }
        public long MinId { get; set; }
    }

    /// <summary>One eligible set, flagged fresh when the student has never seen any of it. Each set is checked once.</summary>
    private sealed class OfferSet
    {
        public long Id { get; set; }
        public int Size { get; set; }
        public int RankSum { get; set; }
        public bool Fresh { get; set; }
    }

    private static int[] SmallestPerLevel(IEnumerable<OfferGroup> groups)
    {
        var sizes = new int[Levels.Length];
        foreach (var group in groups)
            if (sizes[group.Level] == 0 || group.Size < sizes[group.Level]) sizes[group.Level] = group.Size;
        return sizes;
    }

    /// <summary>The sets of a skill not used in this attempt, flagged fresh or seen (<see cref="AdaptivePlacementPool.SeenBy"/>), grouped in the
    /// database. The level is worked out in whole numbers, round(sum / size) with halves rounded up, which is what rounding the average away
    /// from zero gives for these non-negative levels.</summary>
    private static IQueryable<OfferGroup> Groups(IQueryable<QuestionSetVersion> pool, string skill, Expression<Func<QuestionSetVersion, bool>> seen)
    {
        Expression<Func<QuestionSetVersion, bool, OfferSet>> template = (s, seenFlag) => new OfferSet
        {
            Id = s.Id,
            Size = s.Items.Count,
            RankSum = s.Items.Sum(i =>
                i.QuestionVersion.TargetCefr == "PreA1" ? 0 : i.QuestionVersion.TargetCefr == "A1" ? 1 : i.QuestionVersion.TargetCefr == "A2" ? 2 :
                i.QuestionVersion.TargetCefr == "B1" ? 3 : i.QuestionVersion.TargetCefr == "B2" ? 4 : i.QuestionVersion.TargetCefr == "C1" ? 5 : 6),
            Fresh = !seenFlag
        };
        var set = template.Parameters[0];
        var body = AdaptivePlacementPool.Substitute(template.Body, template.Parameters[1], AdaptivePlacementPool.Substitute(seen.Body, seen.Parameters[0], set));
        return pool.Select(Expression.Lambda<Func<QuestionSetVersion, OfferSet>>(body, set))
            .GroupBy(x => new { x.Fresh, x.Size, Level = (2 * x.RankSum + x.Size) / (2 * x.Size) })
            .Select(g => new OfferGroup { Skill = EF.Constant(skill), Fresh = g.Key.Fresh, Level = g.Key.Level, Size = g.Key.Size, Count = g.Count(), MinId = g.Min(x => x.Id) });
    }

    /// <summary>What the bank offers, for every skill, in one round trip: each eligible set checked once, grouped in the database.</summary>
    private static async Task<List<OfferGroup>> OffersAsync(IApplicationDbContext db, AdaptivePlacementPool.PoolSetup setup, PlacementPolicyInput policy,
        long student, long attempt, CancellationToken ct, long? pendingBlockId = null)
    {
        var seen = AdaptivePlacementPool.SeenBy(db, student, pendingBlockId);
        IQueryable<OfferGroup>? union = null;
        foreach (var skill in Skills)
        {
            var groups = Groups(AdaptivePlacementPool.ForSkill(db, setup.BankId, policy, skill, setup.Skills[skill], null, attempt), skill, seen);
            union = union is null ? groups : union.Concat(groups);
        }
        return await union!.ToListAsync(ct);
    }

    /// <summary>
    /// The bank as the earlier code read it: a row per set, all and unseen read separately, the level rounded in memory, then grouped here. Kept
    /// only so tests can check that <see cref="OffersAsync"/> reads exactly the same bank (<see cref="PlacementAccelerator.CheckOffersAsync"/>).
    /// </summary>
    internal static async Task<List<OfferGroup>> ReferenceOffersAsync(IApplicationDbContext db, AdaptivePlacementSession.Context c, CancellationToken ct,
        long? pendingBlockId = null)
    {
        var setup = await AdaptivePlacementPool.SetupAsync(db, c.Snapshot.BlueprintVersionId, ct);
        if (!setup.Active) return [];
        var result = new List<OfferGroup>();
        foreach (var skill in Skills)
        {
            async Task<List<(long Id, int Size, int Level)>> ReadAsync(IQueryable<QuestionSetVersion> pool) =>
                (await pool.Select(s => new
                {
                    s.Id,
                    Size = s.Items.Count,
                    Average = s.Items.Average(i =>
                        i.QuestionVersion.TargetCefr == "PreA1" ? 0.0 : i.QuestionVersion.TargetCefr == "A1" ? 1.0 : i.QuestionVersion.TargetCefr == "A2" ? 2.0 :
                        i.QuestionVersion.TargetCefr == "B1" ? 3.0 : i.QuestionVersion.TargetCefr == "B2" ? 4.0 : i.QuestionVersion.TargetCefr == "C1" ? 5.0 : 6.0)
                }).ToListAsync(ct))
                .Select(r => (r.Id, r.Size, Math.Clamp((int)Math.Round(r.Average, MidpointRounding.AwayFromZero), 0, Levels.Length - 1))).ToList();
            var all = await ReadAsync(AdaptivePlacementPool.ForSkill(db, setup.BankId, c.Policy, skill, setup.Skills[skill], null, c.Attempt.Id));
            var fresh = (await ReadAsync(AdaptivePlacementPool.ForSkill(db, setup.BankId, c.Policy, skill, setup.Skills[skill], c.Attempt.StudentId, c.Attempt.Id, pendingBlockId)))
                .Select(x => x.Id).ToHashSet();
            result.AddRange(all.GroupBy(x => (Fresh: fresh.Contains(x.Id), x.Level, x.Size))
                .Select(g => new OfferGroup { Skill = skill, Fresh = g.Key.Fresh, Level = g.Key.Level, Size = g.Key.Size, Count = g.Count(), MinId = g.Min(x => x.Id) }));
        }
        return result;
    }

    /// <summary>The group just served: the block, and the first question as the screen shows it.</summary>
    internal sealed record Allocation(DeliveryBlock Block, string Skill, string? Passage, PlacementQuestion First);

    /// <summary>What the bank offers an attempt: whether the bank is open, and every eligible set per skill (all of them, and those the student has
    /// never seen).</summary>
    internal sealed record BankOffers(bool Active, IReadOnlyList<OfferGroup> Groups);

    /// <summary>The group the planner chose, with its questions and passage loaded, ready to be served.</summary>
    internal sealed record Choice(PlannerServe Next, QuestionSetVersion Set, string? StimulusKind, string? StimulusText, long? StimulusId = null);

    /// <summary>Reads what the bank offers the attempt: two round trips. <paramref name="pendingBlockId"/>: see
    /// <see cref="AdaptivePlacementPool.Eligible"/>.</summary>
    internal static async Task<BankOffers> LoadOffersAsync(IApplicationDbContext db, AdaptivePlacementSession.Context c, CancellationToken ct,
        long? pendingBlockId = null)
    {
        // The bank, whether it is open, and the skills' ids: one read.
        var setup = await AdaptivePlacementPool.SetupAsync(db, c.Snapshot.BlueprintVersionId, ct);
        if (!setup.Active) return new(false, []);
        return new(true, await OffersAsync(db, setup, c.Policy, c.Attempt.StudentId, c.Attempt.Id, ct, pendingBlockId));
    }

    /// <summary>The group to serve next, from the answers so far and what the bank offers. Pure: no database. Null when nothing may be served.</summary>
    internal static (PlannerServe Next, long SetId)? Choose(AdaptivePlacementSession.Context c, IReadOnlyList<Observation> history, BankOffers bank)
    {
        if (!bank.Active) return null;
        var policy = c.Policy;
        var remaining = policy.MaximumItems - history.Count;
        if (remaining <= 0) return null;
        var posteriors = PlacementEstimator.Build(history, c.Estimator, c.PriorMean);

        // What the bank offers, per skill: the sets this attempt has not used, fresh (never seen by the student) or seen.
        var pools = new Dictionary<string, PlannerSkillPool>();
        var loads = new Dictionary<string, int?>();
        foreach (var skill in Skills)
        {
            var groups = bank.Groups.Where(g => g.Skill == skill).ToList();
            pools[skill] = new PlannerSkillPool(SmallestPerLevel(groups.Where(g => g.Fresh)), SmallestPerLevel(groups.Where(g => !g.Fresh)));
            var required = Math.Max(0, policy.MinimumItemsPerSkill - history.Count(a => a.Skill == skill));
            loads[skill] = required <= 0 ? 0 : MinimumLoad(
                groups.GroupBy(g => g.Size).SelectMany(g => Enumerable.Repeat(g.Key, Math.Min(g.Sum(x => x.Count), remaining / Math.Max(1, g.Key)))), required, remaining);
        }

        var next = PlacementPlanner.ChooseNext(policy, c.Estimator, history, posteriors, pools, loads);
        if (next is null) return null;
        // The first set (smallest id) of the level and size asked for, among the fresh or the seen ones.
        var chosen = bank.Groups.Where(g => g.Skill == next.Skill && g.Fresh == !next.Seen && g.Level == next.Level && g.Size == next.SetSize).Min(g => g.MinId);
        return (next, chosen);
    }

    /// <summary>Loads the chosen group's questions, options and passage: two round trips.</summary>
    internal static async Task<Choice> LoadChoiceAsync(IApplicationDbContext db, PlannerServe next, long setId, CancellationToken ct) =>
        (await LoadChoicesAsync(db, [(next, setId)], ct))[0];

    /// <summary>Loads several chosen groups (the lookahead's right and wrong branches) in two round trips whatever their number.</summary>
    internal static async Task<List<Choice>> LoadChoicesAsync(IApplicationDbContext db, IReadOnlyList<(PlannerServe Next, long SetId)> picks, CancellationToken ct)
    {
        var ids = picks.Select(p => p.SetId).Distinct().ToArray();
        var sets = await db.QuestionSetVersions.AsNoTracking().Include(s => s.Items).ThenInclude(i => i.QuestionVersion).ThenInclude(q => q.Options)
            .Where(s => ids.Contains(s.Id)).ToDictionaryAsync(s => s.Id, ct);
        var stimulusIds = sets.Values.Select(s => s.StimulusVersionId).OfType<long>().Distinct().ToArray();
        var stimuli = stimulusIds.Length == 0 ? [] : await db.ContentStimulusVersions.AsNoTracking().Where(v => stimulusIds.Contains(v.Id))
            .Select(v => new { v.Id, v.Kind, v.Text, v.StimulusId }).ToDictionaryAsync(v => v.Id, ct);
        return picks.Select(p =>
        {
            var set = sets[p.SetId];
            var stimulus = set.StimulusVersionId is long id ? stimuli[id] : null;
            return new Choice(p.Next, set, stimulus?.Kind, stimulus?.Text, stimulus?.StimulusId);
        }).ToList();
    }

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
        var bank = await LoadOffersAsync(db, c, ct);
        if (!bank.Active) return null;
        var history = known ?? await engine.HistoryAsync(c, ct);
        var pick = Choose(c, history, bank);
        if (pick is null) return null;
        return await ServeAsync(engine, db, c, ct, history, lastSequence, await LoadChoiceAsync(db, pick.Value.Next, pick.Value.SetId, ct));
    }

    /// <summary>The next block of an attempt before it is written: the block, its questions in order (options shuffled), and the first one.</summary>
    internal sealed record PreparedBlock(DeliveryBlock Block, List<DeliveryItem> Items, DeliveryItem First, QuestionContentVersion FirstQuestion);

    /// <summary>Builds the block that serves <paramref name="choice"/> as block number <paramref name="sequence"/>, with the selection reason of
    /// each question. <paramref name="history"/> is the attempt's answers, which the selection reason describes. Writes nothing.</summary>
    internal static PreparedBlock PrepareBlock(AdaptivePlacementSession.Context c, IReadOnlyList<Observation> history, Choice choice, int sequence)
    {
        var next = choice.Next;
        var set = choice.Set;
        var posterior = PlacementEstimator.Build(history, c.Estimator, c.PriorMean)[next.Skill];
        var block = new DeliveryBlock
        {
            AssessmentAttemptId = c.Attempt.Id, QuestionSetVersionId = set.Id, SequenceNo = sequence,
            IdempotencyKey = $"allocation-{sequence}", PolicySnapshotJson = c.Snapshot.PolicySnapshotJson
        };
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
        var first = items.OrderBy(i => i.SequenceNo).First();
        return new(block, items, first, set.Items.Single(m => m.QuestionVersionId == first.QuestionVersionId).QuestionVersion);
    }

    /// <summary>Whether the first question of a group was seen in an earlier attempt. A group the planner did not mark as seen has no such
    /// question, which saves asking. <paramref name="blockId"/>: the group's block once written (null before: it has no exposures yet).</summary>
    internal static async Task<bool> FirstRepeatedAsync(IApplicationDbContext db, AdaptivePlacementSession.Context c, Choice choice, PreparedBlock prepared,
        long? blockId, CancellationToken ct) =>
        choice.Next.Seen && await db.StudentContentExposures.AnyAsync(e => e.StudentId == c.Attempt.StudentId &&
            e.QuestionFamilyId == prepared.FirstQuestion.FamilyId && (blockId == null || e.BlockId != blockId), ct);

    /// <summary>The first question of a served group, as the screen shows it.</summary>
    internal static PlacementQuestion FirstQuestion(PreparedBlock prepared, long itemId) =>
        new(itemId, prepared.FirstQuestion.Type, prepared.FirstQuestion.Prompt,
            Read<string[]>(prepared.First.OptionOrderJson).Select(k => new PlacementOption(k, prepared.FirstQuestion.Options.Single(o => o.OptionKey == k).Content)).ToArray(), []);

    /// <summary>The rows of a just-served block as <see cref="PlacementBundle.LoadAsync"/> would read them: what the next answer needs, kept in
    /// memory (see <see cref="PlacementAccelerator"/>). <paramref name="block"/> and the items must carry their database ids and values.</summary>
    internal static List<BundleItem> Rows(PreparedBlock prepared, Choice choice, string firstPresentation) =>
        prepared.Items.OrderBy(i => i.SequenceNo).Select(item =>
        {
            var question = choice.Set.Items.Single(m => m.QuestionVersionId == item.QuestionVersionId).QuestionVersion;
            return new BundleItem
            {
                Block = prepared.Block, Item = item, Type = question.Type, Prompt = question.Prompt, FamilyId = question.FamilyId,
                TargetCefr = question.TargetCefr, GradingPolicyVersion = question.GradingPolicyVersion, SkillName = choice.Next.Skill,
                Options = question.Options.OrderBy(o => o.DisplayOrder).Select(o => new BundleOption { OptionKey = o.OptionKey, Content = o.Content, IsCorrect = o.IsCorrect }).ToList(),
                StimulusId = choice.StimulusId, StimulusKind = choice.StimulusKind, StimulusText = choice.StimulusText,
                Responded = false, Presentation = ReferenceEquals(item, prepared.First) ? firstPresentation : null, Draft = null
            };
        }).ToList();

    /// <summary>Writes the chosen group as the attempt's next block and shows its first question. <paramref name="history"/> is the attempt's
    /// answers, which the stored selection reason and ability snapshot describe.</summary>
    internal static async Task<Allocation> ServeAsync(
        AdaptivePlacementSession engine, IApplicationDbContext db, AdaptivePlacementSession.Context c, CancellationToken ct,
        IReadOnlyList<Observation> history, int? lastSequence, Choice choice)
    {
        var sequence = (lastSequence ?? await db.DeliveryBlocks.Where(b => b.AssessmentAttemptId == c.Attempt.Id).MaxAsync(b => (int?)b.SequenceNo, ct) ?? 0) + 1;
        var prepared = PrepareBlock(c, history, choice, sequence);
        var block = prepared.Block;
        // The block and its items go in together (the items point at the block), and the block is opened afterwards: the database refuses a
        // block that is opened before its items exist.
        db.DeliveryBlocks.Add(block);
        db.DeliveryItems.AddRange(prepared.Items);
        await db.SaveChangesAsync(ct);
        block.Status = "Delivered";
        await db.SaveChangesAsync(ct);

        // The first question is shown at once.
        var repeated = await FirstRepeatedAsync(db, c, choice, prepared, block.Id, ct);
        var presentation = PlacementAnswerPath.AbilitySnapshot(c, history, repeated);
        db.PlacementItemPresentations.Add(new() { DeliveryItemId = prepared.First.Id, AbilitySnapshotJson = presentation });
        c.Snapshot.ProgressRevision++;
        await db.SaveChangesAsync(ct);

        // A group of one question shows its last question now: the group after it can be chosen while the student reads.
        if (prepared.Items.Count == 1) engine.LastOfBlockShown = new(c.Attempt.Id, block.Id, prepared.First.Id);
        engine.Memory = new(c.Attempt.Id, c.Snapshot.ProgressRevision, block.Id, Rows(prepared, choice, presentation), history, c);
        return new Allocation(block, choice.Next.Skill, choice.StimulusKind == "Reading" ? choice.StimulusText : null, FirstQuestion(prepared, prepared.First.Id));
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
