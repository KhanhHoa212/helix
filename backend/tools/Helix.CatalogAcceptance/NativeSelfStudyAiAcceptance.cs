using System.Data.Common;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Application.Features.QuestionCatalog.Queries;
using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.SelfStudy.Ai;
using Helix.Application.Features.SelfStudy.Commands;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Npgsql;

/// <summary>
/// AI questions of self-study on a real PostgreSQL database, with a scripted writer, reviewer and judge (no network): a session
/// that leaves few unseen questions asks for more in the background; the job saves what passed through the catalog's own writer and
/// the real triggers; the drafts are served as new questions at the level; a report, an edit and an approval each stop a draft being
/// served; a coordinator approves a draft with the existing approval; a dead job is closed; two requests at once make one job.
/// </summary>
internal static class NativeSelfStudyAiAcceptance
{
    private sealed class Counter
    {
        public int Statements { get; set; }
        public List<string> Texts { get; } = [];
        public void Reset() { Statements = 0; Texts.Clear(); }
    }

    private sealed class StatementCounter(Counter counter) : DbCommandInterceptor
    {
        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand c, CommandEventData e, InterceptionResult<DbDataReader> r, CancellationToken ct = default)
        { counter.Statements++; counter.Texts.Add(c.CommandText); return ValueTask.FromResult(r); }
        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand c, CommandEventData e, InterceptionResult<int> r, CancellationToken ct = default)
        { counter.Statements++; counter.Texts.Add(c.CommandText); return ValueTask.FromResult(r); }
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

    private sealed class Queue : ISelfStudyAiQueue
    {
        public List<long> Jobs { get; } = [];
        public List<(long Student, string Skill)> Checks { get; } = [];
        public void Enqueue(long jobId) { lock (Jobs) Jobs.Add(jobId); }
        public void RequestCheck(long studentId, string skill, int questionCount) { lock (Checks) Checks.Add((studentId, skill)); }
        public List<(long Student, string Skill)> WarmUps { get; } = [];
        public void RequestWarmUp(long studentId, string skill) { lock (WarmUps) WarmUps.Add((studentId, skill)); }
    }

    private sealed class Writer(IReadOnlyList<SelfStudyWrittenQuestion> questions) : ISelfStudyQuestionWriter
    {
        public SelfStudyWriteRequest? Asked { get; private set; }
        public Task<SelfStudyWriteResult> WriteAsync(SelfStudyWriteRequest request, CancellationToken cancellationToken = default)
        {
            Asked = request;
            return Task.FromResult(new SelfStudyWriteResult("Succeeded", "scripted-writer", "self-study-writer-v4", questions));
        }
    }

    /// <summary>Calls one question ambiguous (the one about the cinema) and finds nothing else.</summary>
    private sealed class Reviewer : ICatalogAiReviewer
    {
        public Task<CatalogAiCheckResult> ReviewAsync(IReadOnlyList<CatalogReviewQuestion> questions, CancellationToken cancellationToken = default) =>
            Task.FromResult(new CatalogAiCheckResult("Succeeded", "scripted-reviewer", "test-v1", questions
                .Where(q => q.Prompt.Contains("cinema", StringComparison.Ordinal))
                .Select(q => new CatalogQualityFinding("AI_AMBIGUOUS_QUESTION", "warning", "Two fit.", null, $"questions.{q.Id}")).ToList()));
    }

    /// <summary>Accepts exactly the sentences that put the intended answer in the blank.</summary>
    private sealed class Judge(IReadOnlySet<string> right) : ISelfStudyOptionJudge
    {
        public Task<SelfStudyJudgeResult> JudgeAsync(IReadOnlyList<SelfStudyJudgedSentence> sentences, CancellationToken cancellationToken = default) =>
            Task.FromResult(new SelfStudyJudgeResult("Succeeded", "scripted-judge", "test-v1",
                sentences.ToDictionary(s => s.Id, s => right.Contains(s.Sentence))));
    }

    private static SelfStudyWrittenQuestion Q(string prompt, string answer, params string[] wrong) =>
        new(prompt, [answer, .. wrong], answer, "Present simple", "Chủ ngữ số ít ở thì hiện tại đơn nên động từ thêm -s.", "");

    internal static async Task RunAsync(NpgsqlConnection admin)
    {
        var name = "helix_self_study_ai_acceptance_" + Guid.NewGuid().ToString("N");
        await Exec(admin, "CREATE DATABASE \"" + name + "\"");
        var connection = new NpgsqlConnectionStringBuilder(admin.ConnectionString) { Database = name }.ConnectionString;
        var counter = new Counter();
        ApplicationDbContext Open() => new(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql(connection).AddInterceptors(new StatementCounter(counter)).Options);
        try
        {
            await using var cn = new NpgsqlConnection(connection);
            await cn.OpenAsync();
            await using (var db = Open()) await db.Database.MigrateAsync();

            // 1. The shared catalogs, made by a coordinator, and six approved Grammar A1 questions made the way coordinators make them.
            long coordinatorId, studentId, otherId;
            await using (var db = Open())
            {
                foreach (var area in new[] { "Grammar", "Vocabulary", "Reading", "Listening" })
                    if (!await db.SkillAreas.AnyAsync(s => s.Name == area)) db.SkillAreas.Add(new SkillArea { Name = area });
                var coordinator = new User { FullName = "AI coordinator", Email = "ai-c@example.invalid", Role = UserRole.Coordinator, Status = UserStatus.Active };
                var student = new User { FullName = "AI student", Email = "ai-s@example.invalid", Role = UserRole.Student, Status = UserStatus.Active };
                var other = new User { FullName = "AI other", Email = "ai-o@example.invalid", Role = UserRole.Student, Status = UserStatus.Active };
                db.Users.AddRange(coordinator, student, other);
                await db.SaveChangesAsync();
                (coordinatorId, studentId, otherId) = (coordinator.Id, student.Id, other.Id);
            }
            var coordinatorUser = new SignedIn(coordinatorId);
            await using (var db = Open()) await new InitializeCatalogsHandler(db, coordinatorUser).Handle(new(), default);
            int grammar;
            await using (var db = Open())
                grammar = (await new GetCatalogLookupsHandler(db, coordinatorUser).Handle(new(), default)).Skills.Single(s => s.SkillCode == "Grammar").SkillAreaId;

            CatalogQuestionInput Approved(int i) => new()
            {
                BankType = BankType.Practice, SkillAreaId = grammar, SkillCode = "Grammar", Type = QuestionType.SingleChoice,
                Prompt = $"Approved {i}: the teacher reads ___ book {i} today.", TargetCefr = "A1", DetailLabel = "Articles",
                Options = [new("A", "a", 0, true), new("B", "an", 1, false), new("C", "these", 2, false), new("D", "those", 3, false)],
                Explanation = new("Dùng mạo từ a trước phụ âm."),
            };
            for (var i = 1; i <= 6; i++)
            {
                CatalogMutationResult saved;
                await using (var db = Open()) saved = await new SaveCatalogQuestionHandler(db, coordinatorUser).Handle(new(Approved(i)), default);
                await using (var db = Open())
                    await new ApproveCatalogEntryHandler(db, coordinatorUser).Handle(new(BankType.Practice, saved.EntryId, saved.UpdatedAt, 0, null, SkipAiCheck: true), default);
            }

            var policy = new SelfStudyAiPolicy { Enabled = true };
            var queue = new Queue();
            async Task<T> Ask<T>(Func<ApplicationDbContext, Task<T>> request) { await using var db = Open(); return await request(db); }
            Task<SelfStudySessionDto> Start(long who) => Ask(db =>
                new StartSelfStudySessionCommandHandler(db, new SignedIn(who), new Clock(), policy, queue).Handle(new("Grammar"), default));
            async Task AnswerAll(long who, SelfStudySessionDto session)
            {
                Dictionary<long, IReadOnlyList<string>> keys;
                await using (var db = Open())
                    keys = (await db.SelfStudyItems.AsNoTracking().Where(i => i.SessionId == session.Id).ToListAsync())
                        .ToDictionary(i => i.Id, i => SelfStudySnapshots.Question(i.SnapshotJson).CorrectKeys);
                foreach (var item in session.Items)
                    await Ask(db => new AnswerSelfStudyItemCommandHandler(db, new SignedIn(who), new Clock(), null, policy, queue)
                        .Handle(new(session.Id, item.Id, [.. keys[item.Id]]), default));
            }

            // 2. Five of the six approved questions leave one unseen: the session asks for more, off the request.
            var first = await Start(studentId);
            Require(first.Items.Count == 5 && first.Items.All(i => i.Source == SelfStudySources.Approved) && first.Notice is null,
                "A first session must be five approved questions and say nothing about AI.");
            Require(queue.Checks.SequenceEqual([(studentId, "Grammar")]) && queue.Jobs.Count == 0,
                "The session must have asked for a background check, and only that.");

            var decision = await Ask(db => new CheckSelfStudyAiCommandHandler(db, new Clock(), policy, queue).Handle(new(studentId, "Grammar"), default));
            Require(decision == SelfStudyAiDecision.Queue && queue.Jobs.Count == 1, "The check must have queued one job.");
            var jobId = queue.Jobs[0];
            Require(Convert.ToString(await Scalar(cn, $"SELECT kind || ' ' || status || ' ' || requested_by FROM content_jobs WHERE id={jobId}"))
                    == $"SelfStudyAi Queued {studentId}", "The job was not stored as a queued self-study job of the student.");

            // 3. The job: five written, one a copy of an approved question, one called ambiguous; three are saved.
            var written = new[]
            {
                Q("My brother ___ football every Saturday morning.", "plays", "play", "playing", "played"),
                Q("There ___ two cats under the kitchen table.", "are", "is", "am", "be"),
                Q("Look! The children ___ in the garden now.", "are playing", "play", "plays", "played"),
                new SelfStudyWrittenQuestion(Approved(1).Prompt, ["a", "an", "these", "those"], "a", "Articles", "Dùng mạo từ a trước phụ âm.", ""),
                Q("We usually ___ to the cinema on Friday evenings.", "go", "goes", "going", "went"),
            };
            var right = written.Select(w => w.Prompt!.Replace("___", w.CorrectAnswer)).ToHashSet(StringComparer.Ordinal);
            var writer = new Writer(written);
            counter.Statements = 0;
            var outcome = await Ask(db => new RunSelfStudyAiJobCommandHandler(db, new Clock(), policy, writer, new Reviewer(), new Judge(right))
                .Handle(new(jobId), default));
            var jobStatements = counter.Statements;
            Require(outcome is { Status: "Completed", Written: 5, Passed: 3, Saved: 3 }, $"The job should save three questions, got {outcome}.");
            Require(writer.Asked is { Skill: "Grammar", Level: "A1", Count: 5 } && writer.Asked.Avoid.Contains(Approved(2).Prompt)
                    && writer.Asked.Labels.Contains("Articles"), "The writer was not told the level, the labels and what to avoid.");
            Require(await Ask(db => new RunSelfStudyAiJobCommandHandler(db, new Clock(), policy, writer, new Reviewer(), new Judge(right))
                .Handle(new(jobId), default)) is null, "A finished job must not run twice.");

            Require(Convert.ToString(await Scalar(cn, $"""
                SELECT string_agg(v.review_status || '/' || v.origin_kind || '/' || f.protected_purpose || '/' || q.is_active || '/' || (v.created_by={studentId}), ',')
                FROM question_content_versions v JOIN question_families f ON f.id=v.family_id JOIN questions q ON q.question_id=v.question_id
                WHERE v.content_job_id={jobId}
                """)) is var stored && stored == string.Join(',', Enumerable.Repeat("Draft/AI/None/false/true", 3)),
                $"The drafts were not stored as unreviewed AI practice questions credited to the student: {stored}");
            Require(Convert.ToInt64(await Scalar(cn, $"SELECT count(*) FROM content_quality_checks c JOIN question_content_versions v ON v.id=c.question_version_id WHERE v.content_job_id={jobId} AND c.policy_version='self-study-gate-v1' AND c.execution_status='Succeeded'")) == 3,
                "Every saved draft needs its gate record.");
            Require(Convert.ToInt64(await Scalar(cn, "SELECT count(*) FROM question_review_decisions")) == 6, "Saving a draft must not record a review.");
            Require(Convert.ToString(await Scalar(cn, $"SELECT status || ' ' || (result_manifest_json->>'saved') FROM content_jobs WHERE id={jobId}")) == "Completed 3",
                "The job was not closed with its result.");

            // One process-wide cache, as the API has: it remembers what each draft's content was when it last read it.
            var apiCache = new SelfStudyBankCache();
            List<BankQuestion> Servable() => Ask(async db => await SelfStudyAiData.ServableDraftsAsync(db,
                await SelfStudyAiData.AreaIdsAsync(db, "Grammar", default), default, apiCache)).GetAwaiter().GetResult();
            static bool ReadsText(string sql) => sql.Contains("explanation_json", StringComparison.Ordinal);
            counter.Reset();
            var servableNow = Servable();
            Require(servableNow.Count == 3, "The three saved drafts must be servable.");
            Require(counter.Statements <= 3, $"Reading new drafts must be the list and their content (plus the skill areas), it was {counter.Statements - 1}.");
            Console.WriteLine($"MEASURE: servable drafts, first read: {counter.Statements - 1} statements");
            counter.Reset();
            Require(Servable().Count == 3, "The three drafts must still be servable.");
            Require(counter.Statements == 2 && !counter.Texts.Any(ReadsText),
                $"Reading the drafts again with nothing changed must be one statement that reads no question text (plus the skill areas), it was {counter.Statements - 1}{(counter.Texts.Any(ReadsText) ? " and read the text" : "")}.");
            Console.WriteLine($"MEASURE: servable drafts, next read: {counter.Statements - 1} statement, no question text");

            // 4. The next session: every new question at the level (the approved one left and the drafts, mixed), then review. It
            // says more are coming.
            await AnswerAll(studentId, first);
            Require(queue.Checks.Count == 2, "Finishing a session must ask for another background check.");
            var second = await Start(studentId);
            Require(second.Items.Count(i => i.Source == SelfStudySources.Approved && !i.IsReview) == 1
                    && second.Items.Count(i => i.Source == SelfStudySources.AiDraft) == 3
                    && second.Items.Count(i => i.IsReview) == 1 && second.Items[^1].IsReview
                    && second.Items.Where(i => i.IsReview).All(i => i.Source == SelfStudySources.Approved),
                "A session must give every new question at the level (approved and drafts) before review, and review only approved ones.");
            Require(second.Notice == SelfStudyNotices.NewQuestionsPreparing && queue.Jobs.Count == 2,
                "A session that had to make do must say new questions are being prepared, and queue them.");

            await AnswerAll(studentId, second);
            var evidence = Convert.ToString(await Scalar(cn, $"SELECT string_agg(detail_json->>'scored', ',' ORDER BY id) FROM student_learning_evidence WHERE student_id={studentId} AND source='SelfStudy'"));
            Require(evidence == "5,1", "AI drafts and review must not count toward the profile's score.");

            // 5. A report, an edit and an approval each stop a draft being served.
            var drafts = second.Items.Where(i => i.Source == SelfStudySources.AiDraft).ToList();
            await Ask(async db =>
            {
                await new ReportSelfStudyQuestionCommandHandler(db, new SignedIn(studentId), new Clock()).Handle(new(drafts[0].Id, "Ambiguous", null), default);
                return true;
            });
            Require(Servable().Count == 2, "A reported draft must stop being served at once.");

            // The coordinator's view: the two filters, the report without its sender, "made by the system", and closing the report.
            var reportedVersion = await Ask(db => db.SelfStudyItems.Where(i => i.Id == drafts[0].Id).Select(i => i.QuestionVersionId).SingleAsync());
            var aiPage = await Ask(db => new GetCatalogDirectoryHandler(db, coordinatorUser).Handle(
                new GetCatalogDirectoryQuery { BankType = BankType.Practice, OriginKind = CatalogDirectoryOrigins.SelfStudyAi }, default));
            Require(aiPage.TotalCount == 3 && aiPage.Items.All(e => e.Item!.SelfStudyGenerated && e.Item.CreatedByName == ""),
                "The self-study AI filter must list the three drafts, marked as made by the system and without the student's name.");
            var reportedPage = await Ask(db => new GetCatalogDirectoryHandler(db, coordinatorUser).Handle(
                new GetCatalogDirectoryQuery { BankType = BankType.Practice, OriginKind = CatalogDirectoryOrigins.Reported }, default));
            Require(reportedPage.TotalCount == 1 && reportedPage.Items[0].Item!.Id == reportedVersion
                    && reportedPage.Items[0].Item!.StudentReports is [{ Reason: "Ambiguous" }], "The reported filter must show the report.");
            var plain = await Ask(db => new GetCatalogDirectoryHandler(db, coordinatorUser).Handle(
                new GetCatalogDirectoryQuery { BankType = BankType.Practice, OriginKind = "Manual" }, default));
            Require(plain.TotalCount == 6 && plain.Items.All(e => !e.Item!.SelfStudyGenerated && e.Item.CreatedByName == "AI coordinator"),
                "Coordinator questions must keep their author and no self-study mark.");
            var closed = await Ask(db => new ResolveStudentReportsHandler(db, coordinatorUser, new Clock()).Handle(
                new(BankType.Practice, reportedVersion), default));
            Require(closed == 1 && Servable().Count == 3, "Closing the report must serve the draft again.");
            Require(Convert.ToString(await Scalar(cn, $"SELECT status || ' ' || (resolved_by={coordinatorId}) FROM self_study_question_reports WHERE question_version_id={reportedVersion}")) == "Resolved true",
                "The report must be closed by the coordinator.");
            // Reported again by another student: hidden again. (The first student may report a question only once.)
            await Exec(cn, $"INSERT INTO self_study_question_reports(item_id,student_id,question_version_id,reason,status,created_at) SELECT id,{otherId},question_version_id,'Typo','Open',now() FROM self_study_items WHERE id={drafts[0].Id}");
            Require(Servable().Count == 2, "A new report must hide the draft again.");

            long VersionOf(SelfStudyItemDto item) => Ask(db => db.SelfStudyItems.Where(i => i.Id == item.Id).Select(i => i.QuestionVersionId).SingleAsync())
                .GetAwaiter().GetResult();
            var edited = VersionOf(drafts[1]);
            var entry = await Ask(db => new GetCatalogEntryHandler(db, coordinatorUser).Handle(new(BankType.Practice, $"q-{edited}"), default));
            var item = entry.Item!;
            await Ask(db => new SaveCatalogQuestionHandler(db, coordinatorUser).Handle(new(new CatalogQuestionInput
            {
                Id = item.Id, ExpectedUpdatedAt = item.UpdatedAt, BankType = BankType.Practice, SkillAreaId = grammar, SkillCode = "Grammar",
                Type = QuestionType.SingleChoice, Prompt = item.Prompt + " (edited)", TargetCefr = "A1", DetailLabel = item.DetailLabel,
                Options = [.. item.Options.Select(o => new CatalogOptionInput(o.OptionKey, o.Content, o.DisplayOrder, o.IsCorrect))],
                Explanation = item.Explanation, OriginKind = "AI", ContentJobId = item.ContentJobId,
            }), default));
            Require(Servable().Count == 1, "A draft a coordinator edited must stop being served until it is approved.");

            // Only the content the gate passed is served: a changed option stops a draft too, and the same content again lets it back.
            var lastDraft = VersionOf(drafts[2]);
            var firstOption = Convert.ToString(await Scalar(cn, $"SELECT content FROM question_version_options WHERE question_version_id={lastDraft} ORDER BY display_order LIMIT 1"))!;
            await Exec(cn, $"UPDATE question_version_options SET content=content || ' (changed)', updated_at=now() WHERE question_version_id={lastDraft} AND display_order=(SELECT min(display_order) FROM question_version_options WHERE question_version_id={lastDraft})");
            Require(Servable().Count == 0, "A draft whose option changed must stop being served.");
            await using (var restore = new NpgsqlCommand($"UPDATE question_version_options SET content=@content, updated_at=now() WHERE question_version_id={lastDraft} AND display_order=(SELECT min(display_order) FROM question_version_options WHERE question_version_id={lastDraft})", cn))
            {
                restore.Parameters.AddWithValue("content", firstOption);
                await restore.ExecuteNonQueryAsync();
            }
            Require(Servable().Count == 1, "A draft whose content is again what the gate passed must be served again.");

            // The existing approval, with the catalog's own check, releases the last draft as an ordinary approved question.
            var approved = VersionOf(drafts[2]);
            var approvedEntry = await Ask(db => new GetCatalogEntryHandler(db, coordinatorUser).Handle(new(BankType.Practice, $"q-{approved}"), default));
            var check = await Ask(db => new CheckCatalogEntryHandler(db, coordinatorUser, new Reviewer()).Handle(new(BankType.Practice, $"q-{approved}"), default));
            await Ask(db => new ApproveCatalogEntryHandler(db, coordinatorUser).Handle(
                new(BankType.Practice, $"q-{approved}", approvedEntry.Item!.UpdatedAt, check.Id, null), default));
            // And the edited one, skipping the check, as a coordinator may.
            var editedEntry = await Ask(db => new GetCatalogEntryHandler(db, coordinatorUser).Handle(new(BankType.Practice, $"q-{edited}"), default));
            await Ask(db => new ApproveCatalogEntryHandler(db, coordinatorUser).Handle(
                new(BankType.Practice, $"q-{edited}", editedEntry.Item!.UpdatedAt, 0, null, SkipAiCheck: true), default));
            Require(Servable().Count == 0, "Approved drafts must leave the draft pool.");
            var usable = await Ask(db => SelfStudyCatalog.UsableSets(db).CountAsync(s => s.Items.Any(i => i.QuestionVersionId == approved || i.QuestionVersionId == edited)));
            Require(usable == 2, "Approved AI questions must be served as approved ones.");

            // The AI decision reads all it needs in one statement, and reads what the database holds.
            var stateNow = DateTimeOffset.UtcNow;
            counter.Reset();
            var state = await Ask(db => SelfStudyAiData.CellStateAsync(db, studentId, "Grammar", "A1", [grammar], 0, stateNow, default));
            Require(counter.Statements == 1, $"The AI decision must read what it needs in one statement, it was {counter.Statements}.");
            async Task<object?> At(string sql)
            {
                await using var command = new NpgsqlCommand(sql, cn);
                command.Parameters.AddWithValue("now", stateNow);
                command.Parameters.AddWithValue("day", SelfStudyAiData.DayStart(stateNow));
                return await command.ExecuteScalarAsync();
            }
            var jobsOf = $"FROM content_jobs WHERE kind='{SelfStudyAiNames.JobKind}'";
            var draftsInCell = Convert.ToInt32(await At($"""
                SELECT count(*) FROM question_content_versions q JOIN content_jobs j ON j.id=q.content_job_id AND j.kind='{SelfStudyAiNames.JobKind}'
                WHERE q.deleted_at IS NULL AND q.review_status='Draft' AND q.sealed_at IS NULL AND q.stimulus_version_id IS NULL
                  AND q.type='SingleChoice' AND q.skill_area_id={grammar} AND q.target_cefr='A1'
                """));
            var jobsToday = Convert.ToInt32(await At($"SELECT count(*) {jobsOf} AND requested_by={studentId} AND created_at >= @day AND status <> 'Failed'"));
            var cellBusy = Convert.ToBoolean(await At($"SELECT EXISTS(SELECT 1 {jobsOf} AND status IN ('Queued','Processing') AND lease_until > @now AND idempotency_key LIKE 'self-study:Grammar:A1:%')"));
            var lastFailure = await At($"SELECT max(finished_at) {jobsOf} AND status='Failed' AND error_code IS DISTINCT FROM '{SelfStudyAiNames.LeaseExpired}' AND finished_at IS NOT NULL");
            Require(jobsToday >= 1 && cellBusy && draftsInCell >= 1, $"The scenario must have jobs today, a busy cell and a draft: {jobsToday}, {cellBusy}, {draftsInCell}.");
            Require(state.DraftsInCell == draftsInCell && state.StudentJobsToday == jobsToday && state.CellBusy == cellBusy
                    && state.LastProviderFailureAt?.UtcDateTime == (lastFailure as DateTime?)?.ToUniversalTime(),
                $"The AI decision read {state}, the database holds drafts {draftsInCell}, jobs today {jobsToday}, busy {cellBusy}, last failure {lastFailure}.");
            Console.WriteLine($"MEASURE: self-study AI decision read in {counter.Statements} statement");

            // 6. A job whose lease ran out is closed, and two requests at once for the same skill and level make one job.
            await Exec(cn, "UPDATE content_jobs SET lease_until=now() - interval '1 minute' WHERE status='Queued'");
            var cellBefore = Convert.ToInt64(await Scalar(cn, "SELECT count(*) FROM content_jobs"));
            var race = await Task.WhenAll(
                Ask(db => SelfStudyAiScheduler.TryQueueAsync(db, policy, queue, studentId, "Grammar", "A1", 0, 0, [grammar], [], DateTimeOffset.UtcNow, default)),
                Ask(db => SelfStudyAiScheduler.TryQueueAsync(db, policy, queue, otherId, "Grammar", "A1", 0, 0, [grammar], [], DateTimeOffset.UtcNow, default)));
            Require(race.Count(d => d == SelfStudyAiDecision.Queue) == 1 && race.Count(d => d == SelfStudyAiDecision.Busy) == 1,
                $"Two requests at once must make one job, got {string.Join(',', race)}.");
            Require(Convert.ToInt64(await Scalar(cn, "SELECT count(*) FROM content_jobs")) == cellBefore + 1, "Exactly one job must have been added.");
            Require(Convert.ToString(await Scalar(cn, "SELECT string_agg(error_code, ',') FROM content_jobs WHERE status='Failed'")) == SelfStudyAiNames.LeaseExpired,
                "The job whose lease ran out must be closed as expired.");

            Console.WriteLine($"MEASURE: self-study AI job: {jobStatements} statements to write, check and save 3 drafts");
            Console.WriteLine("PASS: self-study AI on PostgreSQL 17: background check queues one job; drafts saved through the catalog writer and real triggers with a gate record and no review; served as new questions at the level, never reviewed, never in the profile's score; a report, an edit or an approval stops serving; approval with and without the check; a dead job is closed; one job per skill and level under concurrent requests.");
        }
        finally
        {
            await Exec(admin, "DROP DATABASE \"" + name + "\" WITH (FORCE)");
        }
    }

    private static void Require(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
    private static async Task<object?> Scalar(NpgsqlConnection cn, string sql) { await using var c = new NpgsqlCommand(sql, cn); return await c.ExecuteScalarAsync(); }
    private static async Task Exec(NpgsqlConnection cn, string sql) { await using var c = new NpgsqlCommand(sql, cn); await c.ExecuteNonQueryAsync(); }
}
