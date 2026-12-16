using System.Data.Common;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.DailyPlan;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Application.Features.LearningCompanion.Snapshot;
using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.SelfStudy.Commands;
using Helix.Application.Features.SelfStudy.Queries;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

/// <summary>
/// Self-study on a real PostgreSQL database: unavailable before its migration, then the whole practice flow through the application
/// handlers (the queries really translate), one open session per skill under concurrent taps, one ledger row per finished session,
/// the table rules, and the lockdown of the tables that hold answer keys. It makes its own database and must run before any
/// scenario that reads self-study through the application, because the schema probe caches a positive answer.
/// </summary>
internal static class NativeSelfStudyAcceptance
{
    /// <summary>The round trip to the shared database that the timings assume (measured 80 to 120 ms).</summary>
    private static readonly int RoundTripMs = int.TryParse(Environment.GetEnvironmentVariable("HELIX_SIM_RTT_MS"), out var rtt) ? rtt : 85;

    private sealed class Counter
    {
        // Fields counted with Interlocked: the learning snapshot runs statements on several connections at once.
        private int _statements;
        private int _transactions;
        public int Statements { get => _statements; set => _statements = value; }
        public int Transactions { get => _transactions; set => _transactions = value; }
        public void CountStatement() => Interlocked.Increment(ref _statements);
        public void CountTransaction() => Interlocked.Increment(ref _transactions);
        /// <summary>Wait before every statement, BEGIN and COMMIT: the round trip to the remote database, which a local one does not have.</summary>
        public int DelayMs { get; set; }
        public Task Wait() => DelayMs > 0 ? Task.Delay(DelayMs) : Task.CompletedTask;
        /// <summary>When set, the text of every statement, so a measurement can say what it paid for.</summary>
        public List<string>? Log { get; set; }
        /// <summary>What a request costs against a remote database: each statement is a trip, and so are BEGIN and COMMIT.</summary>
        public int RoundTrips => Statements + 2 * Transactions;
    }

    private sealed class TransactionCounter(Counter counter) : DbTransactionInterceptor
    {
        public override async ValueTask<InterceptionResult<DbTransaction>> TransactionStartingAsync(DbConnection c, TransactionStartingEventData e, InterceptionResult<DbTransaction> r, CancellationToken ct = default)
        { counter.CountTransaction(); await counter.Wait(); return r; }
        public override async ValueTask<InterceptionResult> TransactionCommittingAsync(DbTransaction t, TransactionEventData e, InterceptionResult r, CancellationToken ct = default)
        { await counter.Wait(); return r; }
    }

    private sealed class StatementCounter(Counter counter) : DbCommandInterceptor
    {
        public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand c, CommandEventData e, InterceptionResult<DbDataReader> r, CancellationToken ct = default)
        { counter.CountStatement(); counter.Log?.Add(c.CommandText); await counter.Wait(); return r; }
        public override async ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand c, CommandEventData e, InterceptionResult<int> r, CancellationToken ct = default)
        { counter.CountStatement(); counter.Log?.Add(c.CommandText); await counter.Wait(); return r; }
        // How long the database took to answer, next to the statement it belongs to (the simulated trip is not in it).
        public override ValueTask<DbDataReader> ReaderExecutedAsync(DbCommand c, CommandExecutedEventData e, DbDataReader result, CancellationToken ct = default)
        {
            if (counter.Log is { Count: > 0 } log) log[^1] = $"[{e.Duration.TotalMilliseconds:F0} ms] " + log[^1];
            return ValueTask.FromResult(result);
        }
    }

    private static string Short(string sql)
    {
        var one = string.Join(' ', sql.Split(['\n', '\r', ' '], StringSplitOptions.RemoveEmptyEntries));
        return one.Length <= 160 ? one : one[..160] + "...";
    }

    private sealed class SignedIn(long id) : ICurrentUserService
    {
        public string? UserId => id.ToString();
        public string? Email => null;
        public bool IsAuthenticated => true;
        public string? IpAddress => null;
        public string? UserAgent => null;
    }

    private sealed class Clock : IDateTimeService { public DateTime UtcNow => DateTime.UtcNow; }

    internal static async Task RunAsync(NpgsqlConnection admin)
    {
        var name = "helix_self_study_acceptance_" + Guid.NewGuid().ToString("N");
        var madeRole = Convert.ToInt64(await Scalar(admin, "SELECT count(*) FROM pg_roles WHERE rolname='anon'")) == 0;
        if (madeRole) await Exec(admin, "CREATE ROLE anon NOLOGIN");
        await Exec(admin, "CREATE DATABASE \"" + name + "\"");
        var connection = new NpgsqlConnectionStringBuilder(admin.ConnectionString) { Database = name }.ConnectionString;
        var counter = new Counter();
        ApplicationDbContext Open() => new(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql(connection).AddInterceptors(new StatementCounter(counter), new TransactionCounter(counter)).Options);
        try
        {
            await using var cn = new NpgsqlConnection(connection);
            await cn.OpenAsync();
            // As on Supabase: whatever is created in public is handed to the browser role unless a migration takes it back.
            await Exec(cn, "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon");

            // 1. Before the migration self-study is unavailable and the recommendations still work; after it, it is there.
            long early;
            await using (var db = Open())
            {
                var migrations = db.Database.GetMigrations().ToArray();
                var own = Array.FindIndex(migrations, x => x.EndsWith("_AddSelfStudy", StringComparison.Ordinal));
                Require(own > 0, "The self-study migration was not found.");
                await db.GetService<IMigrator>().MigrateAsync(migrations[own - 1]);
                Require(!await db.HasSelfStudySchemaAsync(), "Self-study must be reported missing before its migration.");
                early = Convert.ToInt64(await Scalar(cn, "INSERT INTO users(full_name,email,role,status) VALUES('Early','early@example.invalid','student','active') RETURNING user_id"));
                try
                {
                    await new StartSelfStudySessionCommandHandler(db, new SignedIn(early), new Clock()).Handle(new("Grammar"), default);
                    throw new InvalidOperationException("A session started without the tables.");
                }
                catch (ServiceUnavailableException e) when (e.Code == SelfStudyCodes.Unavailable) { }
                var before = await new GetStudentRecommendationsQueryHandler(db, new SignedIn(early), new Clock()).Handle(new(), default);
                Require(!before.SessionsReady, "Sessions were reported ready before the migration.");
                await db.Database.MigrateAsync();
                Require(await db.HasSelfStudySchemaAsync(), "Self-study must be reported present after its migration.");
                Require(!db.Database.HasPendingModelChanges(), "EF model and migration snapshot differ.");
            }

            // 2. The answer keys are not readable by the browser role.
            foreach (var table in new[] { "self_study_sessions", "self_study_items", "self_study_question_reports" })
            {
                Require((bool)(await Scalar(cn, $"SELECT relrowsecurity FROM pg_class WHERE oid='public.{table}'::regclass"))!, table + " has no row level security.");
                Require(!(bool)(await Scalar(cn, $"SELECT has_table_privilege('anon','public.{table}','SELECT')"))!, "The browser role can read " + table + ".");
            }
            Require((bool)(await Scalar(cn, "SELECT has_table_privilege('anon','public.users','SELECT')"))!,
                "The simulated Supabase grant did not apply, so the lockdown check above proves nothing.");

            // 3. Approved content, made the way the catalog makes it.
            long coordinatorId, studentId, otherId;
            int grammar, reading;
            await using (var db = Open())
            {
                var coordinator = new User { FullName = "SS coordinator", Email = "ss-c@example.invalid", Role = UserRole.Coordinator, Status = UserStatus.Active };
                var student = new User { FullName = "SS student", Email = "ss-s@example.invalid", Role = UserRole.Student, Status = UserStatus.Active };
                var other = new User { FullName = "SS other", Email = "ss-o@example.invalid", Role = UserRole.Student, Status = UserStatus.Active };
                db.Users.AddRange(coordinator, student, other);
                await db.SaveChangesAsync();
                (coordinatorId, studentId, otherId) = (coordinator.Id, student.Id, other.Id);
                async Task<int> Area(string area)
                {
                    var found = await db.SkillAreas.FirstOrDefaultAsync(s => s.Name == area);
                    if (found is null) { found = new SkillArea { Name = area }; db.SkillAreas.Add(found); await db.SaveChangesAsync(); }
                    return found.Id;
                }
                grammar = await Area("Grammar");
                reading = await Area("Reading");
            }
            var bank = await Id(cn, $"INSERT INTO question_banks(name,type,owner_id,created_at,updated_at) VALUES('SS practice','practice',{coordinatorId},now(),now()) RETURNING bank_id");
            await Exec(cn, $"INSERT INTO catalog_banks(bank_id,status,managed_by,created_at,updated_at) VALUES({bank},'Active',{coordinatorId},now(),now())");
            var objectives = new Dictionary<int, long>();
            foreach (var area in new[] { grammar, reading })
                objectives[area] = await Id(cn, $"INSERT INTO learning_objectives(code,skill_area_id,label_en,label_vi,is_active,created_at,updated_at) VALUES('ss.objective.{area}',{area},'Objective','Muc tieu',true,now(),now()) RETURNING id");
            var content = new Content(cn, bank, coordinatorId, objectives,
                await Id(cn, "INSERT INTO content_topics(code,label_en,label_vi,is_active,created_at,updated_at) VALUES('ss.topic','Topic','Chu de',true,now(),now()) RETURNING id"));
            for (var i = 1; i <= 8; i++) await content.SingleAsync(grammar, $"Grammar {i}?", i <= 3 ? "Articles" : null);
            await content.SingleAsync(grammar, "Grammar both?", null, multiple: true);
            await content.PassageAsync(reading, "School trip", 3);
            await content.PassageAsync(reading, "Library rules", 3);

            // 4. The flow, one context per request, as the API does it.
            async Task<T> Ask<T>(long who, Func<ApplicationDbContext, ICurrentUserService, Task<T>> request)
            {
                await using var db = Open();
                return await request(db, new SignedIn(who));
            }
            // The wall-clock time of one request when every trip to the database costs RoundTripMs, as the shared database does.
            var times = new Dictionary<string, long>();
            async Task<T> Timed<T>(string name, Func<Task<T>> run)
            {
                counter.DelayMs = RoundTripMs;
                var watch = System.Diagnostics.Stopwatch.StartNew();
                try { return await run(); }
                finally { times[name] = watch.ElapsedMilliseconds; counter.DelayMs = 0; }
            }
            Task<SelfStudySessionDto> Start(string skill, string? focus = null) => Ask(studentId, (db, user) =>
                new StartSelfStudySessionCommandHandler(db, user, new Clock()).Handle(new(skill, focus, null), default));

            counter.Statements = 0;
            counter.Transactions = 0;
            counter.Log = [];
            var first = await Timed("start", () => Start("Grammar", "articles"));
            var startStatements = counter.Statements;
            var startTrips = counter.RoundTrips;
            foreach (var sql in counter.Log) Console.WriteLine("  start: " + Short(sql));
            counter.Log = null;
            Require(first.Items.Count == 5 && first.Items.All(i => i.Answer is null && i.Label is null && !i.IsReview), "A first session must be five new questions without answers.");
            Require(first.FocusLabel == "Articles", "The knowledge point the session was asked to practise must be named.");
            Require((await Start("Grammar")).Id == first.Id, "Starting again made a second open session.");

            // The cached bank's freshness check, on the real tables: the questions just given are usable, an unknown id is not.
            var givenIds = await Ask(studentId, (db, _) => db.SelfStudyItems.Where(i => i.SessionId == first.Id).Select(i => i.QuestionVersionId).ToListAsync());
            var usable = await Ask(studentId, (db, _) => SelfStudyBank.StillUsableAsync(db, [.. givenIds, -1], default));
            Require(usable.SetEquals(givenIds), "The freshness check must find every question just given, and nothing else.");
            var cache = new SelfStudyBankCache();
            var grammarIds = await Ask(studentId, async (db, _) => SelfStudyBank.AreaIds(
                await db.SkillAreas.Select(a => new ValueTuple<int, string>(a.Id, a.Name)).ToListAsync(), "Grammar"));
            var direct = await Ask(studentId, (db, _) => SelfStudyBank.QuestionsAsync(db, grammarIds, default));
            var cachedBank = await Ask(studentId, (db, _) => cache.QuestionsAsync(db, grammarIds, default));
            Require(cachedBank.Select(q => q.VersionId).Order().SequenceEqual(direct.Select(q => q.VersionId).Order()),
                "The cached bank must hold what the bank read gives.");

            var race = await Task.WhenAll(Start("Reading"), Start("Reading"));
            Require(race[0].Id == race[1].Id, "Two taps at once made two sessions.");
            Require(Convert.ToInt64(await Scalar(cn, $"SELECT count(*) FROM self_study_sessions WHERE student_id={studentId} AND skill='Reading'")) == 1, "Two reading sessions were stored.");
            Require(race[0].Passage is { Text.Length: > 0 } && race[0].Items.Count == 3, "A reading session must be one passage with all its questions.");

            // Wrong on the three "Articles" questions, right on the other two.
            var keys = new Dictionary<long, (IReadOnlyList<string> Right, bool Articles)>();
            await using (var db = Open())
                foreach (var item in await db.SelfStudyItems.AsNoTracking().Where(i => i.SessionId == first.Id).ToListAsync())
                    keys[item.Id] = (SelfStudySnapshots.Question(item.SnapshotJson).CorrectKeys, item.DetailLabelKey == "articles");
            Require(keys.Values.Count(k => k.Articles) == 3, "The asked knowledge point was not put first.");
            SelfStudyAnswerResultDto answered = null!;
            var answerStatements = 0;
            var lastStatements = 0;
            int answerTrips = 0, lastTrips = 0;
            string[] Choose(long itemId) => keys[itemId].Articles
                ? [new[] { "a", "b", "c" }.First(k => !keys[itemId].Right.Contains(k))]
                : [.. keys[itemId].Right];
            Task<SelfStudyAnswerResultDto> Answer(long sessionId, long itemId, string[] chosen) => Ask(studentId, (db, user) =>
                new AnswerSelfStudyItemCommandHandler(db, user, new Clock()).Handle(new(sessionId, itemId, chosen), default));
            foreach (var (item, index) in first.Items.Select((item, index) => (item, index)))
            {
                counter.Statements = 0;
                counter.Transactions = 0;
                counter.Log = index is 0 or 4 ? [] : null;
                answered = index is 0 or 4
                    ? await Timed(index == 0 ? "answer" : "last answer", () => Answer(first.Id, item.Id, Choose(item.Id)))
                    : await Answer(first.Id, item.Id, Choose(item.Id));
                if (counter.Log is not null)
                    foreach (var sql in counter.Log) Console.WriteLine($"  answer {index + 1}: " + Short(sql));
                counter.Log = null;
                if (index == 0) { answerStatements = counter.Statements; answerTrips = counter.RoundTrips; }
                if (index == 4) { lastStatements = counter.Statements; lastTrips = counter.RoundTrips; }
            }
            Require(answered.Status == SelfStudyStatuses.Completed && answered.CorrectCount == 2, "The last answer must finish the session with two right answers.");
            await Answer(first.Id, first.Items[4].Id, Choose(first.Items[4].Id));
            await ExpectConflict(() => Answer(first.Id, first.Items[0].Id, [.. keys[first.Items[0].Id].Right]), SelfStudyCodes.AlreadyAnswered);

            Require(Convert.ToString(await Scalar(cn, $"SELECT string_agg(finality || ' ' || score_ratio || ' ' || weight || ' ' || skill, ';') FROM student_learning_evidence WHERE student_id={studentId} AND source='SelfStudy'"))
                    == "Provisional 0.4000 0.40 Grammar", "A finished session must leave exactly one provisional row.");
            await using (var db = Open())
            {
                var state = LearningStateReader.Read(await db.StudentAiMemories.AsNoTracking().Where(m => m.StudentId == studentId).Select(m => m.SkillMasteryJson).SingleAsync());
                Require(state is not null && state.Of("Grammar").Score == 0.4m && state.Of("Grammar").Measured is null, "The skill state must follow the ledger without setting a level.");
            }

            var second = await Start("Grammar");
            Require(second.Items.Count == 5 && second.Items.Count(i => !i.IsReview) == 4, "Unseen questions must come first, then review.");

            counter.Statements = 0;
            counter.Transactions = 0;
            var recommendations = await Timed("what to do today", () => Ask(studentId, (db, user) => new GetStudentRecommendationsQueryHandler(db, user, new Clock()).Handle(new(), default)));
            var recommendationStatements = counter.Statements;
            var recommendationTrips = counter.RoundTrips;

            // Today's plan: the first read of a day saves it, every other read only looks. The table probes are a one-time cost per process.
            await using (var warm = Open())
            {
                await warm.HasDailyPlanSchemaAsync();
                await warm.HasListeningDictationSchemaAsync();
            }
            async Task<(int Statements, int Trips, DailyPlanDto Plan)> Plan(string name, Func<ApplicationDbContext, ICurrentUserService, Task<DailyPlanDto>> request)
            {
                counter.Statements = 0;
                counter.Transactions = 0;
                var plan = await Timed(name, () => Ask(studentId, request));
                return (counter.Statements, counter.RoundTrips, plan);
            }
            var firstPlan = await Plan("plan, first read", (db, user) => new DailyPlanHandler(db, user, new Clock()).Handle(new GetDailyPlanQuery(), default));
            var laterPlan = await Plan("plan, later read", (db, user) => new DailyPlanHandler(db, user, new Clock()).Handle(new GetDailyPlanQuery(), default));
            var goalPlan = await Plan("plan, goal change", (db, user) => new DailyPlanHandler(db, user, new Clock()).Handle(new SetDailyGoalCommand(10), default));
            Require(firstPlan.Plan is { Ready: true, GoalMinutes: 15 } && firstPlan.Plan.Steps.Count == 3, "The first read of the day must make a three-step 15-minute plan.");
            Require(laterPlan.Plan.Steps.Select(x => x.Skill).SequenceEqual(firstPlan.Plan.Steps.Select(x => x.Skill)), "A later read changed the day's plan.");
            Require(goalPlan.Plan is { GoalMinutes: 10 } && goalPlan.Plan.Steps.Count == 2, "A goal of 10 minutes must give two steps.");
            Require(Convert.ToInt64(await Scalar(cn, $"SELECT count(*) FROM daily_study_plans WHERE student_id={studentId}")) == 1, "A day must have one stored plan.");
            Require(laterPlan.Statements <= 3, $"Reading a plan already made costs {laterPlan.Statements} statements; the budget is 3.");
            Require(laterPlan.Trips <= 3, $"Reading a plan already made costs {laterPlan.Trips} round trips; the budget is 3.");

            // The learning snapshot (plan, slice 4.1) against the four reads it replaces on the overview, the Hub and the profile.
            async Task<(int Statements, int Trips, T Value)> Measure<T>(string name, Func<ApplicationDbContext, ICurrentUserService, Task<T>> request,
                bool log = false)
            {
                counter.Statements = 0;
                counter.Transactions = 0;
                counter.Log = log ? [] : null;
                var value = await Timed(name, () => Ask(studentId, request));
                if (log) foreach (var sql in counter.Log!) Console.WriteLine($"  {name}: " + Short(sql));
                counter.Log = null;
                return (counter.Statements, counter.RoundTrips, value);
            }
            // As the API runs them: the bank (skill areas, set counts) and the placement setup kept in this process for a minute.
            var bankCache = new SelfStudyBankCache();
            var setupCache = new PlacementLiveSetupCache();
            // As the API runs it: the planner, today's plan and the placement with the study days at once, each on its own context.
            var contexts = new LearningSnapshotContexts(() => { var own = Open(); return (own, own); });
            GetLearningSnapshotQueryHandler Snapshot(ApplicationDbContext db, ICurrentUserService user) =>
                new(db, user, new Clock(), bankCache, setupCache: setupCache, contexts: contexts);
            await Ask(studentId, (db, user) => Snapshot(db, user).Handle(new(), default));
            var oldRecommendations = await Measure("old: recommendations", (db, user) => new GetStudentRecommendationsQueryHandler(db, user, new Clock(), bankCache).Handle(new(), default));
            var oldContext = await Measure("old: AI context", (db, user) => new GetStudentAiContextQueryHandler(db, user, new Clock()).Handle(new(), default));
            var oldPlacement = await Measure("old: placement availability", (db, user) => new GetAdaptivePlacementAvailabilityHandler(db, user, null, null, setupCache).Handle(new(), default));
            var oldTrips = oldRecommendations.Trips + laterPlan.Trips + oldContext.Trips + oldPlacement.Trips;
            // The browser sends those four at once: their wall-clock time is that of the slowest.
            await Timed("old: the four at once", async () =>
            {
                await Task.WhenAll(
                    Ask(studentId, (db, user) => new GetStudentRecommendationsQueryHandler(db, user, new Clock(), bankCache).Handle(new(), default)),
                    Ask(studentId, (db, user) => new DailyPlanHandler(db, user, new Clock()).Handle(new GetDailyPlanQuery(), default)),
                    Ask(studentId, (db, user) => new GetStudentAiContextQueryHandler(db, user, new Clock()).Handle(new(), default)),
                    Ask(studentId, (db, user) => new GetAdaptivePlacementAvailabilityHandler(db, user, null, null, setupCache).Handle(new(), default)));
                return 0;
            });
            var laterSnapshot = await Measure("snapshot, plan made", (db, user) => Snapshot(db, user).Handle(new(), default));
            await Scalar(cn, $"DELETE FROM daily_study_plans WHERE student_id={studentId}");
            var firstSnapshot = await Measure("snapshot, first of the day", (db, user) => Snapshot(db, user).Handle(new(), default));
            Require(Convert.ToInt64(await Scalar(cn, $"SELECT count(*) FROM daily_study_plans WHERE student_id={studentId}")) == 1, "The snapshot must save today's plan once.");
            Require(laterSnapshot.Value.DailyPlan.Ready && firstSnapshot.Value.DailyPlan.Steps.Count == 3, "The snapshot must carry today's plan.");
            Require(laterSnapshot.Value.StreakDays == 1 && laterSnapshot.Value.Skills.Count == 7, "The snapshot must carry the streak and the seven skills.");
            Require(laterSnapshot.Trips <= 8, $"The learning snapshot costs {laterSnapshot.Trips} round trips; the budget is 8.");
            Require(firstSnapshot.Trips <= 9, $"The first learning snapshot of a day costs {firstSnapshot.Trips} round trips; the budget is 9.");
            Console.WriteLine($"MEASURE: learning snapshot round trips (bank and placement setup cached): plan made {laterSnapshot.Trips} ({laterSnapshot.Statements} statements), first of the day {firstSnapshot.Trips} ({firstSnapshot.Statements}); the four reads it replaces {oldTrips} (recommendations {oldRecommendations.Trips}, plan {laterPlan.Trips}, AI context {oldContext.Trips}, placement {oldPlacement.Trips})");
            Require(recommendations.SessionsReady && recommendations.Skills.Single(s => s.Skill == "Grammar").OpenSessionId == second.Id
                    && recommendations.Skills.Single(s => s.Skill == "Reading").OpenSessionId == race[0].Id, "The open sessions were not offered to continue.");
            await using (var db = Open())
            {
                var input = await RecommendationInputReader.ReadAsync(db, studentId, DateTimeOffset.UtcNow, RecommendationPolicy.Default, default);
                var weak = input.WeakDetails.Single(d => d.Tag == "Articles");
                Require(weak is { Skill: "Grammar", Answers: 3, Ratio: 0m }, "The weak point was not read from the answers.");
            }

            var context = await Ask(studentId, (db, user) => new GetStudentAiContextQueryHandler(db, user, new Clock()).Handle(new(), default));
            Require(context.StreakDays == 1, "A finished session must count as a study day.");

            var history = await Ask(studentId, (db, user) => new SelfStudyQueryHandler(db, user).Handle(new GetSelfStudyHistoryQuery(1, 10), default));
            Require(history.TotalCount == 1 && history.Items.Single() is { AnsweredCount: 5, CorrectCount: 2 }, "The history must list the finished session.");

            Task Report(long itemId) => Ask(studentId, async (db, user) =>
            {
                await new ReportSelfStudyQuestionCommandHandler(db, user, new Clock()).Handle(new(itemId, "Ambiguous", "Two options fit."), default);
                return true;
            });
            await Report(first.Items[0].Id);
            await ExpectConflict(() => Report(first.Items[0].Id), SelfStudyCodes.AlreadyReported);
            await ExpectConflict(() => Report(second.Items.First(i => !i.IsReview).Id), SelfStudyCodes.NotAnswered);
            var reloaded = await Ask(studentId, (db, user) => new SelfStudyQueryHandler(db, user).Handle(new GetSelfStudySessionQuery(first.Id), default));
            Require(reloaded.Items[0] is { Reported: true, Answer: not null } && reloaded.FocusLabel == "Articles", "A reloaded session must show the answers, the report and the focus.");

            try
            {
                await Ask(otherId, (db, user) => new SelfStudyQueryHandler(db, user).Handle(new GetSelfStudySessionQuery(first.Id), default));
                throw new InvalidOperationException("Another student read the session.");
            }
            catch (NotFoundException) { }

            Task<SelfStudySessionDto> Abandon(long sessionId) => Ask(studentId, (db, user) =>
                new EndSelfStudySessionCommandHandler(db, user, new Clock()).Handle(new AbandonSelfStudySessionCommand(sessionId), default));
            Require((await Abandon(second.Id)).Status == SelfStudyStatuses.Abandoned, "Leaving a session failed.");
            var done = await Ask(studentId, (db, user) =>
                new EndSelfStudySessionCommandHandler(db, user, new Clock()).Handle(new CompleteSelfStudySessionCommand(race[0].Id), default));
            Require(done.Status == SelfStudyStatuses.Abandoned, "Ending a session with no answers must only leave it.");

            // Practising the three mistakes of the first session again: review only, so no score and no level change.
            var retry = await Ask(studentId, (db, user) =>
                new StartSelfStudySessionCommandHandler(db, user, new Clock()).Handle(new(RetryOfSessionId: first.Id), default));
            Require(retry.Items.Count == 3 && retry.Items.All(i => i.IsReview) && retry.Reason == SelfStudyReasons.RetryMistakes,
                "Practising mistakes must give exactly the wrong answers, as review.");
            Dictionary<long, IReadOnlyList<string>> retryKeys;
            await using (var db = Open())
                retryKeys = (await db.SelfStudyItems.AsNoTracking().Where(i => i.SessionId == retry.Id).ToListAsync())
                    .ToDictionary(i => i.Id, i => SelfStudySnapshots.Question(i.SnapshotJson).CorrectKeys);
            // The one-statement session write, checked field by field against what the entity held: odd text (quotes, backslashes,
            // Vietnamese, emoji, JSON inside text), nulls, a review item, and a passage; refused for a second open session of the skill;
            // and all or nothing when a row is refused.
            {
                List<SelfStudyItem> basis;
                await using (var db = Open())
                    basis = await db.SelfStudyItems.AsNoTracking().Where(i => i.SessionId == first.Id).OrderBy(i => i.Position).Take(3).ToListAsync();
                const string odd = "He said \"no\" \\ \u00e0 \u1ec1 \ud83d\ude00 {\"x\":1} 'q'";
                var stamp = new DateTimeOffset(2026, 12, 4, 3, 4, 5, TimeSpan.Zero).AddTicks(1230);
                SelfStudySession Made(string skill, int firstPosition = 1) => new()
                {
                    StudentId = otherId,
                    Skill = skill,
                    PracticeLevel = "A2",
                    FocusLabelKey = "articles",
                    ReasonCode = SelfStudyReasons.StudentChoice,
                    PassageJson = SelfStudySnapshots.Write(new PassageSnapshot("T \"q\"", odd)),
                    Status = SelfStudyStatuses.InProgress,
                    QuestionCount = 3,
                    CreatedAt = stamp,
                    UpdatedAt = stamp,
                    Items = [.. basis.Select((b, i) => new SelfStudyItem
                    {
                        Position = i == 0 ? firstPosition : i + 1,
                        QuestionVersionId = b.QuestionVersionId,
                        FamilyId = b.FamilyId,
                        Source = SelfStudySources.Approved,
                        IsReview = i == 1,
                        DetailLabel = i == 0 ? "Articles \"a\" \u00e0" : null,
                        DetailLabelKey = i == 0 ? "articles" : null,
                        SnapshotJson = SelfStudySnapshots.Write(SelfStudySnapshots.Question(b.SnapshotJson) with { Prompt = odd }),
                    })],
                };
                static bool SameJson(string? a, string? b) =>
                    a is null ? b is null : b is not null && System.Text.Json.Nodes.JsonNode.DeepEquals(System.Text.Json.Nodes.JsonNode.Parse(a), System.Text.Json.Nodes.JsonNode.Parse(b));

                var made = Made("Grammar");
                bool inserted;
                counter.Statements = 0;
                counter.Transactions = 0;
                await using (var db = Open()) inserted = await db.InsertSelfStudySessionAsync(made);
                Console.WriteLine($"MEASURE: session write round trips: {counter.RoundTrips}");
                Require(inserted && counter.RoundTrips == 1, $"The session write must be one round trip, it was {counter.RoundTrips}.");
                Require(made.Id > 0 && made.Items.All(i => i.Id > 0 && i.SessionId == made.Id) && made.Items.Select(i => i.Id).Distinct().Count() == 3,
                    "The write did not give the session and its items their ids.");
                SelfStudySession stored;
                await using (var db = Open())
                    stored = await db.SelfStudySessions.AsNoTracking().Include(x => x.Items).SingleAsync(x => x.Id == made.Id);
                Require((stored.StudentId, stored.Skill, stored.PracticeLevel, stored.FocusLabelKey, stored.ReasonCode, stored.Status, stored.QuestionCount, stored.CorrectCount)
                        == (made.StudentId, made.Skill, made.PracticeLevel, made.FocusLabelKey, made.ReasonCode, made.Status, made.QuestionCount, 0)
                    && stored.CreatedAt == made.CreatedAt.ToUniversalTime().AddTicks(-made.CreatedAt.Ticks % 10) && stored.EndedAt is null && SameJson(stored.PassageJson, made.PassageJson),
                    "The session was not stored as it was built.");
                foreach (var item in made.Items)
                {
                    var row = stored.Items.Single(i => i.Id == item.Id);
                    Require((row.Position, row.QuestionVersionId, row.FamilyId, row.Source, row.IsReview, row.DetailLabel, row.DetailLabelKey)
                            == (item.Position, item.QuestionVersionId, item.FamilyId, item.Source, item.IsReview, item.DetailLabel, item.DetailLabelKey)
                        && SameJson(row.SnapshotJson, item.SnapshotJson) && row.AnsweredAt is null && row.IsCorrect is null && row.SelectedKeysJson is null,
                        $"Item {item.Position} was not stored as it was built.");
                }
                Require(SelfStudySnapshots.Question(stored.Items.First().SnapshotJson).Prompt == odd, "The odd text did not survive.");

                // A second open session of the skill is refused, and leaves exactly one behind.
                await using (var db = Open()) inserted = await db.InsertSelfStudySessionAsync(Made("Grammar"));
                Require(!inserted && Convert.ToInt32(await Scalar(cn, $"SELECT count(*) FROM self_study_sessions WHERE student_id={otherId} AND skill='Grammar' AND status='InProgress'")) == 1
                    && Convert.ToInt32(await Scalar(cn, $"SELECT count(*) FROM self_study_items i JOIN self_study_sessions s ON s.id=i.session_id WHERE s.student_id={otherId} AND s.skill='Grammar'")) == 3,
                    "A second open session of the skill was written, or left items behind.");

                // All or nothing: a row the table refuses (position 0) or a family that does not exist leaves no session behind.
                var refused = false;
                try { await using var db = Open(); await db.InsertSelfStudySessionAsync(Made("Vocabulary", firstPosition: 0)); }
                catch (Exception e) when (e is not InvalidOperationException { Message: "no refusal" }) { refused = true; }
                Require(refused && Convert.ToInt32(await Scalar(cn, $"SELECT count(*) FROM self_study_sessions WHERE student_id={otherId} AND skill='Vocabulary'")) == 0,
                    "A refused item left a session behind.");
                refused = false;
                try { await using var db = Open(); var bad = Made("Vocabulary"); bad.Items.Last().FamilyId = 999_999_999; await db.InsertSelfStudySessionAsync(bad); }
                catch (Exception e) when (e is not InvalidOperationException { Message: "no refusal" }) { refused = true; }
                Require(refused && Convert.ToInt32(await Scalar(cn, $"SELECT count(*) FROM self_study_sessions WHERE student_id={otherId} AND skill='Vocabulary'")) == 0,
                    "An item with an unknown family left a session behind.");
            }

            // Many taps at once on a skill with nothing open: one session, every tap gets it, and it holds all its items once.
            {
                var taps = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Ask(otherId, (db, user) =>
                    new StartSelfStudySessionCommandHandler(db, user, new Clock()).Handle(new("Reading", null, null), default))));
                Require(taps.Select(t => t.Id).Distinct().Count() == 1, "Eight taps at once made more than one session.");
                Require(Convert.ToInt32(await Scalar(cn, $"SELECT count(*) FROM self_study_sessions WHERE student_id={otherId} AND skill='Reading' AND status='InProgress'")) == 1
                    && Convert.ToInt32(await Scalar(cn, $"SELECT count(*) FROM self_study_items WHERE session_id={taps[0].Id}")) == taps[0].Items.Count
                    && taps.All(t => t.Items.Select(i => i.Id).SequenceEqual(taps[0].Items.Select(i => i.Id))),
                    "The taps did not end with one whole session.");
                Console.WriteLine($"MEASURE: eight taps at once gave one session ({taps[0].Id}) with {taps[0].Items.Count} items");
            }

            // The one-statement answer write: refused when the session moved on since it was read, written once when it did not.
            {
                var target = retry.Items[0];
                var targetKeys = SelfStudySnapshots.Write(retryKeys[target.Id]);
                var readAt = new DateTimeOffset(DateTime.SpecifyKind((DateTime)(await Scalar(cn, $"SELECT updated_at FROM self_study_sessions WHERE id={retry.Id}"))!, DateTimeKind.Utc));
                var wrote = false;
                await using (var db = Open())
                    wrote = await db.RecordSelfStudyAnswerAsync(studentId, retry.Id, target.Id, targetKeys, true, readAt.AddSeconds(-1), DateTimeOffset.UtcNow);
                Require(!wrote && Convert.ToInt32(await Scalar(cn, $"SELECT count(*) FROM self_study_items WHERE id={target.Id} AND answered_at IS NOT NULL")) == 0,
                    "A write against a session that has moved on must change nothing.");
                await using (var db = Open())
                    wrote = await db.RecordSelfStudyAnswerAsync(otherId, retry.Id, target.Id, targetKeys, true, readAt, DateTimeOffset.UtcNow);
                Require(!wrote, "Another student must not be able to write an answer to the session.");
                counter.Statements = 0;
                counter.Transactions = 0;
                await using (var db = Open())
                    wrote = await db.RecordSelfStudyAnswerAsync(studentId, retry.Id, target.Id, targetKeys, true, readAt, DateTimeOffset.UtcNow);
                Require(wrote && counter.RoundTrips == 1, $"The answer write must be one round trip, it was {counter.RoundTrips}.");
                Require(Convert.ToString(await Scalar(cn, $"SELECT i.is_correct::text || ',' || (i.selected_keys_json IS NOT NULL)::text || ',' || (i.answered_at IS NOT NULL)::text || ',' || s.correct_count FROM self_study_items i JOIN self_study_sessions s ON s.id=i.session_id WHERE i.id={target.Id}"))
                        == "true,true,true,1", "The answer and the count must be written together.");
                var movedAt = new DateTimeOffset(DateTime.SpecifyKind((DateTime)(await Scalar(cn, $"SELECT updated_at FROM self_study_sessions WHERE id={retry.Id}"))!, DateTimeKind.Utc));
                await using (var db = Open())
                    wrote = await db.RecordSelfStudyAnswerAsync(studentId, retry.Id, target.Id, targetKeys, true, movedAt, DateTimeOffset.UtcNow);
                Require(!wrote, "An answered question must not be written twice.");
                Require(Convert.ToInt32(await Scalar(cn, $"SELECT correct_count FROM self_study_sessions WHERE id={retry.Id}")) == 1, "A refused write changed the count.");
            }
            foreach (var item in retry.Items) answered = await Answer(retry.Id, item.Id, [.. retryKeys[item.Id]]);
            Require(answered.Status == SelfStudyStatuses.Completed, "Answering every mistake must finish the retry.");
            var retryResult = await Ask(studentId, (db, user) => new SelfStudyQueryHandler(db, user).Handle(new GetSelfStudySessionQuery(retry.Id), default));
            Require(retryResult.Outcome is { Counted: false, ScoredCount: 0, Level.Level: "A1" }, "A retry must not count, and the level must stay.");
            Require(Convert.ToString(await Scalar(cn, $"SELECT string_agg(finality, ',' ORDER BY id) FROM student_learning_evidence WHERE student_id={studentId} AND source='SelfStudy'"))
                    == "Provisional,Engagement", "A retry may only record the study day, never a score.");

            // 5. What the tables themselves refuse.
            // Starting as the API does it: the bank, its set counts and the skill areas are already in this process's cache.
            await Ask(studentId, async (db, _) => { await cache.QuestionsAsync(db, grammarIds, default); await cache.SetCountsBySkillAreaAsync(db, default); await cache.SkillAreasAsync(db, default); return true; });
            counter.Statements = 0;
            counter.Transactions = 0;
            counter.Log = [];
            var open = (await Timed("start, bank cached", () => Ask(studentId, (db, user) =>
                new StartSelfStudySessionCommandHandler(db, user, new Clock(), bankCache: cache).Handle(new("Grammar", null, null), default)))).Id;
            var cachedStartStatements = counter.Statements;
            var cachedStartTrips = counter.RoundTrips;
            foreach (var sql in counter.Log) Console.WriteLine("  start (cached): " + Short(sql));
            counter.Log = null;
            await MustFail(cn, $"INSERT INTO self_study_sessions(student_id,skill,practice_level,reason_code,status,question_count,created_at,updated_at) VALUES({studentId},'Grammar','A1','StudentChoice','InProgress',1,now(),now())", "uq_self_study_sessions_open");
            await MustFail(cn, $"UPDATE self_study_sessions SET status='Completed' WHERE id={open}", "ck_self_study_sessions_ended");
            await MustFail(cn, $"UPDATE self_study_sessions SET correct_count=99 WHERE id={open}", "ck_self_study_sessions_counts");
            await MustFail(cn, $"UPDATE self_study_items SET is_correct=true WHERE session_id={open}", "ck_self_study_items_answer_shape");
            await MustFail(cn, $"INSERT INTO self_study_question_reports(item_id,student_id,question_version_id,reason,status,created_at) SELECT item_id,student_id,question_version_id,'Typo','Open',now() FROM self_study_question_reports LIMIT 1", "IX_self_study_question_reports_student_id_question_version_id");
            await MustFail(cn, $"DELETE FROM self_study_sessions WHERE id={first.Id}", "FK_self_study_items_self_study_sessions_session_id");
            await MustFail(cn, $"DELETE FROM users WHERE user_id={studentId}", "");

            // 6. Coming back to the home ends what was left open: nothing stays "in progress". A session started a moment ago and not
            // touched yet is left alone (the home's request may arrive just after the Start), so first it is just started...
            var leftOpen = Convert.ToInt64(await Scalar(cn, $"SELECT count(*) FROM self_study_sessions WHERE student_id={studentId} AND status='InProgress'"));
            var keptFresh = await Ask(studentId, (db, user) =>
                new EndSelfStudySessionCommandHandler(db, user, new Clock()).Handle(new LeaveOpenSelfStudySessionsCommand(), default));
            Require(leftOpen > 0 && keptFresh == 0, $"A session just started must survive the home's request ({keptFresh} of {leftOpen} ended).");
            // ...and once it is a minute old it is ended.
            await Scalar(cn, $"UPDATE self_study_sessions SET created_at=now()-interval '1 minute' WHERE student_id={studentId} AND status='InProgress'");
            var closedNow = await Ask(studentId, (db, user) =>
                new EndSelfStudySessionCommandHandler(db, user, new Clock()).Handle(new LeaveOpenSelfStudySessionsCommand(), default));
            Require(closedNow == leftOpen, $"Leaving must end every open session ({closedNow} of {leftOpen}).");
            Require(Convert.ToInt64(await Scalar(cn, $"SELECT count(*) FROM self_study_sessions WHERE student_id={studentId} AND status='InProgress'")) == 0,
                "A session was still in progress after leaving.");

            Console.WriteLine($"MEASURE: self-study statements: start {startStatements}, answer {answerStatements}, last answer {lastStatements} (with the skill state), what to do today {recommendationStatements}");
            Console.WriteLine($"MEASURE: self-study round trips (statements + BEGIN/COMMIT): start {startTrips}, answer {answerTrips}, last answer {lastTrips}, what to do today {recommendationTrips}");
            // Budgets, in round trips (statements + BEGIN + COMMIT), so a change that makes these chatty again fails here and not as a
            // slow screen. At 85 ms a trip: start 1.0 s, answer 0.5 s, the plan 0.3 s once made and 0.7 s when it is made.
            Require(cachedStartTrips <= 7, $"Starting a session costs {cachedStartTrips} round trips; the budget is 7.");
            Require(startTrips <= 8, $"Starting a session without the cache costs {startTrips} round trips; the budget is 8.");
            Require(answerTrips <= 3, $"One answer costs {answerTrips} round trips; the budget is 3 (the account check, the read and the one-statement write).");
            Require(lastTrips <= 13, $"The last answer costs {lastTrips} round trips; the budget is 13 (one more read than before to tell it ends the set, in return for three fewer on every other answer).");
            Require(recommendationTrips <= 6, $"What to do today costs {recommendationTrips} round trips; the budget is 6.");
            Require(firstPlan.Trips <= 9, $"The first read of a day's plan costs {firstPlan.Trips} round trips; the budget is 9.");
            Require(goalPlan.Trips <= 9, $"Changing the daily goal costs {goalPlan.Trips} round trips; the budget is 9.");
            Console.WriteLine($"MEASURE: start with the bank cached, as the API runs it: {cachedStartStatements} statements, {cachedStartTrips} round trips");
            Console.WriteLine($"MEASURE: time with {RoundTripMs} ms per database trip: " + string.Join(", ", times.Select(t => $"{t.Key} {t.Value} ms")));
            Console.WriteLine($"MEASURE: daily plan round trips: first read of the day {firstPlan.Trips} ({firstPlan.Statements} statements), later reads {laterPlan.Trips} ({laterPlan.Statements}), goal change {goalPlan.Trips} ({goalPlan.Statements})");
            Console.WriteLine("PASS: self-study on PostgreSQL 17: unavailable before the migration; real queries for start, answer, history, recommendations and streak; one open session under concurrent taps; one provisional ledger row per finished session; report once; table rules; answer keys closed to the browser role.");
        }
        finally
        {
            await Exec(admin, "DROP DATABASE \"" + name + "\" WITH (FORCE)");
            if (madeRole) await Exec(admin, "DROP ROLE anon");
        }
    }

    /// <summary>Approved practice content: draft, seal for review, approve every question, then the group.</summary>
    private sealed class Content(NpgsqlConnection cn, long bank, long coordinator, IReadOnlyDictionary<int, long> objectives, long topic)
    {
        private int _next;

        public async Task SingleAsync(int skill, string prompt, string? label, bool multiple = false)
        {
            var version = await QuestionAsync(skill, prompt, label, null, multiple);
            await ApproveSetAsync(null, version);
        }

        public async Task PassageAsync(int skill, string title, int questions)
        {
            var key = "ss-passage-" + ++_next;
            var stimulus = await Id(cn, $"INSERT INTO content_stimuli(stimulus_key,bank_id,kind,status,created_at,updated_at) VALUES('{key}',{bank},'Reading','Active',now(),now()) RETURNING id");
            var passage = await Id(cn, $"INSERT INTO content_stimulus_versions(stimulus_id,stimulus_key,version_number,kind,title,content_format,body_schema_version,text,content_hash,created_at,updated_at) VALUES({stimulus},'{key}',1,'Reading','{title}','PlainText',1,'The text of {title}.','',now(),now()) RETURNING id");
            var versions = new List<long>();
            for (var i = 1; i <= questions; i++) versions.Add(await QuestionAsync(skill, $"{title} {i}?", null, passage, false));
            await ApproveSetAsync(passage, [.. versions]);
        }

        private async Task<long> QuestionAsync(int skill, string prompt, string? label, long? stimulusVersion, bool multiple)
        {
            var type = multiple ? "multiple_choice" : "single_choice";
            var versionType = multiple ? "MultipleChoice" : "SingleChoice";
            var question = await Id(cn, $"INSERT INTO questions(bank_id,skill_area_id,level,type,content,points,visibility,allow_practice_reuse,allowed_plays,created_by,is_active,created_at,updated_at) VALUES({bank},{skill},'beginner','{type}','{prompt}',1,'public',false,0,{coordinator},true,now(),now()) RETURNING question_id");
            var family = await Id(cn, $"INSERT INTO question_families(code,protected_purpose,created_at,updated_at) VALUES('ss-family-{++_next}','None',now(),now()) RETURNING id");
            var passage = stimulusVersion?.ToString() ?? "NULL";
            var version = await Id(cn, $"INSERT INTO question_content_versions(question_id,bank_id,skill_area_id,version_number,family_id,stimulus_version_id,type,prompt,instructions,target_cefr,payload_schema_version,payload_json,grading_policy_version,max_points,explanation_json,origin_kind,content_hash,review_status,eligibility_status,is_current_for_selection,created_by,created_at,updated_at) VALUES({question},{bank},{skill},1,{family},{passage},'{versionType}','{prompt}','Choose.','A1',1,'{{}}','objective-v1',1,'{{\"rationale\":\"Because it is right.\"}}','Manual','','Draft','Unvalidated',false,{coordinator},now(),now()) RETURNING id");
            await Exec(cn, $"INSERT INTO question_version_options(question_version_id,option_key,content,is_correct,display_order,created_at,updated_at) VALUES({version},'a','First',true,0,now(),now()),({version},'b','Second',{(multiple ? "true" : "false")},1,now(),now()),({version},'c','Third',false,2,now(),now()); INSERT INTO question_objectives(question_version_id,objective_id,is_primary,created_at,updated_at) VALUES({version},{objectives[skill]},true,now(),now()); INSERT INTO question_topics(question_version_id,topic_id,created_at,updated_at) VALUES({version},{topic},now(),now())");
            if (label is not null)
                await Exec(cn, $"INSERT INTO question_detail_labels(question_id,bank_id,skill_area_id,label,label_key,created_at,updated_at) VALUES({question},{bank},{skill},'{label}','{label.ToLowerInvariant()}',now(),now())");
            return version;
        }

        private async Task ApproveSetAsync(long? stimulusVersion, params long[] versions)
        {
            var set = await Id(cn, $"INSERT INTO question_set_versions(set_key,version_number,bank_id,stimulus_version_id,title,instructions,review_status,eligibility_status,content_hash,is_current_for_selection,created_by,created_at,updated_at) VALUES('ss-set-{++_next}',1,{bank},{stimulusVersion?.ToString() ?? "NULL"},'Group','','Draft','Unvalidated','',false,{coordinator},now(),now()) RETURNING id");
            for (var order = 0; order < versions.Length; order++)
                await Exec(cn, $"INSERT INTO question_set_items(set_version_id,question_version_id,bank_id,display_order,created_at,updated_at) VALUES({set},{versions[order]},{bank},{order},now(),now())");
            await Exec(cn, $"UPDATE question_set_versions SET review_status='InReview' WHERE id={set}");
            foreach (var version in versions)
                await Exec(cn, $"INSERT INTO question_review_decisions(question_version_id,decision,reviewer_id,comment,content_hash,created_at,updated_at) SELECT id,'Approved',{coordinator},'Reviewed',content_hash,now(),now() FROM question_content_versions WHERE id={version}; UPDATE question_content_versions SET review_status='Approved',eligibility_status='Eligible' WHERE id={version}");
            await Exec(cn, $"INSERT INTO question_set_review_decisions(set_version_id,decision,reviewer_id,comment,content_hash,created_at,updated_at) SELECT id,'Approved',{coordinator},'Reviewed',content_hash,now(),now() FROM question_set_versions WHERE id={set}; UPDATE question_set_versions SET review_status='Approved',eligibility_status='Eligible',is_current_for_selection=true WHERE id={set}");
        }
    }

    private static async Task ExpectConflict(Func<Task> action, string code)
    {
        try { await action(); }
        catch (ConflictException e) when (e.Code == code) { return; }
        throw new InvalidOperationException("Expected the conflict " + code + ".");
    }

    private static async Task MustFail(NpgsqlConnection cn, string sql, string expected)
    {
        try { await Exec(cn, sql); }
        catch (PostgresException e) when (expected.Length == 0 || e.ConstraintName?.Contains(expected, StringComparison.Ordinal) == true
            || e.MessageText.Contains(expected, StringComparison.Ordinal)) { return; }
        throw new InvalidOperationException("Expected the database to refuse (" + expected + "): " + sql);
    }

    private static void Require(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
    private static async Task<object?> Scalar(NpgsqlConnection cn, string sql) { await using var c = new NpgsqlCommand(sql, cn); return await c.ExecuteScalarAsync(); }
    private static async Task<long> Id(NpgsqlConnection cn, string sql) => Convert.ToInt64(await Scalar(cn, sql));
    private static async Task Exec(NpgsqlConnection cn, string sql) { await using var c = new NpgsqlCommand(sql, cn); await c.ExecuteNonQueryAsync(); }
}
