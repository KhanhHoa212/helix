using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;

namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>
/// Submitting one answer of a v3 test, with as few round trips to the database as it takes. What the student waits for after pressing Next is
/// almost entirely those round trips (each is a trip to a database that is not on the same machine), so the work is arranged around them:
/// everything about the open block is read once, the grade and the next question are worked out in memory, and what has to be written is
/// written in as few batches as the database's own rules allow (see the notes on each save).
/// </summary>
internal static class PlacementAnswerPath
{
    /// <summary>
    /// Submits the answer and serves what comes next. Returns the state the client should see, composed from what was just read and written, or
    /// null when the caller should read the state the ordinary way (the answer was already in, or the test has just ended).
    /// </summary>
    internal static async Task<AdaptivePlacementState?> SubmitAsync(AdaptivePlacementSession engine, IApplicationDbContext db,
        AdaptivePlacementSession.Context c, SubmitAdaptivePlacementBlockCommand r, CancellationToken ct)
    {
        // One read: the block, every question in it, whether each was shown or answered, and the passage.
        var rows = await PlacementBundle.LoadAsync(db, r.AttemptId, r.BlockId, true, ct);
        var block = rows.Count > 0 ? rows[0].Block : null;
        // A lost response: the block was already finished, or the answer is already in. Never apply an old batch to the new group.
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
        var history = await engine.HistoryAsync(c, ct);
        var after = history.Append(new Observation(current.SkillName, current.TargetCefr!, earned, current.Item.MaxPointsSnapshot,
            (long)block.SequenceNo * 1000 + current.Item.SequenceNo, AdaptivePlacementSession.WasSeenBefore(current.Presentation))).ToArray();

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
        var answeredBefore = rows.Where(x => x.Responded).ToList();
        if (answeredBefore.All(x => x.FamilyId != current.FamilyId))
            db.StudentContentExposures.Add(new() { StudentId = c.Attempt.StudentId, BlockId = block.Id, QuestionFamilyId = current.FamilyId });
        if (current.StimulusId is long stimulus && answeredBefore.Count == 0)
            db.StudentContentExposures.Add(new() { StudentId = c.Attempt.StudentId, BlockId = block.Id, StimulusId = stimulus });
        c.Snapshot.ProgressRevision++;

        var next = rows.FirstOrDefault(x => !x.Responded && x.Item.Id != current.Item.Id);
        if (next is not null)
        {
            var repeated = SeenBefore(next.Item.SelectionReasonJson) && await db.StudentContentExposures.AnyAsync(e =>
                e.StudentId == c.Attempt.StudentId && e.QuestionFamilyId == next.FamilyId && e.BlockId != block.Id, ct);
            db.PlacementItemPresentations.Add(new() { DeliveryItemId = next.Item.Id, AbilitySnapshotJson = AbilitySnapshot(c, after, repeated) });
            await db.SaveChangesAsync(ct);
            return AdaptivePlacementViews.Compose(c, r.AttemptId, AdaptivePlacementViews.ViewOf(c, rows, [next]), after.Length, after.Length + 1);
        }
        await db.SaveChangesAsync(ct);

        // That was the last question of the block: close it (together with the next block, when there is one, since closing it needs the grade
        // that was just saved), then stop or serve more.
        block.Status = "Submitted";
        block.Revision++;
        if (after.Length >= c.Policy.MaximumItems) return await EndAsync(engine, db, c, "MaximumItems", after, ct);
        if (PlacementPlanner.ShouldStop(c.Policy, c.Estimator, after, PlacementEstimator.Build(after, c.Estimator, c.PriorMean)))
            return await EndAsync(engine, db, c, "StableEvidence", after, ct);
        var allocation = await PlacementV3.AllocateAsync(engine, db, c, ct, after, block.SequenceNo);
        if (allocation is null) return await EndAsync(engine, db, c, "PoolExhausted", after, ct);
        var view = new PlacementBlock(allocation.Block.Id, allocation.Block.SequenceNo, allocation.Skill, allocation.Passage, false, 0,
            c.Policy.AudioGrants, [allocation.First], null);
        return AdaptivePlacementViews.Compose(c, r.AttemptId, view, after.Length, after.Length + 1);
    }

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
