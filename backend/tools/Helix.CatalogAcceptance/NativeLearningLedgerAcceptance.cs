using System.Text.Json;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

/// <summary>
/// The learning evidence ledger on a real PostgreSQL database: the schema probe before and after the migration, every rule
/// the table enforces, the append-only trigger, the recorder, and the skill state built from the ledger (including repairing a
/// damaged state and concurrent refreshes). It makes its own database and must run before any scenario that touches the ledger
/// through the application, because the schema probe caches a positive answer for the life of the process.
/// </summary>
internal static class NativeLearningLedgerAcceptance
{
    internal static async Task RunAsync(NpgsqlConnection admin)
    {
        var name = "helix_ledger_acceptance_" + Guid.NewGuid().ToString("N");
        await Exec(admin, "CREATE DATABASE \"" + name + "\"");
        var connection = new NpgsqlConnectionStringBuilder(admin.ConnectionString) { Database = name }.ConnectionString;
        ApplicationDbContext Open() => new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options);
        try
        {
            var now = DateTimeOffset.UtcNow;

            // 1. Before the migration the ledger is reported missing and nothing is recorded or built; after it, it is present.
            await using (var db = Open())
            {
                var migrations = db.Database.GetMigrations().ToArray();
                var ledgerMigration = Array.FindIndex(migrations, x => x.EndsWith("_AddStudentLearningEvidence", StringComparison.Ordinal));
                Require(ledgerMigration > 0, "The ledger migration was not found.");
                await db.GetService<IMigrator>().MigrateAsync(migrations[ledgerMigration - 1]);
                Require(!await db.HasLearningLedgerSchemaAsync(), "The ledger must be reported missing before its migration.");
                Require(!await LearningEvidenceRecorder.AddAsync(db, Draft(1, "early", CompanionSkills.Grammar), now, default),
                    "Nothing may be recorded before the ledger exists.");
                Require(await LearningStateWriter.RefreshAsync(db, 1, now, default) == LearningStateOutcome.SchemaMissing,
                    "No state may be built before the ledger exists.");
                await db.Database.MigrateAsync();
                Require(await db.HasLearningLedgerSchemaAsync(), "The ledger must be reported present after its migration.");
            }

            long a, b;
            await using (var db = Open())
            {
                var learner = new User { FullName = "Ledger learner", Email = $"ledger-a-{Guid.NewGuid():N}@example.test", Role = UserRole.Student, Status = UserStatus.Active };
                var other = new User { FullName = "Ledger other", Email = $"ledger-b-{Guid.NewGuid():N}@example.test", Role = UserRole.Student, Status = UserStatus.Active };
                db.Users.AddRange(learner, other);
                await db.SaveChangesAsync();
                a = learner.Id;
                b = other.Id;
            }

            // 2. The recorder: the same event twice in one unit of work, and again in a later one, writes a single row.
            var grammar = Draft(a, "placement:1:Grammar", CompanionSkills.Grammar, EvidenceFinality.Final, 0.8m, "B1",
                detail: "{\"bands\":[{\"level\":\"B1\",\"count\":4}]}");
            await using (var db = Open())
            {
                Require(await LearningEvidenceRecorder.AddAsync(db, grammar, now, default), "A new event must be recorded.");
                Require(!await LearningEvidenceRecorder.AddAsync(db, grammar, now, default), "The same event twice in one unit of work must write once.");
                await db.SaveChangesAsync();
            }
            await using (var db = Open())
            {
                Require(!await LearningEvidenceRecorder.AddAsync(db, grammar, now, default), "An event already in the ledger must not be written again.");
                Require(await LearningEvidenceRecorder.AddAsync(db, Draft(a, "placement:1:Vocabulary", CompanionSkills.Vocabulary,
                    EvidenceFinality.Provisional, 0.4m, needsRecheck: true), now, default), "A provisional row must be recorded.");
                Require(await LearningEvidenceRecorder.AddAsync(db, Draft(a, "placement:1:Reading", CompanionSkills.Reading,
                    EvidenceFinality.Engagement, null), now, default), "An engagement row must be recorded.");
                await db.SaveChangesAsync();
            }
            await using (var db = Open())
            {
                var rows = await db.LearningEvidenceLedger.AsNoTracking().Where(e => e.StudentId == a).OrderBy(e => e.Id).ToListAsync();
                Require(rows.Count == 3, $"Three rows were expected, found {rows.Count}.");
                Require(rows.Select(r => r.Weight).SequenceEqual([1.0m, 0.5m, 0m]), "The policy weights were not stored.");
                Require(rows[0].CefrBand == "B1" && rows[1].CefrBand is null && !rows[0].NeedsRecheck && rows[1].NeedsRecheck, "Band and re-check flag were not stored.");
                Require(rows[2].ScoreRatio is null, "An engagement row must carry no score.");
                using var detail = JsonDocument.Parse(rows[0].DetailJson);
                Require(detail.RootElement.GetProperty("bands")[0].GetProperty("count").GetInt32() == 4, "The detail JSON did not round-trip.");
            }

            // 3. Every rule the table enforces.
            await using var cn = new NpgsqlConnection(connection);
            await cn.OpenAsync();
            await MustFail(cn, Insert(a, "bad-skill", skill: "Cooking"), "ck_student_learning_evidence_skill");
            await MustFail(cn, Insert(a, "bad-finality", finality: "Bogus"), "ck_student_learning_evidence_finality");
            await MustFail(cn, Insert(a, "bad-range", score: "1.5"), "ck_student_learning_evidence_score_range");
            await MustFail(cn, Insert(a, "bad-engagement", finality: "Engagement", score: "0.5", weight: "0", band: "NULL"), "ck_student_learning_evidence_shape");
            await MustFail(cn, Insert(a, "bad-unscored", score: "NULL"), "ck_student_learning_evidence_shape");
            await MustFail(cn, Insert(a, "bad-zero-weight", finality: "Provisional", weight: "0", band: "NULL"), "ck_student_learning_evidence_shape");
            await MustFail(cn, Insert(a, "bad-band-provisional", finality: "Provisional", band: "'B1'"), "ck_student_learning_evidence_band");
            await MustFail(cn, Insert(a, "bad-band", band: "'Z9'"), "ck_student_learning_evidence_band");
            await MustFail(cn, Insert(a, "bad-detail", detail: "'[]'"), "ck_student_learning_evidence_detail_object");
            await MustFail(cn, Insert(a, "bad-source", source: "''"), "ck_student_learning_evidence_text_present");
            await MustFail(cn, Insert(a, "", skill: "Grammar"), "ck_student_learning_evidence_text_present");
            await MustFail(cn, Insert(999999999, "bad-student"), "FK_student_learning_evidence_users_student_id");
            await MustFail(cn, Insert(a, "placement:1:Grammar"), "IX_student_learning_evidence_idempotency_key");
            await Exec(cn, Insert(a, "valid-final", skill: "Listening"));
            await Exec(cn, Insert(a, "valid-engagement", finality: "Engagement", score: "NULL", weight: "0", band: "NULL"));

            // 4. The ledger only grows.
            await MustFail(cn, "UPDATE student_learning_evidence SET weight = 2 WHERE student_id = " + a, "LEARNING_EVIDENCE_IMMUTABLE");
            await MustFail(cn, "DELETE FROM student_learning_evidence WHERE student_id = " + a, "LEARNING_EVIDENCE_IMMUTABLE");
            await MustFail(cn, "TRUNCATE student_learning_evidence", "LEARNING_EVIDENCE_IMMUTABLE");
            Require(Convert.ToInt64(await Scalar(cn, "SELECT count(*) FROM student_learning_evidence WHERE student_id = " + a)) == 5, "A refused change must leave the ledger intact.");
            Require(Convert.ToInt64(await Scalar(cn, "SELECT count(*) FROM pg_indexes WHERE tablename = 'student_learning_evidence' AND indexname IN ('IX_student_learning_evidence_idempotency_key','IX_student_learning_evidence_student_id_occurred_at','IX_student_learning_evidence_student_id_skill_finality')")) == 3,
                "The three ledger indexes were not created.");

            // 5. The skill state is built from the ledger. A student with no evidence gets no row.
            await using (var db = Open())
            {
                Require(await LearningStateWriter.RefreshAsync(db, a, now, default) == LearningStateOutcome.Written, "The state of a student with evidence must be written.");
                Require(await LearningStateWriter.RefreshAsync(db, b, now, default) == LearningStateOutcome.NoEvidence, "A student with no evidence must get no state.");
            }
            var built = await StoredState(Open, a);
            Require(!await HasMemory(Open, b), "A student with no evidence must not get a memory row.");
            using (var state = JsonDocument.Parse(built))
            {
                var skills = state.RootElement.GetProperty("skills").EnumerateArray().ToDictionary(s => s.GetProperty("skill").GetString()!);
                Require(state.RootElement.GetProperty("version").GetInt32() == 2 && state.RootElement.GetProperty("ledgerRows").GetInt32() == 5, "State version or ledger row count is wrong.");
                Require(skills["Grammar"].GetProperty("measured").GetProperty("band").GetString() == "B1", "The placement level was not carried into the state.");
                Require(skills["Vocabulary"].GetProperty("status").GetString() == "Emerging" && skills["Vocabulary"].GetProperty("measured").ValueKind == JsonValueKind.Null,
                    "A provisional row must move the score but never set a level.");
                Require(skills["Reading"].GetProperty("status").GetString() == "NoData" && skills["Reading"].GetProperty("evidenceCount").GetInt32() == 1,
                    "An engagement row must count as evidence without a score.");
                Require(skills["Speaking"].GetProperty("status").GetString() == "NoData", "A skill with no evidence must stay unknown.");
            }

            // 6. A damaged state is repaired by a rebuild, and a rebuild is repeatable.
            await Exec(cn, "UPDATE student_ai_memories SET \"SkillMasteryJson\" = '{}' WHERE \"StudentId\" = " + a); // this older table keeps its PascalCase columns
            await using (var db = Open())
            {
                var rebuilt = await LearningStateRebuilder.RebuildAsync(db, null, 0, 100, now, default);
                Require(rebuilt == new RebuildLearningStateResult(1, 0, 0, null), $"The rebuild must repair exactly the student with evidence, got {rebuilt}.");
            }
            Require(await StoredState(Open, a) == built, "A rebuild must give the same state as the first build.");
            await using (var db = Open()) await LearningStateRebuilder.RebuildAsync(db, a, 0, 100, now, default);
            Require(await StoredState(Open, a) == built, "Rebuilding twice must give the same state.");

            // 7. Refreshes at the same moment. The store retries a collision up to three times, so as many as three writers on one
            //    row all succeed. More than that may leave the last one out (it reports Failed, the ledger is untouched and a rebuild repairs
            //    it), but nothing may throw and the saved state must stay whole. Each refresh has its own clock, so each really collides.
            async Task<LearningStateOutcome[]> RefreshTogetherAsync(int writers, int firstSecond) =>
                await Task.WhenAll(Enumerable.Range(firstSecond, writers).Select(async second =>
                {
                    await using var db = Open();
                    return await LearningStateWriter.RefreshAsync(db, a, now.AddSeconds(second), default);
                }));
            var three = await RefreshTogetherAsync(3, 1);
            Require(three.All(r => r == LearningStateOutcome.Written), "Three concurrent refreshes must all succeed: " + string.Join(",", three));
            var many = await RefreshTogetherAsync(8, 10);
            Require(many.Contains(LearningStateOutcome.Written) && many.All(r => r is LearningStateOutcome.Written or LearningStateOutcome.Failed),
                "Many concurrent refreshes must write the state and never throw: " + string.Join(",", many));
            using (var raced = JsonDocument.Parse(await StoredState(Open, a)))
                Require(raced.RootElement.GetProperty("ledgerRows").GetInt32() == 5 && raced.RootElement.GetProperty("version").GetInt32() == 2,
                    "Concurrent refreshes must leave one consistent state.");

            // 8. A state built from more evidence than the ledger now holds is never overwritten by an older one.
            await Exec(cn, "UPDATE student_ai_memories SET \"SkillMasteryJson\" = '{\"version\":2,\"ledgerRows\":999}' WHERE \"StudentId\" = " + a);
            await using (var db = Open())
            {
                Require(await LearningStateWriter.RefreshAsync(db, a, now, default) == LearningStateOutcome.Superseded, "An older state must not replace a newer one.");
            }
            Require((await StoredState(Open, a)).Contains("999", StringComparison.Ordinal), "The newer state was overwritten.");

            Console.WriteLine("PASS: learning evidence ledger on PostgreSQL 17; schema probe before and after the migration; every table rule; append-only trigger (update, delete, truncate); recorder idempotency; skill state, rebuild repair and concurrent refresh.");
        }
        finally { await Exec(admin, "DROP DATABASE \"" + name + "\" WITH (FORCE)"); }
    }

    private static LearningEvidenceDraft Draft(long student, string key, string skill, EvidenceFinality finality = EvidenceFinality.Final,
        decimal? score = 0.5m, string? band = null, bool needsRecheck = false, string? detail = null) =>
        new(student, EvidenceSources.Placement, "att-1", skill, finality, score, DateTimeOffset.UtcNow.AddMinutes(-1), key,
            null, band, needsRecheck, detail);

    /// <summary>A raw INSERT with every column spelled, so one rule at a time can be broken.</summary>
    private static string Insert(long student, string key, string skill = "Grammar", string finality = "Final", string score = "0.8",
        string weight = "1.0", string band = "NULL", string detail = "'{}'", string source = "'Placement'") =>
        $"INSERT INTO student_learning_evidence(student_id,source,source_ref,skill,finality,score_ratio,weight,cefr_band,detail_json,occurred_at,idempotency_key) " +
        $"VALUES({student},{source},'raw','{skill}','{finality}',{score},{weight},{band},{detail}::jsonb,now(),'{key}')";

    private static async Task<string> StoredState(Func<ApplicationDbContext> open, long student)
    {
        await using var db = open();
        return (await db.StudentAiMemories.AsNoTracking().SingleAsync(m => m.StudentId == student)).SkillMasteryJson;
    }

    private static async Task<bool> HasMemory(Func<ApplicationDbContext> open, long student)
    {
        await using var db = open();
        return await db.StudentAiMemories.AsNoTracking().AnyAsync(m => m.StudentId == student);
    }

    private static void Require(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
    private static async Task<object?> Scalar(NpgsqlConnection cn, string sql) { await using var c = new NpgsqlCommand(sql, cn); return await c.ExecuteScalarAsync(); }
    private static async Task Exec(NpgsqlConnection cn, string sql) { await using var c = new NpgsqlCommand(sql, cn); await c.ExecuteNonQueryAsync(); }

    private static async Task MustFail(NpgsqlConnection cn, string sql, string expected)
    {
        try { await Exec(cn, sql); }
        catch (PostgresException e) when (e.MessageText.Contains(expected, StringComparison.Ordinal) || e.ConstraintName?.Contains(expected, StringComparison.Ordinal) == true) { return; }
        catch (PostgresException e) { throw new InvalidOperationException($"Expected '{expected}' but the database said: {e.MessageText} ({e.ConstraintName})"); }
        throw new InvalidOperationException("Expected database rejection: " + expected);
    }
}
