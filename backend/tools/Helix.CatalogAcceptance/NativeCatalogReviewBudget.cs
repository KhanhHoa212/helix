using System.Data.Common;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Application.Features.QuestionCatalog.Queries;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Helix.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Npgsql;

/// <summary>
/// How much the database is asked when a coordinator saves, checks and approves questions made from a document.
/// Against the remote database every statement and every transaction is a round trip of roughly 80 ms, so the number of
/// them, not the work in each, is what makes these screens slow. This scenario counts them and holds each operation to a
/// budget, so a change that makes approving chatty again fails here instead of showing up as a slow screen.
/// </summary>
internal static class NativeCatalogReviewBudget
{
    private const int Questions = 6;
    private const int ReadingSets = 6, QuestionsPerSet = 5; // about thirty reading questions, the size of a real run

    // Upper bounds, in round trips (statements plus two per transaction), for the operations below. They were set to the
    // baseline measured on 2026-11-18, before any optimisation: save 111, check 28, approve one 21, read one 9. Each
    // optimisation lowers its bound next to the measurement that justifies it, never raises one.
    private const int SaveBatchBudget = 55;
    private const int CheckBatchBudget = 28;
    private const int ApproveOneBudget = 20;
    private const int GetOneBudget = 9;
    // Reading sets (a passage with five questions each), measured the first time they were added.
    private const int SaveSetsBudget = 106;
    private const int ApproveSetOneBudget = 22;
    private const int ApproveSetsBatchBudget = 42;
    private const int ApproveBatchBudget = 32; // six questions in one request, measured 2026-11-18 (120 one at a time)

    private sealed class Counter
    {
        public int Statements { get; set; }
        public int Transactions { get; set; }
        public int RoundTrips => Statements + 2 * Transactions; // each transaction is a BEGIN and a COMMIT of its own
        public List<string>? Trace { get; set; } // statement texts of the current measurement, when HELIX_TRACE_SQL names its operation
        public void Reset() { Statements = 0; Transactions = 0; Trace = null; }
    }

    private sealed class StatementCounter(Counter counter) : DbCommandInterceptor
    {
        public override InterceptionResult<DbDataReader> ReaderExecuting(DbCommand c, CommandEventData e, InterceptionResult<DbDataReader> r) { counter.Statements++; counter.Trace?.Add(c.CommandText); return r; }
        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand c, CommandEventData e, InterceptionResult<DbDataReader> r, CancellationToken ct = default) { counter.Statements++; counter.Trace?.Add(c.CommandText); return new(r); }
        public override InterceptionResult<int> NonQueryExecuting(DbCommand c, CommandEventData e, InterceptionResult<int> r) { counter.Statements++; counter.Trace?.Add(c.CommandText); return r; }
        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand c, CommandEventData e, InterceptionResult<int> r, CancellationToken ct = default) { counter.Statements++; counter.Trace?.Add(c.CommandText); return new(r); }
        public override InterceptionResult<object> ScalarExecuting(DbCommand c, CommandEventData e, InterceptionResult<object> r) { counter.Statements++; counter.Trace?.Add(c.CommandText); return r; }
        public override ValueTask<InterceptionResult<object>> ScalarExecutingAsync(DbCommand c, CommandEventData e, InterceptionResult<object> r, CancellationToken ct = default) { counter.Statements++; counter.Trace?.Add(c.CommandText); return new(r); }
    }

    private sealed class TransactionCounter(Counter counter) : DbTransactionInterceptor
    {
        public override ValueTask<InterceptionResult<DbTransaction>> TransactionStartingAsync(DbConnection c, TransactionStartingEventData e, InterceptionResult<DbTransaction> r, CancellationToken ct = default) { counter.Transactions++; return new(r); }
        public override InterceptionResult<DbTransaction> TransactionStarting(DbConnection c, TransactionStartingEventData e, InterceptionResult<DbTransaction> r) { counter.Transactions++; return r; }
    }

    // One proposal per question, each with the prompt the caller chooses (distinct prompts are never duplicates of each other).
    private sealed class Generator(Func<int, string> prompt, int count) : ICatalogQuestionGenerator
    {
        public Task<CatalogGenerationResult> GenerateAsync(CatalogGenerationRequest r, CancellationToken ct)
        {
            var skill = r.Lookups.Skills.Single(s => s.SkillCode == "Grammar");
            var proposals = Enumerable.Range(1, count).Select(n =>
            {
                var question = new CatalogQuestionInput { SkillAreaId = skill.SkillAreaId, SkillCode = "Grammar", TargetCefr = "A2",
                    Prompt = prompt(n), DetailLabel = "Present continuous",
                    Options = [new("A", "is studying", 0, true), new("B", "study", 1, false)],
                    Explanation = new("Today describes a temporary action.") };
                return new CatalogGeneratedProposal($"p{n}", "question", question, null,
                    [new(r.Sources[0].SegmentId, "The present continuous describes temporary actions.")], []);
            }).ToArray();
            return Task.FromResult(new CatalogGenerationResult("synthetic", "review-budget", proposals, false));
        }
    }

    internal static string Passage(int number) => $"Library number {number} opens early on weekdays and closes late on weekends.";

    // Reading proposals: one passage with several questions each. Passages are lines of the uploaded document, so each quote is real.
    private sealed class ReadingGenerator(string label, int sets, int perSet) : ICatalogQuestionGenerator
    {
        public Task<CatalogGenerationResult> GenerateAsync(CatalogGenerationRequest r, CancellationToken ct)
        {
            var skill = r.Lookups.Skills.Single(s => s.SkillCode == "Reading");
            var proposals = Enumerable.Range(1, sets).Select(setNumber =>
            {
                var questions = Enumerable.Range(1, perSet).Select(n => new CatalogQuestionInput
                {
                    BankType = BankType.Placement, SkillAreaId = skill.SkillAreaId, SkillCode = "Reading", TargetCefr = "A2",
                    Prompt = $"{label} set {setNumber} question {n}: when does library number {setNumber} open on weekdays, case {n}?",
                    Options = [new("A", "Early.", 0, true), new("B", "Late.", 1, false)],
                    Explanation = new("The passage says the library opens early on weekdays.")
                }).ToArray();
                var set = new CatalogSetInput
                {
                    BankType = BankType.Placement, SkillCode = "Reading", SkillAreaId = skill.SkillAreaId,
                    Title = $"{label} library passage {setNumber}",
                    Stimulus = new("Reading", $"{label} library {setNumber}", Passage(setNumber), null, null, null, 0),
                    Questions = questions
                };
                return new CatalogGeneratedProposal($"p{setNumber}", "questionSet", null, set,
                    [new(r.Sources[0].SegmentId, Passage(setNumber))], []);
            }).ToArray();
            return Task.FromResult(new CatalogGenerationResult("synthetic", "review-budget", proposals, false));
        }
    }

    private static void Require(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }

    private static void Within(string operation, int actual, int budget) =>
        Require(actual <= budget, $"{operation} now asks the database {actual} times; the budget is {budget}.");

    internal static async Task RunAsync(NpgsqlConnection admin)
    {
        var directory = Convert.ToString(await new NpgsqlCommand("SHOW data_directory", admin).ExecuteScalarAsync())!.Replace('\\', '/');
        Require(directory.EndsWith("/helix-catalog-v2-native/data", StringComparison.OrdinalIgnoreCase), "Refusing a non-test cluster.");
        var name = "helix_review_budget_" + Guid.NewGuid().ToString("N");
        await new NpgsqlCommand($"CREATE DATABASE \"{name}\"", admin).ExecuteNonQueryAsync();
        var cs = new NpgsqlConnectionStringBuilder(admin.ConnectionString) { Database = name }.ConnectionString;
        var counter = new Counter();
        ApplicationDbContext Open() => new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(cs)
            .AddInterceptors(new StatementCounter(counter), new TransactionCounter(counter)).Options);
        var samples = new Dictionary<string, List<int>>();
        var detail = new Dictionary<string, string>();
        async Task<T> Measure<T>(string operation, Func<ApplicationDbContext, Task<T>> action)
        {
            await using var db = Open();
            counter.Reset();
            if (Environment.GetEnvironmentVariable("HELIX_TRACE_SQL") == operation) counter.Trace = [];
            var result = await action(db);
            if (counter.Trace is { } trace)
                File.WriteAllLines(Path.Combine(Path.GetTempPath(), $"helix-sql-{operation}.txt"),
                    trace.Select((t, i) => $"{i + 1,3}: {string.Join(' ', t.Split((char)10, StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))}"));
            if (!samples.TryGetValue(operation, out var list)) samples[operation] = list = [];
            list.Add(counter.RoundTrips);
            detail[operation] = $"{counter.Statements} statements + {counter.Transactions} transaction(s)";
            return result;
        }
        try
        {
            long coordinator;
            await using (var db = Open())
            {
                await db.Database.MigrateAsync();
                var user = new User { FullName = "Review budget coordinator", Email = "review-budget@example.test", Role = UserRole.Coordinator, Status = UserStatus.Active };
                db.Users.Add(user);
                foreach (var skill in AdaptivePlacementPolicy.Skills.Concat(AdaptivePlacementPolicy.DeferredSkills)) db.SkillAreas.Add(new() { Name = skill });
                await db.SaveChangesAsync();
                coordinator = user.Id;
                await new InitializeCatalogsHandler(db, new NativeCatalogDocumentAcceptance.Actor(coordinator)).Handle(new(), default);
            }
            var actor = new NativeCatalogDocumentAcceptance.Actor(coordinator);
            var storage = new NativeCatalogDocumentAcceptance.Storage(); var journal = new NativeCatalogDocumentAcceptance.Journal();
            var text = System.Text.Encoding.UTF8.GetBytes("The present continuous describes temporary actions.\nChoose the appropriate tense to describe an action happening today."
                + string.Concat(Enumerable.Range(1, ReadingSets).Select(n => "\n" + Passage(n))));
            CatalogDocumentDto source;
            await using (var db = Open())
                source = await new UploadCatalogDocumentHandler(db, actor, storage, journal, new CatalogDocumentReader(), storage)
                    .Handle(new(BankType.Placement, new MemoryStream(text), "budget.txt", text.Length), default);
            // Saves and checks a group of questions made from the uploaded document; the checks are returned by entry id.
            async Task<(IReadOnlyList<CatalogEntryDto> Entries, IReadOnlyDictionary<string, CatalogCheckDto> Checks)> Prepare(
                string operationSuffix, ICatalogQuestionGenerator generator, string skill, int count, int questionTarget,
                Func<int, CatalogQuestionInput, CatalogQuestionInput>? edit = null)
            {
                var settings = new CatalogDocumentSettings("GenerateQuestions", [source.Id], [skill], ["A2"], questionTarget, "", false, Guid.NewGuid().ToString("N"));
                CatalogDocumentJobDto job;
                await using (var db = Open()) job = await new StartCatalogDocumentJobHandler(db, actor).Handle(new(BankType.Placement, settings), default);
                await using (var db = Open()) job = await new RunCatalogDocumentJobHandler(db, actor, generator).Handle(new(BankType.Placement, job.Id), default);
                Require(job.Status == "Review" && job.Manifest.Proposals.Count == count, "The generated run did not produce the proposals to measure.");
                var items = job.Manifest.Proposals.Select(p => new CatalogProposalSaveItem(p.Proposal.Id,
                    edit is null || p.Proposal.Question is null ? p.Proposal.Question : edit(int.Parse(p.Proposal.Id[1..]), p.Proposal.Question), p.Proposal.Set)).ToArray();
                var saved = await Measure("save" + operationSuffix, db =>
                    new SaveCatalogDocumentProposalsBatchHandler(db, actor).Handle(new(BankType.Placement, job.Id, items), default));
                Require(saved.Count == count && saved.All(s => (s.Entry.Item?.ReviewStatus ?? s.Entry.Set!.ReviewStatus) == "Draft"), "The drafts were not saved as drafts.");
                var checks = await Measure("check" + operationSuffix, db =>
                    new CheckCatalogEntriesBatchHandler(db, actor, new NativeCatalogDocumentAcceptance.Reviewer())
                        .Handle(new(BankType.Placement, saved.Select(s => s.Entry.Id).ToArray()), default));
                Require(checks.Count == count && checks.Values.All(c => c.ExecutionStatus == "Succeeded"), "The checks did not all succeed.");
                return (saved.Select(s => s.Entry).ToArray(), checks);
            }

            // What the database holds for an approved standalone question and the set around it. Approving one at a time and
            // approving in a group must leave exactly the same shape behind.
            async Task<string> ShapeAsync(string entryId)
            {
                var id = long.Parse(entryId[2..]);
                await using var db = Open();
                var q = await db.QuestionContentVersions.AsNoTracking().SingleAsync(x => x.Id == id);
                var set = await db.QuestionSetItems.AsNoTracking().Where(i => i.QuestionVersionId == id).Select(i => i.SetVersion).SingleAsync();
                var qDecisions = await db.QuestionReviewDecisions.AsNoTracking().Where(d => d.QuestionVersionId == id).ToArrayAsync();
                var setDecisions = await db.QuestionSetReviewDecisions.AsNoTracking().Where(d => d.SetVersionId == set.Id).ToArrayAsync();
                return string.Join('|', q.ReviewStatus, q.EligibilityStatus, q.IsCurrentForSelection, q.SealedAt is not null, !string.IsNullOrEmpty(q.ContentHash),
                    set.ReviewStatus, set.EligibilityStatus, set.IsCurrentForSelection, set.SealedAt is not null, !string.IsNullOrEmpty(set.ContentHash),
                    qDecisions.Length, qDecisions.All(d => d.Decision == "Approved" && d.ContentHash == q.ContentHash),
                    setDecisions.Length, setDecisions.All(d => d.Decision == "Approved" && d.ContentHash == set.ContentHash));
            }

            // The same for an approved set: the set, each question in it, and the decisions recorded for each.
            async Task<string> SetShapeAsync(string entryId)
            {
                var id = long.Parse(entryId[4..]);
                await using var db = Open();
                var set = await db.QuestionSetVersions.AsNoTracking().SingleAsync(x => x.Id == id);
                var questionIds = await db.QuestionSetItems.AsNoTracking().Where(i => i.SetVersionId == id).Select(i => i.QuestionVersionId).ToArrayAsync();
                var questions = await db.QuestionContentVersions.AsNoTracking().Where(q => questionIds.Contains(q.Id)).ToArrayAsync();
                var qDecisions = await db.QuestionReviewDecisions.AsNoTracking().Where(d => questionIds.Contains(d.QuestionVersionId)).ToArrayAsync();
                var setDecisions = await db.QuestionSetReviewDecisions.AsNoTracking().Where(d => d.SetVersionId == id).ToArrayAsync();
                return string.Join('|', set.ReviewStatus, set.EligibilityStatus, set.IsCurrentForSelection, set.SealedAt is not null, !string.IsNullOrEmpty(set.ContentHash),
                    setDecisions.Length, setDecisions.All(d => d.Decision == "Approved" && d.ContentHash == set.ContentHash),
                    questions.Length,
                    questions.All(q => q.ReviewStatus == "Approved" && q.EligibilityStatus == "Eligible" && q.IsCurrentForSelection && q.SealedAt is not null && !string.IsNullOrEmpty(q.ContentHash)),
                    questions.All(q => qDecisions.Count(d => d.QuestionVersionId == q.Id) == 1
                        && qDecisions.Single(d => d.QuestionVersionId == q.Id) is { Decision: "Approved" } d && d.ContentHash == q.ContentHash));
            }

            var (singles, singleChecks) = await Prepare("", new Generator(n => $"Review budget {n}: today friend number {n} ____ at home.", Questions), "Grammar", Questions, Questions);
            var singleShapes = new List<string>();
            foreach (var entry in singles)
            {
                await Measure("approve", db => new ApproveCatalogEntryHandler(db, actor)
                    .Handle(new(BankType.Placement, entry.Id, entry.Item!.UpdatedAt, singleChecks[entry.Id].Id, null), default));
                var read = await Measure("read", db => new GetCatalogEntryHandler(db, actor)
                    .Handle(new(BankType.Placement, entry.Id), default));
                Require(read.Item!.ReviewStatus == "Approved", "An approved question did not read back as approved.");
                singleShapes.Add(await ShapeAsync(entry.Id));
            }
            Require(singleShapes.Distinct().Count() == 1 && singleShapes[0] == "Approved|Eligible|True|True|True|Approved|Eligible|True|True|True|1|True|1|True",
                $"Approving one question left an unexpected state: {singleShapes[0]}");

            // The same number of questions approved in one request, with their checks, must leave the same state.
            var (batch, batchChecks) = await Prepare("-batch", new Generator(n => $"Batch budget {n}: every neighbour number {n} ____ outside now.", Questions), "Grammar", Questions, Questions);
            var group = batch.Select(e => new CatalogApprovalItem(e.Id, e.Item!.UpdatedAt, batchChecks[e.Id].Id, null)).ToArray();
            var approved = await Measure("approve-batch", db => new ApproveCatalogEntriesBatchHandler(db, actor)
                .Handle(new(BankType.Placement, group), default));
            Require(approved.Count == Questions && approved.All(o => o.Entry?.Item?.ReviewStatus == "Approved" && o.ErrorCode is null),
                "Approving a group did not approve every question: " + string.Join("; ", approved.Select(o => $"{o.EntryId}={o.ErrorCode}")));
            foreach (var entry in batch)
                Require(await ShapeAsync(entry.Id) == singleShapes[0], "A question approved in a group does not look like one approved on its own.");

            // An entry that cannot be approved must not stop the others, and must stay a draft that can be approved later.
            var (mixed, mixedChecks) = await Prepare("-mixed", new Generator(n => $"Mixed budget {n}: a stranger number {n} ____ nearby now.", 3), "Grammar", 3, 3,
                (n, question) => n == 3 ? question with { Prompt = "Mixed budget 1: a stranger number 1 ____ nearby now." } : question); // the third is a copy of the first
            var mixedGroup = new[]
            {
                new CatalogApprovalItem(mixed[0].Id, mixed[0].Item!.UpdatedAt, mixedChecks[mixed[0].Id].Id, null),
                new CatalogApprovalItem(mixed[1].Id, mixed[1].Item!.UpdatedAt, mixedChecks[mixed[0].Id].Id, null), // another entry's check
                new CatalogApprovalItem(mixed[2].Id, mixed[2].Item!.UpdatedAt, mixedChecks[mixed[2].Id].Id, null)  // same wording as the first
            };
            var mixedOutcome = await Measure("approve-mixed", db => new ApproveCatalogEntriesBatchHandler(db, actor).Handle(new(BankType.Placement, mixedGroup), default));
            Require(mixedOutcome[0].Entry?.Item?.ReviewStatus == "Approved", "The valid entry in a mixed group was not approved.");
            Require(mixedOutcome[1].ErrorCode == "CATALOG_CHECK_STALE", $"A check that belongs to another entry was not refused ({mixedOutcome[1].ErrorCode}).");
            Require(mixedOutcome[2].ErrorCode == "CATALOG_REVIEW_BLOCKED", $"A copy of a question approved in the same group was not refused ({mixedOutcome[2].ErrorCode}).");
            Require(mixedOutcome[2].Blockers is { Count: > 0 } blockers && blockers.Any(b => b.Code.StartsWith("CATALOG_DUPLICATE", StringComparison.Ordinal)),
                $"A blocked entry must say what blocks it ({string.Join(",", mixedOutcome[2].Blockers?.Select(b => b.Code) ?? [])}).");
            await using (var db = Open())
            {
                var refused = await new GetCatalogEntryHandler(db, actor).Handle(new(BankType.Placement, mixed[1].Id), default);
                Require(refused.Item!.ReviewStatus == "Draft", "A refused entry did not stay a draft.");
            }
            await Measure("approve-later", db => new ApproveCatalogEntryHandler(db, actor)
                .Handle(new(BankType.Placement, mixed[1].Id, mixed[1].Item!.UpdatedAt, mixedChecks[mixed[1].Id].Id, null), default));
            try
            {
                await using var db = Open();
                await new ApproveCatalogEntryHandler(db, actor).Handle(new(BankType.Placement, mixed[2].Id, mixed[2].Item!.UpdatedAt, mixedChecks[mixed[2].Id].Id, null), default);
                Require(false, "Approving a copy of an approved question on its own was not refused.");
            }
            catch (Helix.Application.Common.Exceptions.ConflictException e) { Require(e.Code == "CATALOG_REVIEW_BLOCKED", $"Unexpected refusal {e.Code}."); }

            // Reading sets: a passage with several questions each, the shape of a real run of about thirty questions.
            var (setSingles, setSingleChecks) = await Prepare("-set", new ReadingGenerator("Single", ReadingSets, QuestionsPerSet), "Reading", ReadingSets, ReadingSets * QuestionsPerSet);
            var setShapes = new List<string>();
            foreach (var entry in setSingles)
            {
                await Measure("approve-set", db => new ApproveCatalogEntryHandler(db, actor)
                    .Handle(new(BankType.Placement, entry.Id, entry.Set!.UpdatedAt, setSingleChecks[entry.Id].Id, null), default));
                var read = await Measure("read-set", db => new GetCatalogEntryHandler(db, actor).Handle(new(BankType.Placement, entry.Id), default));
                Require(read.Set!.ReviewStatus == "Approved", "An approved set did not read back as approved.");
                setShapes.Add(await SetShapeAsync(entry.Id));
            }
            Require(setShapes.Distinct().Count() == 1 && setShapes[0] == $"Approved|Eligible|True|True|True|1|True|{QuestionsPerSet}|True|True",
                $"Approving one set left an unexpected state: {setShapes[0]}");
            var (setBatch, setBatchChecks) = await Prepare("-set-batch", new ReadingGenerator("Group", ReadingSets, QuestionsPerSet), "Reading", ReadingSets, ReadingSets * QuestionsPerSet);
            var setGroup = setBatch.Select(e => new CatalogApprovalItem(e.Id, e.Set!.UpdatedAt, setBatchChecks[e.Id].Id, null)).ToArray();
            var setsApproved = await Measure("approve-set-batch", db => new ApproveCatalogEntriesBatchHandler(db, actor).Handle(new(BankType.Placement, setGroup), default));
            Require(setsApproved.Count == ReadingSets && setsApproved.All(o => o.Entry?.Set?.ReviewStatus == "Approved" && o.ErrorCode is null),
                "Approving a group of sets did not approve every set: " + string.Join("; ", setsApproved.Select(o => $"{o.EntryId}={o.ErrorCode}")));
            foreach (var entry in setBatch)
                Require(await SetShapeAsync(entry.Id) == setShapes[0], "A set approved in a group does not look like one approved on its own.");

            // The first approval can include one-off work (schema probes), so the steady figure is the largest after it.
            int Steady(string operation) => samples[operation].Count > 1 ? samples[operation].Skip(1).Max() : samples[operation][0];
            Console.WriteLine($"MEASURE: database round trips (statements + 2 x transactions), {Questions} questions made from one document");
            Console.WriteLine($"MEASURE:   save {Questions} drafts in one request: {samples["save"][0]} ({detail["save"]})");
            Console.WriteLine($"MEASURE:   check {Questions} drafts in one request, AI excluded: {samples["check"][0]} ({detail["check"]})");
            Console.WriteLine($"MEASURE:   approve one question: {string.Join(", ", samples["approve"])} (steady {Steady("approve")})");
            Console.WriteLine($"MEASURE:   read one question: {string.Join(", ", samples["read"])} (steady {Steady("read")})");
            Console.WriteLine($"MEASURE:   approve {Questions} questions in one request: {samples["approve-batch"][0]} ({detail["approve-batch"]}) against {samples["approve"].Sum()} one at a time");
            Console.WriteLine($"MEASURE: reading, {ReadingSets} passages with {QuestionsPerSet} questions each ({ReadingSets * QuestionsPerSet} questions)");
            Console.WriteLine($"MEASURE:   save the {ReadingSets} sets in one request: {samples["save-set"][0]} ({detail["save-set"]})");
            Console.WriteLine($"MEASURE:   check the {ReadingSets} sets in one request, AI excluded: {samples["check-set"][0]} ({detail["check-set"]})");
            Console.WriteLine($"MEASURE:   approve one set: {string.Join(", ", samples["approve-set"])} (steady {Steady("approve-set")}); read it back: {Steady("read-set")}");
            Console.WriteLine($"MEASURE:   approve the {ReadingSets} sets in one request: {samples["approve-set-batch"][0]} ({detail["approve-set-batch"]}) against {samples["approve-set"].Sum() + samples["read-set"].Sum()} one at a time with a reload each");
            Within("Saving drafts in one request", samples["save"][0], SaveBatchBudget);
            Within("Saving reading sets in one request", samples["save-set"][0], SaveSetsBudget);
            Within("Approving one reading set", Steady("approve-set"), ApproveSetOneBudget);
            Within("Approving a group of reading sets in one request", samples["approve-set-batch"][0], ApproveSetsBatchBudget);
            Within("Checking drafts in one request", samples["check"][0], CheckBatchBudget);
            Within("Approving one question", Steady("approve"), ApproveOneBudget);
            Within("Reading one question", Steady("read"), GetOneBudget);
            Within("Approving a group of questions in one request", samples["approve-batch"][0], ApproveBatchBudget);
            Console.WriteLine("PASS: catalog review stays within its database round-trip budget (save, check, approve and read of questions made from a document).");
        }
        finally { await new NpgsqlCommand($"DROP DATABASE \"{name}\" WITH (FORCE)", admin).ExecuteNonQueryAsync(); }
    }
}
