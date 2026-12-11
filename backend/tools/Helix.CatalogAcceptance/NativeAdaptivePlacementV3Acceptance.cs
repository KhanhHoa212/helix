using Helix.Application.Common.Exceptions;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Application.Features.QuestionCatalog.Queries;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using System.Text.Json;

/// <summary>
/// Algorithm v3 of the adaptive Placement test on a real PostgreSQL: the migration that lets it show questions, publishing it (and the way
/// back to v2), strong / weak / mixed / guessing learners, quitting without burning unseen questions, retakes, a test in progress across a
/// change of algorithm, and what one answer costs the database.
/// </summary>
internal static partial class NativeAdaptivePlacementAcceptance
{
    private static readonly string[] BankLevels = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"];
    private static int RankOf(string? level) => level is null ? -1 : Array.IndexOf(BankLevels, level);

    internal static async Task RunV3Async(NpgsqlConnection admin)
    {
        var directory = Convert.ToString(await new NpgsqlCommand("SHOW data_directory", admin).ExecuteScalarAsync())!.Replace('\\', '/');
        Require(directory.EndsWith("/helix-catalog-v2-native/data", StringComparison.OrdinalIgnoreCase), "Refusing a non-test cluster.");
        var name = "helix_adaptive_v3_" + Guid.NewGuid().ToString("N");
        await new NpgsqlCommand($"CREATE DATABASE \"{name}\"", admin).ExecuteNonQueryAsync();
        var cs = new NpgsqlConnectionStringBuilder(admin.ConnectionString) { Database = name }.ConnectionString;
        ApplicationDbContext Open() => new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(cs).Options);
        var rounds = new RoundTrips();
        ApplicationDbContext OpenCounted() => new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(cs)
            .AddInterceptors(new StatementCounter(rounds), new TransactionCounter(rounds)).Options);
        try
        {
            // ---- 1. Before the migration: v3 cannot be published, and the configuration says so.
            long coordinator;
            await using (var db = Open())
            {
                await db.GetService<IMigrator>().MigrateAsync("20261118103132_AddStudentLearningEvidence");
                // The account is written with SQL, not through the model: the schema is stopped before later migrations, and the model
                // has since gained user columns (such as nav_layout, 2026-12-04) that this older schema does not have.
                await using (var seed = new NpgsqlConnection(cs))
                {
                    await seed.OpenAsync();
                    await using var insert = new NpgsqlCommand(
                        "INSERT INTO users(full_name,email,role,status) VALUES('V3 reviewer','v3-coordinator@example.test','coordinator','active') RETURNING user_id", seed);
                    coordinator = Convert.ToInt64(await insert.ExecuteScalarAsync());
                }
                foreach (var skill in AdaptivePlacementPolicy.Skills.Concat(AdaptivePlacementPolicy.DeferredSkills)) db.SkillAreas.Add(new() { Name = skill });
                await db.SaveChangesAsync();
                await new InitializeCatalogsHandler(db, new Actor(coordinator)).Handle(new(), default);
            }
            var actor = new Actor(coordinator);
            var policy = new PlacementPolicyInput("A2", BankLevels, 24, 40, 8, 30, 2, 4, 75, 50, 3);
            await using (var db = Open())
            {
                Require(!await db.HasPlacementV3SchemaAsync(), "The probe reported v3 support before the migration.");
                try
                {
                    await new PublishPlacementPolicyHandler(db, actor).Handle(new(policy, null, AdaptivePlacementPolicy.AlgorithmV3), default);
                    throw new InvalidOperationException("v3 was published on a database that does not accept it yet.");
                }
                catch (ConflictException e) when (e.Code == "ADAPTIVE_V3_SCHEMA_REQUIRED") { }
                var view = await new GetPlacementConfigurationHandler(db, actor).Handle(new(), default);
                Require(!view.V3Available, "The configuration offered v3 before the migration.");
            }

            // ---- 2. The migration: the guard accepts v2 and v3.
            await using (var db = Open()) await db.Database.MigrateAsync();
            await using (var db = Open())
            {
                Require(await db.HasPlacementV3SchemaAsync(), "The probe did not see the migration.");
                var source = Convert.ToString(await db.Database.SqlQueryRaw<string>(
                    "SELECT prosrc AS \"Value\" FROM pg_proc WHERE proname = 'guard_placement_item_presentation'").SingleAsync())!;
                Require(source.Contains("adaptive-placement-rule-v2") && source.Contains("adaptive-placement-rule-v3"), "The guard does not name both algorithms.");
            }

            // ---- 3. A bank with every level for Grammar, Vocabulary and Reading. Option A is always right, B always wrong.
            long strongId, weakId, mixedId, guessId, quitId, flightId, laterId, twinAId = 0, twinBId = 0;
            await using (var db = Open())
            {
                User Student(string who) => new() { FullName = who, Email = $"v3-{who.ToLowerInvariant()}@example.test", Role = UserRole.Student, Status = UserStatus.Active };
                var s = new[] { Student("Strong"), Student("Weak"), Student("Mixed"), Student("Guess"), Student("Quit"), Student("Flight"), Student("Later") };
                db.Users.AddRange(s);
                await db.SaveChangesAsync();
                (strongId, weakId, mixedId, guessId, quitId, flightId, laterId) = (s[0].Id, s[1].Id, s[2].Id, s[3].Id, s[4].Id, s[5].Id, s[6].Id);
                var twins = new[] { Student("TwinA"), Student("TwinB") };
                db.Users.AddRange(twins);
                await db.SaveChangesAsync();
                (twinAId, twinBId) = (twins[0].Id, twins[1].Id);
            }
            long timeoutId, briefId, flight2Id, fresh3Id;
            await using (var db = Open())
            {
                User Student(string who) => new() { FullName = who, Email = $"v3-{who.ToLowerInvariant()}@example.test", Role = UserRole.Student, Status = UserStatus.Active };
                var s = new[] { Student("Timeout"), Student("Brief"), Student("Flighttwo"), Student("Freshthree") };
                db.Users.AddRange(s);
                await db.SaveChangesAsync();
                (timeoutId, briefId, flight2Id, fresh3Id) = (s[0].Id, s[1].Id, s[2].Id, s[3].Id);
            }
            CatalogLookupDto lookups;
            await using (var db = Open()) lookups = await new GetCatalogLookupsHandler(db, actor).Handle(new(), default);
            async Task ApproveAsync(CatalogMutationResult saved)
            {
                CatalogCheckDto check;
                await using (var db = Open()) check = await new CheckCatalogEntryHandler(db, actor, new Reviewer()).Handle(new(BankType.Placement, saved.EntryId), default);
                Require(check.ExecutionStatus == "Succeeded" && !check.Findings.Any(f => f.Severity == "blocker"), "Fixture content failed authoring checks.");
                await using (var db = Open()) await new ApproveCatalogEntryHandler(db, actor).Handle(new(BankType.Placement, saved.EntryId, saved.UpdatedAt, check.Id, "Engineering fixture only."), default);
            }
            foreach (var skill in AdaptivePlacementPolicy.Skills)
            foreach (var level in BankLevels)
            {
                var area = lookups.Skills.Single(x => x.SkillCode == skill);
                CatalogQuestionInput Question(int number) => new()
                {
                    BankType = BankType.Placement, SkillCode = skill, SkillAreaId = area.SkillAreaId, TargetCefr = level, DetailLabel = "Fixture detail",
                    Prompt = $"{skill} {level} fixture {number}: choose the stated opening time.",
                    Options = [new("A", "Eight o'clock.", 0, true), new("B", "Nine o'clock.", 1, false)], Explanation = new("The notice explicitly states eight o'clock.")
                };
                if (skill is "Grammar" or "Vocabulary")
                    for (var n = 1; n <= 4; n++)
                    {
                        CatalogMutationResult saved;
                        await using (var db = Open()) saved = await new SaveCatalogQuestionHandler(db, actor).Handle(new(Question(n)), default);
                        await ApproveAsync(saved);
                    }
                else
                    for (var setIndex = 0; setIndex < 2; setIndex++)
                    {
                        var text = $"{skill} {level} engineering fixture {setIndex}: The study room opens at eight o'clock.";
                        var set = new CatalogSetInput
                        {
                            BankType = BankType.Placement, SkillCode = skill, SkillAreaId = area.SkillAreaId, Title = $"{skill} {level} {setIndex}",
                            Stimulus = new(skill, $"{skill} {level}", text, null, null, null, 0), Questions = [Question(setIndex * 2 + 1), Question(setIndex * 2 + 2)]
                        };
                        CatalogMutationResult saved;
                        await using (var db = Open()) saved = await new SaveCatalogSetHandler(db, actor).Handle(new(set), default);
                        await ApproveAsync(saved);
                    }
            }

            // ---- 4. Publishing: v3 by default now, v2 on request, an unknown algorithm refused.
            PlacementConfiguration configuration;
            await using (var db = Open()) configuration = await new PublishPlacementPolicyHandler(db, actor).Handle(new(policy, null), default);
            Require(configuration.Algorithm == AdaptivePlacementPolicy.AlgorithmV3 && configuration.V3Available && configuration.Policy!.Estimator is not null,
                "Publishing without an algorithm did not give v3 with its estimator settings.");
            // Retake depth: the groups the bank holds at each level (four single questions per level for Grammar and Vocabulary, two sets for Reading).
            var depth = configuration.Capacity.ToDictionary(c => c.SkillCode, c => c.GroupsByLevel);
            Require(depth["Grammar"]!.Count == 7 && depth["Grammar"]!.Values.All(n => n == 4) && depth["Vocabulary"]!.Values.All(n => n == 4) &&
                depth["Reading"]!.Count == 7 && depth["Reading"]!.Values.All(n => n == 2), "The capacity did not report the groups held at each level.");
            await using (var db = Open())
            {
                try
                {
                    await new PublishPlacementPolicyHandler(db, actor).Handle(new(policy, null, "adaptive-placement-rule-v9"), default);
                    throw new InvalidOperationException("An unknown algorithm was published.");
                }
                catch (ConflictException e) when (e.Code == "ADAPTIVE_POLICY_UNSUPPORTED") { }
                var same = await new PublishPlacementPolicyHandler(db, actor).Handle(new(policy, configuration.PublishedId), default);
                Require(same.PublishedId == configuration.PublishedId, "Publishing an unchanged v3 policy created a new version.");
                Require(same.EstimatorCurrent, "A version published with the current estimator settings was reported as outdated.");
                // A version published with older estimator settings (a starting spread of 1.6, the default until 2026-11-24): the configuration
                // says so, and publishing again without settings (Coordinators do not edit them) gives a new version with the current ones.
                var older = await new PublishPlacementPolicyHandler(db, actor).Handle(
                    new(policy with { Estimator = PlacementEstimatorSettings.Default with { PriorSd = 1.6 } }, configuration.PublishedId), default);
                Require(older.PublishedId != configuration.PublishedId && older.Policy!.Estimator!.PriorSd == 1.6 && !older.EstimatorCurrent,
                    "A version with older estimator settings was not reported as outdated.");
                var current = await new PublishPlacementPolicyHandler(db, actor).Handle(new(policy, older.PublishedId), default);
                Require(current.PublishedId != older.PublishedId && current.EstimatorCurrent && current.Policy!.Estimator == PlacementEstimatorSettings.Default &&
                        current.Policy.Estimator.PriorSd == 2.0,
                    "Publishing again did not apply the current estimator settings.");
                configuration = current;
            }
            await using (var db = Open()) await new ActivatePlacementHandler(db, actor).Handle(new(configuration.PublishedId!.Value), default);

            // ---- helpers to take a test
            ApplicationDbContext Counted() => OpenCounted();
            // Speeds answers up as the API does (prepares the next group, remembers the open block, writes in one batch). Its background work
            // uses separate contexts outside the counted flow: the student does not wait for it.
            PlacementAccelerator NewAccelerator(bool verify = false) => new(() => { var context = Open(); return (context, context); }) { VerifyMemory = verify };
            var previewer = NewAccelerator();
            _ = Trips;
            // What the client is shown, without identities or times (options in key order: their order on screen is shuffled per delivery).
            static string DescribeState(AdaptivePlacementState s) =>
                $"{s.Status}|{s.Revision}|{s.SubmittedItems}|{s.DeliveredItems}|{s.PerItem}|{s.Block?.SequenceNo}|{s.Block?.SkillCode}|{s.Block?.Passage}|" +
                $"{s.Block?.HasAudio}|{s.Block?.AudioGrantsUsed}|{s.Block?.AudioGrantsAllowed}|" +
                string.Join(";", s.Block?.Questions.Select(q => $"{q.Type}|{q.Prompt}|{string.Join(",", q.Options.OrderBy(o => o.OptionKey).Select(o => o.OptionKey + ":" + o.Content))}|" +
                    string.Join(",", q.SelectedKeys)) ?? []);
            // JSON with keys sorted, numbers in one form, and the given keys (identities, times) left out.
            static string Canon(string? json, params string[] drop)
            {
                if (json is null) return "null";
                System.Text.Json.Nodes.JsonNode? Sort(System.Text.Json.Nodes.JsonNode? node) => node switch
                {
                    System.Text.Json.Nodes.JsonObject o => new System.Text.Json.Nodes.JsonObject(o.Where(p => !drop.Contains(p.Key, StringComparer.OrdinalIgnoreCase))
                        .OrderBy(p => p.Key, StringComparer.Ordinal).Select(p => KeyValuePair.Create(p.Key, Sort(p.Value?.DeepClone())))),
                    System.Text.Json.Nodes.JsonArray a => new System.Text.Json.Nodes.JsonArray(a.Select(x => Sort(x?.DeepClone())).ToArray()),
                    System.Text.Json.Nodes.JsonValue v when v.TryGetValue<JsonElement>(out var e) && e.ValueKind == JsonValueKind.Number && e.TryGetDecimal(out var d) =>
                        System.Text.Json.Nodes.JsonValue.Create(d / 1.0000000000000000000000000000m),
                    _ => node?.DeepClone()
                };
                return Sort(System.Text.Json.Nodes.JsonNode.Parse(json))?.ToJsonString() ?? "null";
            }
            // Everything a finished test left in the database, keyed by block and question number instead of identities, times left out.
            async Task<string> DumpAsync(long attemptId, long studentId)
            {
                await using var db = Open();
                var lines = new List<string>();
                var attempt = await db.AssessmentAttempts.AsNoTracking().SingleAsync(x => x.Id == attemptId);
                lines.Add($"attempt|{attempt.Status}|{attempt.TotalScore}|{attempt.MaxScore}|{attempt.Percent}|{attempt.SubmittedAt is not null}");
                var snapshot = await db.AttemptDeliverySnapshots.AsNoTracking().SingleAsync(x => x.AttemptId == attemptId);
                lines.Add($"snapshot|{snapshot.ProgressRevision}|{snapshot.AlgorithmVersion}|{Canon(snapshot.PolicySnapshotJson)}");
                var blocks = await db.DeliveryBlocks.AsNoTracking().Where(x => x.AssessmentAttemptId == attemptId).OrderBy(x => x.SequenceNo).ToListAsync();
                var blockNo = blocks.ToDictionary(x => x.Id, x => x.SequenceNo);
                lines.AddRange(blocks.Select(b => $"block|{b.SequenceNo}|{b.QuestionSetVersionId}|{b.Status}|{b.Revision}|{b.IdempotencyKey}|{Canon(b.PolicySnapshotJson)}|" +
                    $"{b.DeliveredAt is not null}|{b.ActivityStepId}|{b.PlanStepId}|{b.StudySessionId}"));
                var blockIds = blocks.Select(x => x.Id).ToArray();
                var items = await db.DeliveryItems.AsNoTracking().Where(i => blockIds.Contains(i.BlockId)).ToListAsync();
                var itemNo = items.ToDictionary(i => i.Id, i => $"{blockNo[i.BlockId]}.{i.SequenceNo}");
                lines.AddRange(items.Select(i => $"item|{itemNo[i.Id]}|{i.QuestionVersionId}|{i.MaxPointsSnapshot}|" +
                    $"{string.Join(",", JsonSerializer.Deserialize<string[]>(i.OptionOrderJson)!.Order(StringComparer.Ordinal))}|{Canon(i.SelectionReasonJson)}"));
                var itemIds = items.Select(i => i.Id).ToArray();
                lines.AddRange((await db.PlacementItemPresentations.AsNoTracking().Where(p => itemIds.Contains(p.DeliveryItemId)).ToListAsync())
                    .Select(p => $"shown|{itemNo[p.DeliveryItemId]}|{Canon(p.AbilitySnapshotJson)}"));
                var responses = await db.DeliveryResponses.AsNoTracking().Where(x => itemIds.Contains(x.DeliveryItemId)).ToListAsync();
                var responseNo = responses.ToDictionary(x => x.Id, x => itemNo[x.DeliveryItemId]);
                lines.AddRange(responses.Select(x => $"response|{itemNo[x.DeliveryItemId]}|{x.QuestionVersionId}|{Canon(x.ResponsePayloadJson)}|{Canon(x.AssistanceFlagsJson)}|{x.ElapsedMilliseconds}"));
                var responseIds = responses.Select(x => x.Id).ToArray();
                lines.AddRange((await db.ResponseSelectedOptions.AsNoTracking().Where(x => responseIds.Contains(x.ResponseId)).ToListAsync())
                    .Select(x => $"chose|{responseNo[x.ResponseId]}|{x.QuestionVersionId}|{x.OptionKey}"));
                lines.AddRange((await db.ResponseEvaluations.AsNoTracking().Where(x => responseIds.Contains(x.ResponseId)).ToListAsync())
                    .Select(x => $"grade|{responseNo[x.ResponseId]}|{x.State}|{x.EvaluatorKind}|{x.GradingPolicyVersion}|{x.EarnedPoints}|{x.MaxPoints}|{Canon(x.FeedbackJson)}|" +
                        $"{x.IsCurrent}|{x.RevisionNumber}|{x.SupersedesId}|{x.EvaluatedBy}"));
                lines.AddRange((await db.DeliveryResponseDrafts.AsNoTracking().Where(x => itemIds.Contains(x.DeliveryItemId)).ToListAsync())
                    .Select(x => $"draft|{itemNo[x.DeliveryItemId]}|{Canon(x.ResponseJson)}|{x.Revision}"));
                lines.AddRange((await db.StudentContentExposures.AsNoTracking().Where(x => x.StudentId == studentId).ToListAsync())
                    .Select(x => $"seen|{blockNo.GetValueOrDefault(x.BlockId, -1)}|{x.QuestionFamilyId}|{x.StimulusId}|{x.DeliveredAt == blocks.SingleOrDefault(b => b.Id == x.BlockId)?.DeliveredAt}"));
                lines.AddRange((await db.ResultEstimates.AsNoTracking().Where(x => x.AttemptId == attemptId).ToListAsync())
                    .Select(x => $"result|{x.MethodVersion}|{x.EstimationStatus}|{x.EstimatedCefr}|{x.EarnedPoints}|{x.MaxPoints}|{x.RevisionNumber}|{x.IsCurrent}|" +
                        $"{Canon(x.EstimatedScopeJson)}|{Canon(x.EvidenceSummaryJson, "attemptId", "studentId", "completedAt")}"));
                lines.AddRange((await db.LearningEvidenceLedger.AsNoTracking().Where(x => x.StudentId == studentId).ToListAsync())
                    .Select(x => $"ledger|{x.Source}|{x.Skill}|{x.Finality}|{x.ScoreRatio}|{x.Weight}|{x.CefrBand}|{x.NeedsRecheck}|{x.DetailTag}"));
                return string.Join("\n", lines.Order(StringComparer.Ordinal));
            }
            var compared = 0;
            var offerChecks = 0;
            // compareFor: before each answer to the last question of a group, prepare what the lookahead would serve after a right and after a
            // wrong answer; after the answer (submitted the ordinary way, choosing on the spot) the group served must be the prepared one.
            async Task<AdaptivePlacementState> DriveAsync(Actor who, AdaptivePlacementState state, Func<PlacementBlock, string> pick, List<int>? costs = null,
                int? stopAfter = null, PlacementAccelerator? accelerator = null, long? compareFor = null, List<AdaptivePlacementState>? states = null,
                List<int>? entityCosts = null)
            {
                var answered = 0;
                while (state.Status == "Running")
                {
                    if (stopAfter is { } limit && answered >= limit) break;
                    var block = state.Block!;
                    Require(block.Questions.Count == 1 && state.DeliveredItems <= policy.MaximumItems, "A running test exposed a future question or went past the maximum.");
                    var answers = block.Questions.Select(q => new PlacementAnswer(q.ItemId, [pick(block)])).ToArray();
                    var itemId = block.Questions[0].ItemId;
                    var preview = compareFor is long student ? await previewer.PreviewAsync(state.AttemptId, student, block.Id, itemId) : null;
                    if (compareFor is long learner)
                        // The bank, read the current way (each set checked once, grouped in the database) and the earlier way, must agree, with and
                        // without the open block counted as seen.
                        foreach (var pending in new long?[] { null, block.Id })
                        {
                            var difference = await previewer.CheckOffersAsync(state.AttemptId, learner, pending);
                            Require(difference is null, $"Attempt {state.AttemptId}, block {block.Id}, pending {pending}: the bank was read differently.\n{difference}");
                            offerChecks++;
                        }
                    // A student reads the question before answering; the preparation has finished by then.
                    if (accelerator is not null) await accelerator.WhenIdleAsync();
                    rounds.Reset();
                    Counting.Value = rounds;
                    try
                    {
                        await using var db = Counted();
                        state = await new SubmitAdaptivePlacementBlockHandler(db, who, null, accelerator).Handle(new(state.AttemptId, block.Id, state.Revision, answers), default);
                    }
                    finally { Counting.Value = null; }
                    costs?.Add(rounds.Wire);
                    entityCosts?.Add(rounds.Total);
                    states?.Add(state);
                    answered += answers.Length;
                    if (preview is null) continue;
                    await using (var db = Open())
                    {
                        var earned = await db.ResponseEvaluations.Where(e => e.IsCurrent && db.DeliveryResponses.Any(x => x.Id == e.ResponseId && x.DeliveryItemId == itemId))
                            .Select(e => e.EarnedPoints).SingleAsync();
                        var points = await db.DeliveryItems.Where(i => i.Id == itemId).Select(i => i.MaxPointsSnapshot).SingleAsync();
                        var right = earned == points;
                        var (expected, stops) = right ? (preview.IfCorrectSetId, preview.IfCorrectStops) : (preview.IfWrongSetId, preview.IfWrongStops);
                        if (state.Status == "Running")
                        {
                            var served = await db.DeliveryBlocks.Where(b => b.Id == state.Block!.Id).Select(b => b.QuestionSetVersionId).SingleAsync();
                            Require(!stops && served == expected,
                                $"Attempt {state.AttemptId}: after a {(right ? "right" : "wrong")} answer the group served was {served}, the prepared one {expected?.ToString() ?? (stops ? "a stop" : "nothing")}.");
                            compared++;
                        }
                        else Require(stops || expected is null, $"Attempt {state.AttemptId}: the test ended, but a group ({expected}) had been prepared.");
                    }
                }
                return state;
            }
            async Task<AdaptivePlacementState> StartAsync(Actor who) { await using var db = Open(); return await new StartAdaptivePlacementHandler(db, who).Handle(new(), default); }
            async Task<AdaptivePlacementResult> ResultAsync(Actor who, long attemptId) { await using var db = Open(); return await new GetAdaptivePlacementResultHandler(db, who).Handle(new(attemptId), default); }
            async Task OpenRetakeAsync()
            {
                var wait = AdaptivePlacementPolicy.RetakeCooldown;
                if (wait <= TimeSpan.Zero) return;
                await using var db = Open();
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE result_estimates DISABLE TRIGGER USER");
                await db.Database.ExecuteSqlRawAsync($"UPDATE result_estimates SET created_at = created_at - interval '{(int)Math.Ceiling(wait.TotalDays) + 1} days'");
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE result_estimates ENABLE TRIGGER USER");
            }
            // Lets the time of a test run out. The identity guard on attempts refuses a changed start time, so on this disposable database
            // that one trigger is switched off for the update and back on.
            async Task AgeAsync(long attemptId)
            {
                await using var db = Open();
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE assessment_attempts DISABLE TRIGGER adaptive_attempt_identity_guard");
                await db.Database.ExecuteSqlAsync($"UPDATE assessment_attempts SET started_at = started_at - interval '2 hours' WHERE attempt_id = {attemptId}");
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE assessment_attempts ENABLE TRIGGER adaptive_attempt_identity_guard");
            }
            string Describe(AdaptivePlacementResult r) =>
                $"{r.EstimatedCefr ?? "none"} ({r.EstimationStatus}, {r.CompletionReason}, spread {r.SkillSpread}) in {r.Skills.Sum(x => x.Count)} answers: " +
                string.Join(", ", r.Skills.Select(x => $"{x.SkillCode} {x.SupportedQuestionLevel ?? "-"} n={x.Count} mean={x.PosteriorMean:F2} sd={x.PosteriorSd:F2}"));

            // ---- 5. A strong learner: every answer right. The level must follow, and the test must stop early.
            var strong = new Actor(strongId);
            var strongCosts = new List<int>();
            // Starting a test is also something a student waits for: count what it asks of the database.
            var strongLookahead = NewAccelerator();
            rounds.Reset();
            AdaptivePlacementState firstState;
            Counting.Value = rounds;
            try { await using var db = Counted(); firstState = await new StartAdaptivePlacementHandler(db, strong, null, strongLookahead).Handle(new(), default); }
            finally { Counting.Value = null; }
            var startCost = rounds.Wire;
            Console.WriteLine($"MEASURE: placement v3, starting a test (first question included): {startCost} round trips");
            Require(startCost <= 26, $"Starting a test costs {startCost} round trips; the budget is 26.");
            var strongState = await DriveAsync(strong, firstState, _ => "A", strongCosts, accelerator: strongLookahead);
            var (prepared, onTheSpot) = strongLookahead.Usage;
            Console.WriteLine($"MEASURE: placement v3, next group prepared in advance for {prepared} answers, chosen on the spot for {onTheSpot}");
            Require(prepared > 0 && onTheSpot == 0, $"With time to prepare, every new group should come prepared: {prepared} prepared, {onTheSpot} chosen on the spot.");
            var strongResult = await ResultAsync(strong, strongState.AttemptId);
            Console.WriteLine("V3 strong learner: " + Describe(strongResult));
            Require(strongResult.MethodVersion == AdaptivePlacementPolicy.AlgorithmV3, "The strong learner did not take a v3 test.");
            Require(RankOf(strongResult.EstimatedCefr) >= RankOf("C1"), "A learner who answered everything right was placed at " + strongResult.EstimatedCefr + ": " + Describe(strongResult));
            var strongAnswered = strongResult.Skills.Sum(x => x.Count);
            Require(strongAnswered >= 24 && strongAnswered < 40 && strongResult.Skills.All(x => x.Count >= 8 && x.PosteriorSd is <= 0.55),
                "The strong learner's test did not stop early on a sure estimate: " + Describe(strongResult));
            await using (var db = Open())
            {
                var rows = await db.LearningEvidenceLedger.AsNoTracking().Where(e => e.StudentId == strongId).OrderBy(e => e.Skill).ToArrayAsync();
                Require(rows.Length == 3 && rows.All(e => e.Source == "Placement" && e.Finality == "Final" && e.Weight == 1.0m && !e.NeedsRecheck &&
                    e.CefrBand == strongResult.Skills.Single(x => x.SkillCode == e.Skill).SupportedQuestionLevel),
                    "The strong learner's skills were not recorded as final measurements with their levels.");
                // Learning companion, step 3: the AI context carries the level of each skill, read from the state the ledger built.
                var aiContext = await new GetStudentAiContextQueryHandler(db, strong, new Clock()).Handle(new(), default);
                var skillLevels = aiContext.SkillLevels ?? throw new InvalidOperationException("The AI context had no skill levels after a finished placement.");
                Require(skillLevels.Count == 7 && rows.All(r => skillLevels.Single(l => l.Skill == r.Skill) is { } l && l.Level == r.CefrBand && l.Source == "Placement" && l.MeasuredAt is not null),
                    "The AI context's levels did not match the ledger rows of the finished placement.");
                Require(skillLevels.Where(l => rows.All(r => r.Skill != l.Skill)).All(l => l.Level is null && l.Status == "NoData"),
                    "A skill that nothing measured was given a level.");
                Require(aiContext.EffectiveCefrLevel == "A1" && aiContext.EffectiveCourseLevel == "Beginner",
                    "Writing the skill state changed the fields the speaking features read.");
                // What a practice prompt would say for this learner.
                var grammarBand = rows.Single(r => r.Skill == "Grammar").CefrBand;
                Require(StudentLevelWording.PracticeLevelBlock(skillLevels, ["Grammar"]).Contains($"Grammar: {grammarBand} (question level, measured ", StringComparison.Ordinal),
                    "The practice prompt did not state the level measured for Grammar.");
                // Proficiency summary, PP3: the evidence pack reads this test's graded answers through the real SQL (joins, label lookup).
                var evidence = await Helix.Application.Features.ProficiencySummary.ProficiencyEvidenceReader.ReadAsync(db, strongId, DateTimeOffset.UtcNow, default);
                Require(evidence.Enough && evidence.Tests == 1 && evidence.AnswersRead == strongAnswered &&
                        evidence.Skills.Select(s => s.Skill).Order().SequenceEqual(rows.Select(r => r.Skill).Order()) &&
                        evidence.Bands.Sum(b => b.Correct) == evidence.Bands.Sum(b => b.Total) && evidence.Fingerprint.Length == 64,
                    $"The evidence pack did not match the finished test: {evidence.Tests} tests, {evidence.AnswersRead} answers read of {strongAnswered}.");
                Console.WriteLine($"V3 evidence pack: {evidence.AnswersRead} answers, {evidence.Bands.Count} question levels, {evidence.Topics.Count} topics.");
                await CheckProficiencySummaryAsync(Open, strong, strongId);
                var families = await db.StudentContentExposures.Where(e => e.StudentId == strongId && e.QuestionFamilyId != null).Select(e => e.QuestionFamilyId).Distinct().CountAsync();
                var exposureRows = await db.StudentContentExposures.CountAsync(e => e.StudentId == strongId);
                Require(families == strongAnswered, $"Exposure was not recorded once per answered question: {families} question families over {exposureRows} rows for {strongAnswered} answers.");
                var first = await (from i in db.DeliveryItems join b in db.DeliveryBlocks on i.BlockId equals b.Id
                    where b.AssessmentAttemptId == strongState.AttemptId orderby b.SequenceNo, i.SequenceNo select i.SelectionReasonJson).FirstAsync();
                using var reason = JsonDocument.Parse(first!);
                // The first question is the most informative one for the starting guess: at the starting level or next to it, never far from it.
                var asked = reason.RootElement.GetProperty("requestedLevel").GetString();
                Require(Math.Abs(RankOf(asked) - RankOf("A2")) <= 1 && reason.RootElement.GetProperty("method").GetString() == AdaptivePlacementPolicy.AlgorithmV3,
                    $"The first question was asked at {asked}, not near the starting level A2.");
                Console.WriteLine($"V3 first question of a new test: requested level {asked} (starting level A2).");
            }
            Console.WriteLine($"MEASURE: placement v3, one answer submitted: round trips per answer min {strongCosts.Min()}, average {strongCosts.Average():F1}, max {strongCosts.Max()} over {strongCosts.Count} answers (v2 baseline 54.3, v3 before the short answer path 51.3)");
            // What a student waits for after pressing Next is these round trips (savepoints included, a batch of statements counted once), so
            // they are budgeted. A v3 answer took 51.3 on average before the short answer path, about 21 with EF's savepoints, 10 to 14 with
            // them off and the next group prepared. With the open block remembered and the answer written in one batch (PlacementAccelerator)
            // it takes 6 whether or not a new group starts; the answer that ends the test (saving the result) takes the standard path and the
            // most. Do not let it grow back.
            Require(strongCosts.Average() <= 8, $"One v3 answer costs {strongCosts.Average():F1} round trips on average; the budget is 8.");
            Require(strongCosts.Min() <= 6, $"The cheapest v3 answer costs {strongCosts.Min()} round trips; the budget is 6.");
            Console.WriteLine("MEASURE: placement v3, round trips of each answer: " + string.Join(" ", strongCosts));

            // ---- 6. A weak learner: every answer wrong.
            var weak = new Actor(weakId);
            var weakState = await DriveAsync(weak, await StartAsync(weak), _ => "B", compareFor: weakId);
            var weakResult = await ResultAsync(weak, weakState.AttemptId);
            Console.WriteLine("V3 weak learner:   " + Describe(weakResult));
            Require(weakResult.Skills.Sum(x => x.Count) >= 24 && RankOf(weakResult.EstimatedCefr) <= RankOf("A1") && RankOf(weakResult.EstimatedCefr) >= 0,
                "A learner who answered everything wrong was not placed at the bottom: " + Describe(weakResult));

            // ---- 7. Skills far apart: Grammar and Reading right, Vocabulary wrong.
            var mixed = new Actor(mixedId);
            var mixedState = await DriveAsync(mixed, await StartAsync(mixed), b => b.SkillCode == "Vocabulary" ? "B" : "A", compareFor: mixedId);
            var mixedResult = await ResultAsync(mixed, mixedState.AttemptId);
            Console.WriteLine("V3 mixed learner:  " + Describe(mixedResult));
            var mixedLevels = mixedResult.Skills.ToDictionary(x => x.SkillCode, x => RankOf(x.SupportedQuestionLevel));
            Require(mixedLevels["Grammar"] - mixedLevels["Vocabulary"] >= 2 && mixedResult.SkillSpread >= 2,
                "Skills far apart did not show as far apart: " + Describe(mixedResult));

            // ---- 8. A guessing learner: the test must still end within its maximum, with a level or an honest 'not sure'.
            var guess = new Actor(guessId);
            var dice = new Random(20261118);
            var guessState = await DriveAsync(guess, await StartAsync(guess), _ => dice.Next(2) == 0 ? "A" : "B", compareFor: guessId);
            var guessResult = await ResultAsync(guess, guessState.AttemptId);
            Console.WriteLine("V3 guessing learner: " + Describe(guessResult));
            Require(guessResult.Skills.Sum(x => x.Count) is >= 24 and <= 40, "A guessing learner's test left the allowed size: " + Describe(guessResult));

            // ---- 9. Quitting does not burn the questions the student never answered.
            var quit = new Actor(quitId);
            var quitState = await DriveAsync(quit, await StartAsync(quit), _ => "A", stopAfter: 3);
            Require(quitState.Status == "Running" && quitState.Block is not null, "The quitting learner's test ended too early.");
            await using (var db = Open())
            {
                var cancelled = await new CancelAdaptivePlacementHandler(db, quit).Handle(new(quitState.AttemptId), default);
                Require(cancelled.Status == "Cancelled", "Quitting did not cancel the test.");
                var shown = await db.DeliveryItems.CountAsync(i => db.DeliveryBlocks.Any(b => b.Id == i.BlockId && b.AssessmentAttemptId == quitState.AttemptId));
                var exposed = await db.StudentContentExposures.Where(e => e.StudentId == quitId && e.QuestionFamilyId != null).Select(e => e.QuestionFamilyId).Distinct().CountAsync();
                Require(exposed == 3 && shown >= 4, $"Quitting burned a question the student never answered: {exposed} exposed, {shown} shown.");
                Require(!await db.ResultEstimates.AnyAsync(e => e.AttemptId == quitState.AttemptId) && !await db.LearningEvidenceLedger.AnyAsync(e => e.StudentId == quitId),
                    "A cancelled v3 test left a result or evidence.");
            }

            // ---- 10. A retake: a fresh attempt starts at the starting level again, and avoids what the student has seen.
            await OpenRetakeAsync();
            var retakeState = await StartAsync(strong);
            Require(retakeState.AttemptId != strongState.AttemptId, "The retake reused the finished attempt.");
            var retakeFinal = await DriveAsync(strong, retakeState, _ => "A", compareFor: strongId);
            // The lookahead must choose exactly what choosing on the spot chooses, for right and wrong answers, fresh and already-seen groups.
            Console.WriteLine($"V3 lookahead: {compared} new groups compared with choosing on the spot, all identical.");
            Console.WriteLine($"V3 bank read: {offerChecks} reads compared with the earlier per-set read, all identical.");
            Require(offerChecks >= 100, $"Only {offerChecks} bank reads were compared.");
            Require(compared >= 20, $"Only {compared} new groups were compared with the lookahead.");

            // ---- 10a. Twins. Two new students give the same answers; one takes the standard path, the other the fast path (memory checked
            // against the database at every use, next group prepared, one batched write). Everything the client sees and everything the
            // database holds afterwards must be the same, apart from identities and times.
            {
                var twinA = new Actor(twinAId);
                var twinB = new Actor(twinBId);
                var fast = NewAccelerator(verify: true);
                AdaptivePlacementState startA, startB;
                await using (var db = Open()) startA = await new StartAdaptivePlacementHandler(db, twinA).Handle(new(), default);
                await using (var db = Open()) startB = await new StartAdaptivePlacementHandler(db, twinB, null, fast).Handle(new(), default);
                var statesA = new List<AdaptivePlacementState> { startA };
                var statesB = new List<AdaptivePlacementState> { startB };
                var diceA = new Random(20261124);
                var diceB = new Random(20261124);
                var costsA = new List<int>();
                var entityA = new List<int>();
                var costsB = new List<int>();
                var endA = await DriveAsync(twinA, startA, _ => diceA.Next(3) == 0 ? "B" : "A", costsA, states: statesA, entityCosts: entityA);
                var endB = await DriveAsync(twinB, startB, _ => diceB.Next(3) == 0 ? "B" : "A", costsB, accelerator: fast, states: statesB);
                // The trip counter itself: on the standard path every trip is an EF command, so both ways of counting must agree.
                Require(costsA.SequenceEqual(entityA), $"The trip counter disagrees with EF's commands: {string.Join(" ", costsA)} against {string.Join(" ", entityA)}.");
                var seenA = statesA.Select(DescribeState).ToArray();
                var seenB = statesB.Select(DescribeState).ToArray();
                for (var i = 0; i < Math.Max(seenA.Length, seenB.Length); i++)
                    Require(i < seenA.Length && i < seenB.Length && seenA[i] == seenB[i],
                        $"Twin step {i}: the standard path showed\n{(i < seenA.Length ? seenA[i] : "nothing")}\nthe fast path showed\n{(i < seenB.Length ? seenB[i] : "nothing")}");
                var storedA = await DumpAsync(endA.AttemptId, twinAId);
                var storedB = await DumpAsync(endB.AttemptId, twinBId);
                var linesA = storedA.Split('\n');
                var linesB = storedB.Split('\n');
                var firstDifference = Enumerable.Range(0, Math.Max(linesA.Length, linesB.Length))
                    .FirstOrDefault(i => i >= linesA.Length || i >= linesB.Length || linesA[i] != linesB[i], -1);
                if (firstDifference >= 0)
                    Require(false, $"The twins' stored tests differ at line {firstDifference}:\n{(firstDifference < linesA.Length ? linesA[firstDifference] : "nothing")}\n" +
                        $"{(firstDifference < linesB.Length ? linesB[firstDifference] : "nothing")}");
                var (recalled, read) = fast.MemoryUsage;
                var (preparedTwin, chosenTwin) = fast.Usage;
                Console.WriteLine($"V3 twins: {statesA.Count - 1} answers, {linesA.Length} stored rows identical; fast path: open block remembered {recalled} times, read {read}, " +
                    $"next group prepared {preparedTwin} times, chosen on the spot {chosenTwin}");
                Console.WriteLine($"MEASURE: placement v3 twins, round trips of each answer: standard {string.Join(" ", costsA)}; fast, checking its memory against the database (two reads more than in use) {string.Join(" ", costsB)}");
                Require(recalled >= statesA.Count - 2 && read <= 1 && preparedTwin > 0 && chosenTwin == 0,
                    $"The fast path did not take its shortcuts: remembered {recalled}, read {read}, prepared {preparedTwin}, chosen on the spot {chosenTwin}.");
            }
            var retakeResult = await ResultAsync(strong, retakeFinal.AttemptId);
            Console.WriteLine("V3 strong retake:  " + Describe(retakeResult) + $", {retakeResult.RepeatedItems} repeated");
            Require(RankOf(retakeResult.EstimatedCefr) >= RankOf("C1"), "The retake lost the level: " + Describe(retakeResult));
            await using (var db = Open())
            {
                var first = await (from i in db.DeliveryItems join b in db.DeliveryBlocks on i.BlockId equals b.Id
                    where b.AssessmentAttemptId == retakeFinal.AttemptId orderby b.SequenceNo, i.SequenceNo select i.SelectionReasonJson).FirstAsync();
                using var reason = JsonDocument.Parse(first!);
                var asked = reason.RootElement.GetProperty("requestedLevel").GetString();
                Require(Math.Abs(RankOf(asked) - RankOf("A2")) <= 1 && !reason.RootElement.GetProperty("seenBefore").GetBoolean(),
                    $"The retake did not start near the starting level with a question the student had not seen (asked at {asked}).");
            }

            // ---- 10b. Time runs out. With enough answered the test is saved as a result from what was answered, and an answer handed in
            // after the time is not accepted; with too little answered it is cancelled, with no result and no evidence.
            var timedOut = new Actor(timeoutId);
            var timedOutDice = new Random(20261118); // the same answers as the guessing learner, who needed 37 to be sure: at 26 the test is still running
            var timedOutState = await DriveAsync(timedOut, await StartAsync(timedOut), _ => timedOutDice.Next(2) == 0 ? "A" : "B", stopAfter: 26);
            Require(timedOutState.Status == "Running" && timedOutState.Block is not null, "The test of the learner who runs out of time ended before the time did.");
            var onScreen = timedOutState.Block!.Questions[0].ItemId;
            await using (var db = Open())
                timedOutState = await new SaveAdaptivePlacementAnswersHandler(db, timedOut).Handle(new(timedOutState.AttemptId, timedOutState.Block!.Id, timedOutState.Revision, [new(onScreen, ["A"])]), default);
            await AgeAsync(timedOutState.AttemptId);
            await using (var db = Open())
                await new FinishAdaptivePlacementHandler(db, timedOut).Handle(new(timedOutState.AttemptId, timedOutState.Revision, timedOutState.Block!.Id, [new(onScreen, ["B"])]), default);
            var timedOutResult = await ResultAsync(timedOut, timedOutState.AttemptId);
            Console.WriteLine("V3 timed out with 27 answers: " + Describe(timedOutResult));
            Require(timedOutResult.MethodVersion == AdaptivePlacementPolicy.AlgorithmV3 && timedOutResult.Status == "Expired" && timedOutResult.CompletionReason == "TimeExpired" &&
                timedOutResult.Skills.Sum(x => x.Count) == 27 && timedOutResult.Skills.All(x => x.PosteriorSd is not null),
                "A test that ran out of time with enough answered was not saved as a v3 result from those answers: " + Describe(timedOutResult));
            await using (var db = Open())
            {
                var saved = await (from r in db.DeliveryResponses.AsNoTracking() where r.DeliveryItemId == onScreen select r.ResponsePayloadJson).SingleAsync();
                Require(saved.Contains("\"A\"") && !saved.Contains("\"B\""), "An answer handed in after the time ran out was accepted.");
                Require((await db.AssessmentAttempts.AsNoTracking().SingleAsync(a => a.Id == timedOutState.AttemptId)).Status == AttemptStatus.Expired, "The attempt was not marked as expired.");
                Require(await db.LearningEvidenceLedger.CountAsync(e => e.StudentId == timeoutId) == 3, "The result of a test that ran out of time was not written to the ledger.");
                var availability = await new GetAdaptivePlacementAvailabilityHandler(db, timedOut).Handle(new(), default);
                Require(availability.ResumeAttemptId is null && availability.LatestResultAttemptId == timedOutState.AttemptId, "A test that ran out of time was offered for resuming, or its result was hidden.");
            }
            var brief = new Actor(briefId);
            var briefState = await DriveAsync(brief, await StartAsync(brief), _ => "A", stopAfter: 3);
            Require(briefState.Status == "Running", "The test of the learner who answers too little ended early.");
            await AgeAsync(briefState.AttemptId);
            await using (var db = Open())
            {
                var availability = await new GetAdaptivePlacementAvailabilityHandler(db, brief).Handle(new(), default);
                Require(availability.ResumeAttemptId is null && availability.ResumeExpiresAt is null, "A test whose time ran out was offered for resuming.");
                Require((await db.AssessmentAttempts.AsNoTracking().SingleAsync(a => a.Id == briefState.AttemptId)).Status == AttemptStatus.Cancelled &&
                    !await db.ResultEstimates.AnyAsync(e => e.AttemptId == briefState.AttemptId) && !await db.LearningEvidenceLedger.AnyAsync(e => e.StudentId == briefId),
                    "A test that ran out of time with too little answered left a result or evidence instead of being cancelled.");
                var exposed = await db.StudentContentExposures.Where(e => e.StudentId == briefId && e.QuestionFamilyId != null).Select(e => e.QuestionFamilyId).Distinct().CountAsync();
                Require(exposed == 3, $"A cancelled test used up questions the student never answered: {exposed} exposed for 3 answers.");
            }

            // ---- 11. A test in progress when the algorithm is changed finishes under the one it started with; the way back to v2 works.
            var flight = new Actor(flightId);
            var flightState = await DriveAsync(flight, await StartAsync(flight), _ => "A", stopAfter: 2);
            PlacementConfiguration v2Configuration;
            await using (var db = Open()) v2Configuration = await new PublishPlacementPolicyHandler(db, actor).Handle(new(policy, configuration.PublishedId, AdaptivePlacementPolicy.Algorithm), default);
            Require(v2Configuration.Algorithm == AdaptivePlacementPolicy.Algorithm && v2Configuration.Policy!.Estimator is null && v2Configuration.PublishedId != configuration.PublishedId,
                "Publishing v2 again did not give a v2 version without estimator settings.");
            await using (var db = Open()) await new ActivatePlacementHandler(db, actor).Handle(new(v2Configuration.PublishedId!.Value), default);
            var flightDone = await DriveAsync(flight, flightState, _ => "A");
            var flightResult = await ResultAsync(flight, flightDone.AttemptId);
            Require(flightResult.MethodVersion == AdaptivePlacementPolicy.AlgorithmV3 && flightResult.Skills.All(x => x.PosteriorSd is not null),
                "A test in progress did not finish under the algorithm it started with.");
            var later = new Actor(laterId);
            var laterState = await DriveAsync(later, await StartAsync(later), _ => "A");
            var laterResult = await ResultAsync(later, laterState.AttemptId);
            Console.WriteLine("V2 after the way back: " + Describe(laterResult));
            Require(laterResult.MethodVersion == AdaptivePlacementPolicy.Algorithm && laterResult.Skills.All(x => x.PosteriorSd is null),
                "A test started after publishing v2 did not run under v2.");

            // ---- 11b. The other direction: a test running under v2 when v3 is published finishes under v2, and a test started after that runs v3.
            var flight2 = new Actor(flight2Id);
            var flight2State = await DriveAsync(flight2, await StartAsync(flight2), _ => "A", stopAfter: 2);
            await using (var db = Open())
                Require((await db.AttemptDeliverySnapshots.AsNoTracking().SingleAsync(s => s.AttemptId == flight2State.AttemptId)).AlgorithmVersion == AdaptivePlacementPolicy.Algorithm,
                    "The test that was meant to be running under v2 does not run under v2.");
            PlacementConfiguration again;
            await using (var db = Open()) again = await new PublishPlacementPolicyHandler(db, actor).Handle(new(policy, v2Configuration.PublishedId), default);
            Require(again.Algorithm == AdaptivePlacementPolicy.AlgorithmV3, "Publishing without an algorithm after v2 did not return to v3.");
            await using (var db = Open()) await new ActivatePlacementHandler(db, actor).Handle(new(again.PublishedId!.Value), default);
            var flight2Done = await DriveAsync(flight2, flight2State, _ => "A");
            var flight2Result = await ResultAsync(flight2, flight2Done.AttemptId);
            Console.WriteLine("V2 test finished after v3 was published: " + Describe(flight2Result));
            Require(flight2Result.MethodVersion == AdaptivePlacementPolicy.Algorithm && flight2Result.Skills.All(x => x.PosteriorSd is null) && flight2Result.SkillSpread is null,
                "A v2 test in progress when v3 was published did not finish under v2.");
            var fresh3 = new Actor(fresh3Id);
            var fresh3State = await StartAsync(fresh3);
            await using (var db = Open())
                Require((await db.AttemptDeliverySnapshots.AsNoTracking().SingleAsync(s => s.AttemptId == fresh3State.AttemptId)).AlgorithmVersion == AdaptivePlacementPolicy.AlgorithmV3,
                    "A test started after v3 was published does not run under v3.");

            // ---- 12. The guard still turns away an algorithm it does not know.
            // The snapshot of an attempt copies its algorithm from the published policy, so an unknown one can only be planted. On this disposable
            // database the snapshot trigger is switched off for the plant, then back on; the guard on presentations must still turn it away.
            await using (var db = Open())
            {
                var student9 = new User { FullName = "Unknown algorithm", Email = "v3-unknown@example.test", Role = UserRole.Student, Status = UserStatus.Active };
                db.Users.Add(student9);
                await db.SaveChangesAsync();
                var published = await db.PlacementBlueprintVersions.AsNoTracking().SingleAsync(p => p.Status == "Published");
                var assessmentId = await db.AssessmentDeliveryConfigs.AsNoTracking().Where(c => c.BlueprintVersionId == published.Id).Select(c => c.AssessmentId).SingleAsync();
                var attempt = new AssessmentAttempt { AssessmentId = assessmentId, StudentId = student9.Id, StartedAt = DateTimeOffset.UtcNow };
                db.AssessmentAttempts.Add(attempt);
                await db.SaveChangesAsync();
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE attempt_delivery_snapshots DISABLE TRIGGER USER");
                db.AttemptDeliverySnapshots.Add(new() { AttemptId = attempt.Id, BlueprintVersionId = published.Id, AlgorithmVersion = "adaptive-placement-rule-v9", PolicySnapshotJson = AdaptivePlacementPolicy.Write(new { schemaVersion = 3 }) });
                await db.SaveChangesAsync();
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE attempt_delivery_snapshots ENABLE TRIGGER USER");
                var sample = await db.DeliveryBlocks.AsNoTracking().Where(b => b.AssessmentAttemptId == strongState.AttemptId).OrderBy(b => b.SequenceNo).FirstAsync();
                var sampleItem = await db.DeliveryItems.AsNoTracking().FirstAsync(i => i.BlockId == sample.Id);
                var block = new DeliveryBlock { AssessmentAttemptId = attempt.Id, SequenceNo = 1, QuestionSetVersionId = sample.QuestionSetVersionId, IdempotencyKey = "unknown-algorithm", PolicySnapshotJson = "{}" };
                db.DeliveryBlocks.Add(block);
                await db.SaveChangesAsync();
                var item = new DeliveryItem { BlockId = block.Id, QuestionVersionId = sampleItem.QuestionVersionId, SequenceNo = 1, MaxPointsSnapshot = sampleItem.MaxPointsSnapshot, OptionOrderJson = sampleItem.OptionOrderJson };
                db.DeliveryItems.Add(item);
                await db.SaveChangesAsync();
                block.Status = "Delivered";
                await db.SaveChangesAsync();
                db.PlacementItemPresentations.Add(new() { DeliveryItemId = item.Id, AbilitySnapshotJson = "{}" });
                try
                {
                    await db.SaveChangesAsync();
                    throw new InvalidOperationException("The guard accepted a presentation of an algorithm it does not know.");
                }
                catch (DbUpdateException e) when (e.ToString().Contains("DELIVERY_PRESENTATION_SCOPE", StringComparison.Ordinal)) { }
            }
            Console.WriteLine("PASS: adaptive Placement v3 on PostgreSQL: v3 refused before its migration and the guard then accepts v2 and v3 only; v3 is the default publication with v2 as the way back; strong learners reach their level and stop early, weak learners sit at the bottom, far-apart skills show as far apart, guessing stays within the maximum; quitting burns no unanswered question; retakes start at the starting level with unseen questions; a test that runs out of time is saved from what was answered (a late answer is refused) or cancelled when too little was answered; a test in progress keeps its own algorithm in both directions (v3 then v2, v2 then v3). Cost per answer is printed above.");
        }
        finally { await new NpgsqlCommand($"DROP DATABASE \"{name}\" WITH (FORCE)", admin).ExecuteNonQueryAsync(); }
    }
}
