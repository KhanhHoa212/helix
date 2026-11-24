using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Enums;
using Microsoft.Extensions.Logging;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;

namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>The last unanswered question of a block, as it is shown: the moment the group after it can be chosen in advance.</summary>
internal readonly record struct LookaheadKey(long AttemptId, long BlockId, long ItemId);

/// <summary>What an attempt's next answer needs, kept from the request that just committed: valid while the attempt's progress revision is
/// <see cref="Revision"/> (every change to an attempt moves it on). <see cref="Context"/> is the attempt as that request left it.</summary>
internal sealed record PlacementMemory(long AttemptId, long Revision, long BlockId, List<BundleItem> Rows, IReadOnlyList<Observation> History,
    AdaptivePlacementSession.Context Context);

/// <summary>What the accelerator would serve after a question, for each of the two possible answers. For tests that compare it with what is served.</summary>
/// <param name="IfCorrectSetId">The group served after a correct answer; null when the test stops or nothing can be served.</param>
public sealed record PlacementLookaheadPreview(long? IfCorrectSetId, long? IfWrongSetId, bool IfCorrectStops, bool IfWrongStops);

/// <summary>
/// Makes pressing Next in a v3 placement test cost as few round trips to the database as it can, on this server, without changing anything the
/// test decides or records. Held in memory: a singleton. Without it (it is optional) an answer takes the ordinary path, which is the reference
/// the native acceptance compares it with.
/// <list type="bullet">
/// <item><b>Lookahead.</b> While the student reads the last question of a group, the next group is chosen for a right and for a wrong answer
/// (the planner is deterministic and the answer can only earn the full points or none), so Next does not wait for the bank to be read. The pool
/// is read as it will be once the answer is in (<see cref="AdaptivePlacementPool.Eligible"/>, pending block). A prepared choice is used only
/// when it was made from exactly the answers the attempt holds when Next is pressed.</item>
/// <item><b>Memory.</b> The open block and the answers so far, as the request that committed them left them, are kept per attempt and used
/// only while the attempt's progress revision is unchanged, which it is not after any other write to the attempt.</item>
/// <item><b>One write.</b> The answer and what follows it go to the database in one batch
/// (<see cref="IApplicationDbContext.WritePlacementStepAsync"/>).</item>
/// </list>
/// Anything not at hand (not ready in time, a server restart, another server, a changed attempt) is read or chosen on the spot as before.
/// </summary>
public sealed class PlacementAccelerator(Func<(IApplicationDbContext Db, IAsyncDisposable Owner)> open, ILogger? logger = null)
{
    /// <summary>A prepared choice older than this is not used: the bank may have changed meanwhile.</summary>
    internal static readonly TimeSpan MaxAge = TimeSpan.FromMinutes(10);
    /// <summary>How long Next waits for a choice still being prepared before choosing on the spot.</summary>
    internal static readonly TimeSpan Wait = TimeSpan.FromSeconds(4);
    /// <summary>A remembered attempt is forgotten after this (a test lasts at most its time limit).</summary>
    internal static readonly TimeSpan MemoryAge = TimeSpan.FromHours(2);

    internal sealed record Outcome(bool Stops, PlacementV3.Choice? Choice);
    internal sealed record Plan(string HistorySignature, decimal Points, Outcome IfCorrect, Outcome IfWrong);
    private sealed record Entry(Task<Plan?> Task, DateTimeOffset At);
    /// <summary>What the request that just showed the question already holds: the attempt, the question pending an answer, the answers so far.
    /// The preparation starts from it instead of reading it again.</summary>
    internal sealed record Seed(AdaptivePlacementSession.Context Context, BundleItem Current, IReadOnlyList<Observation> History);
    private sealed record Remembered(PlacementMemory Memory, DateTimeOffset At);

    private readonly ConcurrentDictionary<LookaheadKey, Entry> entries = new();
    private readonly ConcurrentDictionary<long, Remembered> memories = new();
    private int hits, misses, recalled, forgotten;

    /// <summary>Tests: on every use of a remembered attempt, also read it from the database and fail when the two differ.</summary>
    public bool VerifyMemory { get; init; }

    /// <summary>How many answers were served from a prepared choice, and how many had to choose on the spot.</summary>
    public (int Hits, int Misses) Usage => (Volatile.Read(ref hits), Volatile.Read(ref misses));

    /// <summary>How many answers used a remembered attempt, and how many had to read it.</summary>
    public (int Recalled, int Read) MemoryUsage => (Volatile.Read(ref recalled), Volatile.Read(ref forgotten));

    // ---- Memory

    /// <summary>Keeps what <paramref name="memory"/> describes for the attempt's next answer. Call after it has committed.</summary>
    internal void Remember(PlacementMemory memory)
    {
        var limit = DateTimeOffset.UtcNow - MemoryAge;
        foreach (var (attempt, kept) in memories)
            if (kept.At < limit) memories.TryRemove(attempt, out _);
        memories[memory.AttemptId] = new(memory, DateTimeOffset.UtcNow);
    }

    /// <summary>The remembered attempt, if it is still at <paramref name="revision"/> and on <paramref name="blockId"/>. Taken: used once.</summary>
    internal PlacementMemory? Recall(long attemptId, long revision, long blockId)
    {
        var memory = memories.TryRemove(attemptId, out var kept) && kept.Memory.Revision == revision && kept.Memory.BlockId == blockId ? kept.Memory : null;
        if (memory is null) Interlocked.Increment(ref forgotten); else Interlocked.Increment(ref recalled);
        return memory;
    }

    /// <summary>Tests (<see cref="VerifyMemory"/>): the remembered rows and answers must be what the database holds.</summary>
    internal static async Task VerifyAsync(IApplicationDbContext db, AdaptivePlacementSession.Context c, PlacementMemory memory, CancellationToken ct)
    {
        var rows = await PlacementBundle.LoadAsync(db, memory.AttemptId, memory.BlockId, false, ct);
        var history = await new AdaptivePlacementSession(db).HistoryAsync(c, ct);
        var stored = string.Join("\n", rows.Select(Describe));
        var kept = string.Join("\n", memory.Rows.Select(Describe));
        if (stored != kept || Signature(history) != Signature(memory.History))
            throw new InvalidOperationException($"The remembered placement attempt {memory.AttemptId} differs from the database.\nStored:\n{stored}\n{Signature(history)}\nRemembered:\n{kept}\n{Signature(memory.History)}");
    }

    private static string Describe(BundleItem r) => string.Create(CultureInfo.InvariantCulture,
        $"{r.Block.Id}|{r.Block.Status}|{r.Block.SequenceNo}|{r.Block.Revision}|{r.Block.UpdatedAt.UtcTicks}|{r.Block.QuestionSetVersionId}|" +
        $"{r.Item.Id}|{r.Item.SequenceNo}|{r.Item.QuestionVersionId}|{Number(r.Item.MaxPointsSnapshot)}|{Canonical(r.Item.OptionOrderJson)}|{Canonical(r.Item.SelectionReasonJson)}|" +
        $"{r.Type}|{r.Prompt}|{r.FamilyId}|{r.TargetCefr}|{r.GradingPolicyVersion}|{r.SkillName}|" +
        $"{string.Join(",", r.Options.Select(o => $"{o.OptionKey}:{o.Content}:{o.IsCorrect}"))}|{r.StimulusId}|{r.StimulusKind}|{r.StimulusText}|" +
        $"{r.Responded}|{Canonical(r.Presentation)}|{Canonical(r.Draft)}");

    /// <summary>JSON with object keys sorted and numbers in one form: the database's jsonb keeps neither the key order nor the spacing.</summary>
    private static string Canonical(string? json)
    {
        if (json is null) return "null";
        static JsonNode? Sort(JsonNode? node) => node switch
        {
            JsonObject o => new JsonObject(o.OrderBy(p => p.Key, StringComparer.Ordinal).Select(p => KeyValuePair.Create(p.Key, Sort(p.Value?.DeepClone())))),
            JsonArray a => new JsonArray(a.Select(x => Sort(x?.DeepClone())).ToArray()),
            JsonValue v when v.TryGetValue<JsonElement>(out var e) && e.ValueKind == JsonValueKind.Number && e.TryGetDecimal(out var d) => JsonValue.Create(d / 1.0000000000000000000000000000m),
            _ => node?.DeepClone()
        };
        return Sort(JsonNode.Parse(json))?.ToJsonString() ?? "null";
    }

    private static string Number(decimal value) => (value / 1.0000000000000000000000000000m).ToString(CultureInfo.InvariantCulture);

    // ---- Lookahead

    /// <summary>Starts preparing the choice that follows <paramref name="key"/>, in the background. Call after the question is committed.
    /// <paramref name="memory"/>: what that request left, when it is the key's block; the preparation then reads only the bank.</summary>
    internal void Schedule(LookaheadKey key, long studentId, PlacementMemory? memory = null)
    {
        Seed? seed = null;
        if (memory is { } m && m.AttemptId == key.AttemptId && m.BlockId == key.BlockId &&
            m.Rows.Where(r => !r.Responded).ToList() is [{ } current] && current.Item.Id == key.ItemId && current.Presentation is not null)
            seed = new(m.Context, current, m.History);
        var limit = DateTimeOffset.UtcNow - MaxAge;
        foreach (var (old, entry) in entries)
            if (entry.At < limit) entries.TryRemove(old, out _);
        // The request's ambient state (its HTTP context, its logging scope) does not belong to the background work.
        using (ExecutionContext.SuppressFlow())
            entries.GetOrAdd(key, k => new Entry(Task.Run(() => PrepareSafelyAsync(k, studentId, seed)), DateTimeOffset.UtcNow));
    }

    /// <summary>
    /// The choice prepared for <paramref name="key"/>, if it was made from exactly <paramref name="history"/> (the answers before the pending one).
    /// Removes it either way: a prepared choice is used at most once.
    /// </summary>
    internal async Task<Plan?> TakeAsync(LookaheadKey key, IReadOnlyList<Observation> history, CancellationToken ct)
    {
        Plan? plan = null;
        if (entries.TryRemove(key, out var entry) && DateTimeOffset.UtcNow - entry.At <= MaxAge)
        {
            if (await Task.WhenAny(entry.Task, Task.Delay(Wait, ct)) == entry.Task) plan = await entry.Task;
            if (plan is not null && plan.HistorySignature != Signature(history)) plan = null;
        }
        if (plan is null) Interlocked.Increment(ref misses); else Interlocked.Increment(ref hits);
        return plan;
    }

    /// <summary>Waits until every choice being prepared is ready. For tests.</summary>
    public Task WhenIdleAsync() => Task.WhenAll(entries.Values.Select(e => e.Task));

    /// <summary>Prepares the choice after a question without keeping it. For tests that compare it with what is then served.</summary>
    public async Task<PlacementLookaheadPreview?> PreviewAsync(long attemptId, long studentId, long blockId, long itemId, CancellationToken ct = default)
    {
        var (db, owner) = open();
        await using (owner)
        {
            var plan = await PrepareAsync(db, new(attemptId, blockId, itemId), studentId, ct);
            return plan is null ? null : new(plan.IfCorrect.Choice?.Set.Id, plan.IfWrong.Choice?.Set.Id, plan.IfCorrect.Stops, plan.IfWrong.Stops);
        }
    }

    private async Task<Plan?> PrepareSafelyAsync(LookaheadKey key, long studentId, Seed? seed)
    {
        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
            var (db, owner) = open();
            await using (owner) return await PrepareAsync(db, key, studentId, timeout.Token, seed);
        }
        catch (Exception ex)
        {
            // Never reaches the student: Next then chooses on the spot.
            logger?.LogWarning(ex, "The next placement group after item {ItemId} of attempt {AttemptId} could not be prepared in advance.", key.ItemId, key.AttemptId);
            return null;
        }
    }

    /// <summary>
    /// Works out what follows the pending answer, for a correct and for a wrong one, exactly as <see cref="PlacementAnswerPath"/> would once the
    /// answer is in. Null when the key is no longer the last unanswered question on show.
    /// </summary>
    internal static async Task<Plan?> PrepareAsync(IApplicationDbContext db, LookaheadKey key, long studentId, CancellationToken ct, Seed? seed = null)
    {
        AdaptivePlacementSession.Context c;
        BundleItem current;
        IReadOnlyList<Observation> history;
        if (seed is not null)
        {
            // Exactly what the database holds right after that request committed (the twins acceptance checks the memory against it).
            (c, current, history) = (seed.Context, seed.Current, seed.History);
            if (c.Attempt.Status != AttemptStatus.InProgress || !c.IsV3 || AdaptivePlacementSession.Expired(c)) return null;
        }
        else
        {
            var engine = new AdaptivePlacementSession(db);
            c = await engine.OwnedAsync(key.AttemptId, studentId, ct, track: false);
            if (c.Attempt.Status != AttemptStatus.InProgress || !c.IsV3 || AdaptivePlacementSession.Expired(c)) return null;
            var rows = await PlacementBundle.LoadAsync(db, key.AttemptId, key.BlockId, false, ct);
            if (rows.Count == 0 || rows[0].Block.Status != "Delivered") return null;
            var open = rows.Where(r => !r.Responded).ToList();
            if (open.Count != 1 || open[0].Item.Id != key.ItemId || open[0].Presentation is null) return null;
            current = open[0];
            history = await engine.HistoryAsync(c, ct);
        }
        var block = current.Block;

        // Both outcomes are worked out first; the bank is read once, and the groups they lead to are loaded together.
        PlacementV3.BankOffers? bank = null;
        var picks = new (decimal Earned, bool Stops, (PlannerServe Next, long SetId)? Pick)[2];
        var points = current.Item.MaxPointsSnapshot;
        foreach (var (index, earned) in new[] { (0, points), (1, 0m) })
        {
            // The same observation PlacementAnswerPath appends for the answer.
            var after = history.Append(PlacementAnswerPath.Observe(current, earned)).ToArray();
            if (after.Length >= c.Policy.MaximumItems ||
                PlacementPlanner.ShouldStop(c.Policy, c.Estimator, after, PlacementEstimator.Build(after, c.Estimator, c.PriorMean)))
            {
                picks[index] = (earned, true, null);
                continue;
            }
            bank ??= await PlacementV3.LoadOffersAsync(db, c, ct, block.Id);
            picks[index] = (earned, false, PlacementV3.Choose(c, after, bank));
        }
        var wanted = picks.Where(p => p.Pick is not null).Select(p => p.Pick!.Value).ToList();
        var choices = wanted.Count == 0 ? [] : await PlacementV3.LoadChoicesAsync(db, wanted, ct);
        Outcome OutcomeOf(int index)
        {
            var (_, stops, pick) = picks[index];
            if (stops) return new(true, null);
            return pick is null ? new(false, null) : new(false, choices[wanted.IndexOf(pick.Value)]);
        }
        return new(Signature(history), points, OutcomeOf(0), OutcomeOf(1));
    }

    /// <summary>
    /// Tests: reads what the bank offers an attempt the current way and the way the earlier code read it (a row per set, all and unseen apart),
    /// and describes the first difference; null when they agree. <paramref name="pendingBlockId"/>: as for the lookahead.
    /// </summary>
    public async Task<string?> CheckOffersAsync(long attemptId, long studentId, long? pendingBlockId, CancellationToken ct = default)
    {
        var (db, owner) = open();
        await using (owner)
        {
            var c = await new AdaptivePlacementSession(db).OwnedAsync(attemptId, studentId, ct, track: false);
            static string Describe(IEnumerable<PlacementV3.OfferGroup> groups) => string.Join("\n", groups
                .Select(g => string.Create(CultureInfo.InvariantCulture, $"{g.Skill}|{g.Fresh}|{g.Level}|{g.Size}|{g.Count}|{g.MinId}")).Order(StringComparer.Ordinal));
            var current = Describe((await PlacementV3.LoadOffersAsync(db, c, ct, pendingBlockId)).Groups);
            var reference = Describe(await PlacementV3.ReferenceOffersAsync(db, c, ct, pendingBlockId));
            return current == reference ? null : $"current:\n{current}\nreference:\n{reference}";
        }
    }

    /// <summary>Everything the planner reads from the answers so far, in order. Points are written in one form (1, not 1.00).</summary>
    internal static string Signature(IReadOnlyList<Observation> history) => string.Join(";", history.Select(o =>
        string.Create(CultureInfo.InvariantCulture, $"{o.Skill}|{o.Level}|{Number(o.Earned)}|{Number(o.Maximum)}|{o.Sequence}|{o.Repeated}")));
}
