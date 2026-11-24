using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;

namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>
/// Submitting one answer of a v3 test, with as few round trips to the database as it takes. What the student waits for after pressing Next is
/// almost entirely those round trips (each is a trip to a database that is not on the same machine), so the work is arranged around them.
/// <para>
/// Two paths decide and record exactly the same things. The standard path reads the open block and the answers, works out the grade and what
/// follows, and saves entity by entity. The fast path (with a <see cref="PlacementAccelerator"/>) takes the open block and the answers from
/// memory when the attempt has not changed since, takes the next group from what was prepared while the student read, and writes the answer and
/// what follows in one batch. The answer that ends the test always takes the standard path: it happens once.
/// </para>
/// </summary>
internal static class PlacementAnswerPath
{
    /// <summary>
    /// Submits the answer and serves what comes next. Returns the state the client should see, composed from what was just read and written, or
    /// null when the caller should read the state the ordinary way (the answer was already in, or the test has just ended).
    /// </summary>
    internal static Task<AdaptivePlacementState?> SubmitAsync(AdaptivePlacementSession engine, IApplicationDbContext db,
        AdaptivePlacementSession.Context c, SubmitAdaptivePlacementBlockCommand r, CancellationToken ct, PlacementAccelerator? accelerator = null) =>
        accelerator is null ? SubmitStandardAsync(engine, db, c, r, ct) : SubmitFastAsync(engine, db, c, r, ct, accelerator);

    /// <summary>What an answer to the row's question adds to the attempt's answers.</summary>
    internal static Observation Observe(BundleItem row, decimal earned) => new(row.SkillName, row.TargetCefr!, earned, row.Item.MaxPointsSnapshot,
        (long)row.Block.SequenceNo * 1000 + row.Item.SequenceNo, AdaptivePlacementSession.WasSeenBefore(row.Presentation));

    /// <summary>The checks every answer passes before anything is decided: the question on screen, a valid choice. Null when the answer is a
    /// lost repeat (the block was already finished, or this answer is already in), which is never applied again.</summary>
    private static (BundleItem Current, decimal Earned)? Accept(AdaptivePlacementSession.Context c, SubmitAdaptivePlacementBlockCommand r, List<BundleItem> rows)
    {
        var block = rows.Count > 0 ? rows[0].Block : null;
        if (block?.Status == "Submitted") return null;
        var answer = r.Answers.Length == 1 ? r.Answers[0] : null;
        if (answer is not null && rows.Any(x => x.Item.Id == answer.ItemId && x.Responded)) return null;
        AdaptivePlacementSession.Revision(c, r.ExpectedRevision);
        if (block is null || block.Status != "Delivered") throw Error("ADAPTIVE_BLOCK_CHANGED");
        if (answer is null) throw Error("ADAPTIVE_ANSWERS_INVALID");

        // The answer must be for the question on screen, and be a valid choice for it.
        var current = rows.FirstOrDefault(x => !x.Responded);
        if (current is null || current.Item.Id != answer.ItemId || current.Presentation is null) throw Error("ADAPTIVE_BLOCK_CHANGED");
        var keys = answer.OptionKeys;
        if (keys.Any(k => current.Options.All(o => o.OptionKey != k)) || current.Type == "SingleChoice" && keys.Length > 1)
            throw Error("ADAPTIVE_ANSWERS_INVALID");
        if (keys.Length == 0) throw Error("ADAPTIVE_UNANSWERED");
        var earned = current.Options.Where(o => o.IsCorrect).Select(o => o.OptionKey).ToHashSet(StringComparer.Ordinal).SetEquals(keys)
            ? current.Item.MaxPointsSnapshot : 0m;
        return (current, earned);
    }

    private static async Task<AdaptivePlacementState?> SubmitStandardAsync(AdaptivePlacementSession engine, IApplicationDbContext db,
        AdaptivePlacementSession.Context c, SubmitAdaptivePlacementBlockCommand r, CancellationToken ct)
    {
        // One read: the block, every question in it, whether each was shown or answered, and the passage.
        var rows = await PlacementBundle.LoadAsync(db, r.AttemptId, r.BlockId, true, ct);
        if (Accept(c, r, rows) is not var (current, earned)) return null;
        var block = current.Block;
        var keys = r.Answers[0].OptionKeys;
        var history = await engine.HistoryAsync(c, ct);
        var after = history.Append(Observe(current, earned)).ToArray();

        // First save: the answer and what was chosen. They go together (the choices point at the answer) but the grade must not: the database
        // grades a choice only when the choices are all there, so the grade is saved after them.
        var response = new DeliveryResponse { DeliveryItemId = current.Item.Id, QuestionVersionId = current.Item.QuestionVersionId,
            ResponsePayloadJson = Write(new { selectedKeys = keys }) };
        db.DeliveryResponses.Add(response);
        foreach (var key in keys)
            db.ResponseSelectedOptions.Add(new() { Response = response, QuestionVersionId = current.Item.QuestionVersionId, OptionKey = key });
        await db.SaveChangesAsync(ct);

        // Second save: the grade, the question and passage now counted as seen, the next question shown (when the block has one), and the
        // progress. v3 counts a question as seen once it is answered, so a test that is quit does not use up the questions never answered.
        db.ResponseEvaluations.Add(new() { Response = response, State = "Published", EvaluatorKind = "System",
            GradingPolicyVersion = current.GradingPolicyVersion, EarnedPoints = earned, MaxPoints = current.Item.MaxPointsSnapshot });
        var (family, stimulus) = Exposures(rows, current);
        if (family is long f) db.StudentContentExposures.Add(new() { StudentId = c.Attempt.StudentId, BlockId = block.Id, QuestionFamilyId = f });
        if (stimulus is long s) db.StudentContentExposures.Add(new() { StudentId = c.Attempt.StudentId, BlockId = block.Id, StimulusId = s });
        c.Snapshot.ProgressRevision++;

        var next = rows.FirstOrDefault(x => !x.Responded && x.Item.Id != current.Item.Id);
        if (next is not null)
        {
            var repeated = await NextRepeatedAsync(db, c, block, next, ct);
            db.PlacementItemPresentations.Add(new() { DeliveryItemId = next.Item.Id, AbilitySnapshotJson = AbilitySnapshot(c, after, repeated) });
            await db.SaveChangesAsync(ct);
            if (rows.Count(x => !x.Responded) == 2) engine.LastOfBlockShown = new(r.AttemptId, block.Id, next.Item.Id);
            return AdaptivePlacementViews.Compose(c, r.AttemptId, AdaptivePlacementViews.ViewOf(c, rows, [next]), after.Length, after.Length + 1);
        }
        await db.SaveChangesAsync(ct);

        // That was the last question of the block: close it (together with the next block, when there is one, since closing it needs the grade
        // that was just saved), then stop or serve more.
        block.Status = "Submitted";
        block.Revision++;
        if (Ending(c, after) is { } reason) return await EndAsync(engine, db, c, reason, after, ct);
        var allocation = await PlacementV3.AllocateAsync(engine, db, c, ct, after, block.SequenceNo);
        if (allocation is null) return await EndAsync(engine, db, c, "PoolExhausted", after, ct);
        var view = new PlacementBlock(allocation.Block.Id, allocation.Block.SequenceNo, allocation.Skill, allocation.Passage, false, 0,
            c.Policy.AudioGrants, [allocation.First], null);
        return AdaptivePlacementViews.Compose(c, r.AttemptId, view, after.Length, after.Length + 1);
    }

    private static async Task<AdaptivePlacementState?> SubmitFastAsync(AdaptivePlacementSession engine, IApplicationDbContext db,
        AdaptivePlacementSession.Context c, SubmitAdaptivePlacementBlockCommand r, CancellationToken ct, PlacementAccelerator accelerator)
    {
        // The open block and the answers: from memory while the attempt is as the last request left it, otherwise read.
        var memory = accelerator.Recall(r.AttemptId, c.Snapshot.ProgressRevision, r.BlockId);
        if (memory is not null && accelerator.VerifyMemory) await PlacementAccelerator.VerifyAsync(db, c, memory, ct);
        var rows = memory?.Rows ?? await PlacementBundle.LoadAsync(db, r.AttemptId, r.BlockId, false, ct);
        if (Accept(c, r, rows) is not var (current, earned)) return null;
        var block = current.Block;
        var history = memory?.History ?? await engine.HistoryAsync(c, ct);
        var after = history.Append(Observe(current, earned)).ToArray();
        var (family, stimulus) = Exposures(rows, current);
        var answer = new PlacementAnswerWrite(current.Item.Id, current.Item.QuestionVersionId, Write(new { selectedKeys = r.Answers[0].OptionKeys }),
            r.Answers[0].OptionKeys, current.GradingPolicyVersion, earned, current.Item.MaxPointsSnapshot);

        var next = rows.FirstOrDefault(x => !x.Responded && x.Item.Id != current.Item.Id);
        if (next is not null)
        {
            // The block goes on: show its next question. Everything is decided before anything is written.
            var presentation = AbilitySnapshot(c, after, await NextRepeatedAsync(db, c, block, next, ct));
            await db.WritePlacementStepAsync(new(r.AttemptId, c.Attempt.StudentId, c.Snapshot, c.Snapshot.ProgressRevision + 1, answer, block.Id,
                family, stimulus, new(next.Item.Id, presentation), null), ct);
            current.Responded = true;
            next.Presentation = presentation;
            engine.Memory = new(r.AttemptId, c.Snapshot.ProgressRevision, block.Id, rows, after, c);
            if (rows.Count(x => !x.Responded) == 1) engine.LastOfBlockShown = new(r.AttemptId, block.Id, next.Item.Id);
            return AdaptivePlacementViews.Compose(c, r.AttemptId, AdaptivePlacementViews.ViewOf(c, rows, [next]), after.Length, after.Length + 1);
        }

        // The last question of the block. Ending the test takes the standard path.
        if (Ending(c, after) is not null) return await SubmitStandardAsync(engine, db, c, r, ct);
        // The next group: prepared while the student read this question, or chosen now from the pool as it will be once this answer is in
        // (its block counted as seen). Both give the group the standard path chooses after writing the answer.
        var plan = await accelerator.TakeAsync(new(r.AttemptId, block.Id, current.Item.Id), history, ct);
        var outcome = plan is null ? null : earned == plan.Points ? plan.IfCorrect : plan.IfWrong;
        PlacementV3.Choice? choice;
        if (outcome is { Stops: false }) choice = outcome.Choice;
        else
        {
            var pick = PlacementV3.Choose(c, after, await PlacementV3.LoadOffersAsync(db, c, ct, block.Id));
            choice = pick is null ? null : await PlacementV3.LoadChoiceAsync(db, pick.Value.Next, pick.Value.SetId, ct);
        }
        if (choice is null) return await SubmitStandardAsync(engine, db, c, r, ct); // nothing left to serve: the test ends

        var prepared = PlacementV3.PrepareBlock(c, after, choice, block.SequenceNo + 1);
        var first = AbilitySnapshot(c, after, await PlacementV3.FirstRepeatedAsync(db, c, choice, prepared, null, ct));
        var written = await db.WritePlacementStepAsync(new(r.AttemptId, c.Attempt.StudentId, c.Snapshot, c.Snapshot.ProgressRevision + 2, answer, block.Id,
            family, stimulus, null, new(block, choice.Set.Id, prepared.Block.SequenceNo, prepared.Block.IdempotencyKey, prepared.Block.PolicySnapshotJson,
                prepared.Items.Select(i => new PlacementItemWrite(i.QuestionVersionId, i.SequenceNo, i.MaxPointsSnapshot, i.OptionOrderJson, i.SelectionReasonJson)).ToArray(),
                prepared.First.SequenceNo, first)), ct);

        // The new block as the database now holds it, for the response and for the next answer.
        prepared.Block.Id = written.NewBlockId!.Value;
        prepared.Block.Status = "Delivered";
        prepared.Block.CreatedAt = prepared.Block.UpdatedAt = prepared.Block.SelectedAt = written.At;
        foreach (var item in prepared.Items)
        {
            item.Id = written.NewItemIds[item.SequenceNo];
            item.BlockId = prepared.Block.Id;
            item.CreatedAt = item.UpdatedAt = written.At;
        }
        engine.Memory = new(r.AttemptId, c.Snapshot.ProgressRevision, prepared.Block.Id, PlacementV3.Rows(prepared, choice, first), after, c);
        if (prepared.Items.Count == 1) engine.LastOfBlockShown = new(r.AttemptId, prepared.Block.Id, prepared.First.Id);
        var view = new PlacementBlock(prepared.Block.Id, prepared.Block.SequenceNo, choice.Next.Skill,
            choice.StimulusKind == "Reading" ? choice.StimulusText : null, false, 0, c.Policy.AudioGrants, [PlacementV3.FirstQuestion(prepared, prepared.First.Id)], null);
        return AdaptivePlacementViews.Compose(c, r.AttemptId, view, after.Length, after.Length + 1);
    }

    /// <summary>Why the test ends after these answers, or null when it goes on (running out of questions to serve is found when serving).</summary>
    private static string? Ending(AdaptivePlacementSession.Context c, IReadOnlyList<Observation> after) =>
        after.Count >= c.Policy.MaximumItems ? "MaximumItems"
        : PlacementPlanner.ShouldStop(c.Policy, c.Estimator, after, PlacementEstimator.Build(after, c.Estimator, c.PriorMean)) ? "StableEvidence"
        : null;

    /// <summary>What answering <paramref name="current"/> counts as seen: its question family, unless an earlier answer in the block already
    /// did, and the block's passage on the block's first answer.</summary>
    private static (long? Family, long? Stimulus) Exposures(List<BundleItem> rows, BundleItem current)
    {
        var answeredBefore = rows.Where(x => x.Responded).ToList();
        return (answeredBefore.All(x => x.FamilyId != current.FamilyId) ? current.FamilyId : null,
            current.StimulusId is long stimulus && answeredBefore.Count == 0 ? stimulus : null);
    }

    /// <summary>Whether the block's next question was seen in an earlier attempt. Only a group served although seen can hold one.</summary>
    private static async Task<bool> NextRepeatedAsync(IApplicationDbContext db, AdaptivePlacementSession.Context c, DeliveryBlock block, BundleItem next,
        CancellationToken ct) =>
        SeenBefore(next.Item.SelectionReasonJson) && await db.StudentContentExposures.AnyAsync(e =>
            e.StudentId == c.Attempt.StudentId && e.QuestionFamilyId == next.FamilyId && e.BlockId != block.Id, ct);

    private static async Task<AdaptivePlacementState?> EndAsync(AdaptivePlacementSession engine, IApplicationDbContext db,
        AdaptivePlacementSession.Context c, string reason, IReadOnlyList<AdaptivePlacementPolicy.Observation> after, CancellationToken ct)
    {
        await db.SaveChangesAsync(ct); // the closed block
        await engine.FinishAsync(c, reason, ct, after);
        return null;
    }

    /// <summary>The ability snapshot stored with a question when it is shown (what the estimate was at that moment).</summary>
    internal static string AbilitySnapshot(AdaptivePlacementSession.Context c, IReadOnlyList<Observation> history, bool repeated) =>
        Write(new { method = c.Snapshot.AlgorithmVersion, submittedItems = history.Count, repeated,
            skills = PlacementEstimator.Summarize(PlacementEstimator.Build(history, c.Estimator, c.PriorMean))
                .ToDictionary(s => s.Skill, s => new { mean = Math.Round(s.Mean, 3), sd = Math.Round(s.Sd, 3) }) });

    /// <summary>Whether the group was served although the student had seen part of it. When the allocation does not say, assume it was, which
    /// only costs the lookup that decides whether a question repeats.</summary>
    private static bool SeenBefore(string selectionReasonJson)
    {
        try
        {
            using var document = JsonDocument.Parse(selectionReasonJson);
            return !document.RootElement.TryGetProperty("seenBefore", out var flag) || flag.ValueKind != JsonValueKind.False;
        }
        catch (JsonException) { return true; }
    }
}
