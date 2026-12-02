using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

internal static class NativeCatalogAcceptance
{
    // Intentionally fixed, isolated test listener. No .env or shared DB input is accepted.
    private const string Server = "Host=127.0.0.1;Port=55439;Username=catalog_test;Database=postgres;Timeout=10;CommandTimeout=60;Pooling=false";

    /// <summary>Only the round-trip budget of catalog review, for quick runs while optimising it.</summary>
    public static async Task<int> RunReviewBudgetAsync()
    {
        await using var admin = new NpgsqlConnection(Server);
        await admin.OpenAsync();
        await NativeCatalogReviewBudget.RunAsync(admin);
        return 0;
    }

    /// <summary>Only the scenario that completes ended sessions.</summary>
    public static async Task<int> RunSessionCompletionAsync()
    {
        await using var admin = new NpgsqlConnection(Server);
        await admin.OpenAsync();
        var dataDirectory = Convert.ToString(await Scalar(admin, "SHOW data_directory"))!.Replace('\\', '/');
        Require(dataDirectory.EndsWith("/helix-catalog-v2-native/data", StringComparison.OrdinalIgnoreCase), "Refusing a server outside the dedicated temporary cluster.");
        await NativeSessionCompletionAcceptance.RunAsync(admin);
        return 0;
    }

    /// <summary>Only the delete-with-contents scenarios (program, course, class), which make their own database.</summary>
    public static async Task<int> RunAcademicDeletionAsync()
    {
        await using var admin = new NpgsqlConnection(Server);
        await admin.OpenAsync();
        var dataDirectory = Convert.ToString(await Scalar(admin, "SHOW data_directory"))!.Replace('\\', '/');
        Require(dataDirectory.EndsWith("/helix-catalog-v2-native/data", StringComparison.OrdinalIgnoreCase), "Refusing a server outside the dedicated temporary cluster.");
        await NativeAcademicDeletionAcceptance.RunAsync(admin);
        return 0;
    }

    /// <summary>Only the self-study scenario, which makes its own database.</summary>
    public static async Task<int> RunSelfStudyAsync()
    {
        await using var admin = new NpgsqlConnection(Server);
        await admin.OpenAsync();
        var dataDirectory = Convert.ToString(await Scalar(admin, "SHOW data_directory"))!.Replace('\\', '/');
        Require(dataDirectory.EndsWith("/helix-catalog-v2-native/data", StringComparison.OrdinalIgnoreCase), "Refusing a server outside the dedicated temporary cluster.");
        await NativeSelfStudyAcceptance.RunAsync(admin);
        return 0;
    }

    /// <summary>Only the self-study AI scenario (scripted AI, no network), which makes its own database.</summary>
    public static async Task<int> RunSelfStudyAiAsync()
    {
        await using var admin = new NpgsqlConnection(Server);
        await admin.OpenAsync();
        var dataDirectory = Convert.ToString(await Scalar(admin, "SHOW data_directory"))!.Replace('\\', '/');
        Require(dataDirectory.EndsWith("/helix-catalog-v2-native/data", StringComparison.OrdinalIgnoreCase), "Refusing a server outside the dedicated temporary cluster.");
        await NativeSelfStudyAiAcceptance.RunAsync(admin);
        return 0;
    }

    public static async Task<int> RunAsync()
    {
        await using var admin = new NpgsqlConnection(Server);
        await admin.OpenAsync();
        var dataDirectory = Convert.ToString(await Scalar(admin, "SHOW data_directory"))!.Replace('\\', '/');
        Require(dataDirectory.EndsWith("/helix-catalog-v2-native/data", StringComparison.OrdinalIgnoreCase), "Refusing a server outside the dedicated temporary cluster.");
        var name = "helix_catalog_acceptance_" + Guid.NewGuid().ToString("N");
        await Exec(admin, "CREATE DATABASE \"" + name + "\"");
        var connection = new NpgsqlConnectionStringBuilder(Server) { Database = name }.ConnectionString;
        try
        {
            await using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options);
            var migrations = db.Database.GetMigrations().ToArray();
            var foundation = Array.FindIndex(migrations, x => x.EndsWith("_AddQuestionCatalogFoundation", StringComparison.Ordinal));
            Require(foundation > 0, "Foundation migration not found.");
            await db.GetService<IMigrator>().MigrateAsync(migrations[foundation - 1]);
            // The two accounts are written with SQL, not through the model: the schema is stopped before the catalog migration,
            // and the model has since gained user columns (such as security_version) that this older schema does not have.
            long coordinatorId, studentId;
            await using (var seed = new NpgsqlConnection(connection))
            {
                await seed.OpenAsync();
                coordinatorId = Convert.ToInt64(await Scalar(seed, "INSERT INTO users(full_name,email,role) VALUES('Catalog Coordinator','catalog-coordinator@example.invalid','coordinator') RETURNING user_id"));
                studentId = Convert.ToInt64(await Scalar(seed, "INSERT INTO users(full_name,email,role) VALUES('Catalog Student','catalog-student@example.invalid','student') RETURNING user_id"));
            }
            var coordinator = new { Id = coordinatorId };
            var student = new { Id = studentId };
            var skill = await db.SkillAreas.FirstOrDefaultAsync(s => s.Name == "Grammar");
            if (skill is null) { skill = new SkillArea { Name = "Grammar" }; db.SkillAreas.Add(skill); }
            await db.SaveChangesAsync();
            var placement = new QuestionBank { Name = "Synthetic Placement", Type = BankType.Placement, OwnerId = coordinator.Id };
            var practice = new QuestionBank { Name = "Synthetic Curated Practice", Type = BankType.Practice, OwnerId = coordinator.Id };
            var workspace = new QuestionBank { Name = "Student Workspace", Type = BankType.Practice, OwnerId = student.Id };
            db.QuestionBanks.AddRange(placement, practice, workspace); await db.SaveChangesAsync();
            var legacy = new Question
            {
                BankId = placement.Id,
                SkillAreaId = skill.Id,
                Content = "Legacy question",
                Level = CourseLevel.Beginner,
                CreatedBy = coordinator.Id,
                AudioStorageKey = "tests/legacy.ogg",
                AudioTranscript = "Legacy transcript",
                Options = [new() { Content = "Right", IsCorrect = true, Order = 0 }, new() { Content = "Wrong", Order = 1 }]
            };
            db.Questions.Add(legacy); await db.SaveChangesAsync();
            var assessment = new Assessment { Title = "Legacy test", BankId = placement.Id, CreatedBy = coordinator.Id, Purpose = AssessmentPurpose.Placement, Status = AssessmentStatus.Published, TimeLimitMinutes = 30 };
            db.Assessments.Add(assessment); await db.SaveChangesAsync();
            db.AssessmentQuestions.Add(new() { AssessmentId = assessment.Id, QuestionId = legacy.Id });
            var attempt = new AssessmentAttempt { AssessmentId = assessment.Id, StudentId = student.Id, Status = AttemptStatus.Graded, TotalScore = 1, MaxScore = 1, Percent = 100 };
            db.AssessmentAttempts.Add(attempt); await db.SaveChangesAsync();
            db.AttemptAnswers.Add(new() { AttemptId = attempt.Id, QuestionId = legacy.Id, SelectedOptionIds = "[" + legacy.Options.First().Id + "]", IsCorrect = true, ScoreAwarded = 1 });
            db.AssessmentResults.Add(new() { AttemptId = attempt.Id, AssessmentId = assessment.Id, StudentId = student.Id, TotalScore = 1, MaxScore = 1, Percent = 100, SkillScores = "{}" });
            await db.SaveChangesAsync();
            await using var cn = new NpgsqlConnection(connection); await cn.OpenAsync();
            var before = await LegacyDigest(cn);
            await Exec(cn, "INSERT INTO \"__EFMigrationsHistory\" VALUES('99999999999999_UnknownTestOnly','10.0.4')");
            try { await db.Database.MigrateAsync(); throw new InvalidOperationException("Unknown baseline was accepted."); }
            catch (PostgresException e) when (e.MessageText.Contains("DATABASE_BASELINE_MISMATCH", StringComparison.Ordinal)) { }
            Require(await Scalar(cn, "SELECT to_regclass('public.catalog_banks')::text") is DBNull, "Failed migration left catalog DDL behind.");
            await Exec(cn, "DELETE FROM \"__EFMigrationsHistory\" WHERE \"MigrationId\"='99999999999999_UnknownTestOnly'");
            await db.Database.MigrateAsync();
            Require(!db.Database.HasPendingModelChanges(), "EF model and migration snapshot differ.");
            Require(before == await LegacyDigest(cn), "Migration changed legacy questions, options, answers or results.");
            Require(Convert.ToInt64(await Scalar(cn, "SELECT count(*) FROM question_content_versions WHERE review_status='LegacyUnreviewed' AND target_cefr IS NULL")) == 1, "Legacy content was incorrectly promoted.");
            Require(Convert.ToInt64(await Scalar(cn, "SELECT count(*) FROM catalog_banks")) == 2, "Student bank was promoted to a managed catalog.");
            await MustFail(cn, $"INSERT INTO catalog_banks(bank_id,status,managed_by,created_at,updated_at) VALUES({workspace.Id},'Active',{coordinator.Id},now(),now())", "QUESTION_SCOPE_MISMATCH");
            await Exec(cn, "UPDATE catalog_banks SET status='Active'");
            var objective = Convert.ToInt64(await Scalar(cn, $"INSERT INTO learning_objectives(code,skill_area_id,label_en,label_vi,is_active,created_at,updated_at) VALUES('grammar.test',{skill.Id},'Test objective','Muc tieu',true,now(),now()) RETURNING id"));
            var topic = Convert.ToInt64(await Scalar(cn, "INSERT INTO content_topics(code,label_en,label_vi,is_active,created_at,updated_at) VALUES('school','School','Truong hoc',true,now(),now()) RETURNING id"));
            var childObjective = Convert.ToInt64(await Scalar(cn, $"INSERT INTO learning_objectives(code,skill_area_id,parent_id,label_en,label_vi,is_active,created_at,updated_at) VALUES('grammar.child',{skill.Id},{objective},'Child','Nhanh',true,now(),now()) RETURNING id"));
            await MustFail(cn, $"UPDATE learning_objectives SET parent_id={childObjective} WHERE id={objective}", "CATALOG_TAXONOMY_CYCLE");
            foreach (var kind in new[] { "Reading", "Listening" })
            {
                var stimulus = Convert.ToInt64(await Scalar(cn, $"INSERT INTO content_stimuli(stimulus_key,bank_id,kind,status,created_at,updated_at) VALUES('{kind}',{placement.Id},'{kind}','Active',now(),now()) RETURNING id"));
                var media = kind == "Reading" ? "'A school notice.',NULL,NULL" : "NULL,'tests/group.ogg','The club starts at three.'";
                var stimulusVersion = Convert.ToInt64(await Scalar(cn, $"INSERT INTO content_stimulus_versions(stimulus_id,stimulus_key,version_number,kind,title,content_format,body_schema_version,text,audio_storage_key,transcript,content_hash,created_at,updated_at) VALUES({stimulus},'{kind}',1,'{kind}','School activity','PlainText',1,{media},'',now(),now()) RETURNING id"));
                var set = Convert.ToInt64(await Scalar(cn, $"INSERT INTO question_set_versions(set_key,version_number,bank_id,stimulus_version_id,title,instructions,review_status,eligibility_status,content_hash,is_current_for_selection,created_by,created_at,updated_at) VALUES('{kind}',1,{placement.Id},{stimulusVersion},'Draft group','','Draft','Unvalidated','',false,{coordinator.Id},now(),now()) RETURNING id"));
                var memberIds = new List<long>();
                for (var index = 0; index < 3; index++)
                {
                    var logicalQuestion = Convert.ToInt64(await Scalar(cn, $"INSERT INTO questions(bank_id,skill_area_id,level,type,content,points,visibility,allow_practice_reuse,allowed_plays,created_by,is_active,created_at,updated_at) VALUES({placement.Id},{skill.Id},'beginner','single_choice','Independent grouped question',1,'placement_only',false,0,{coordinator.Id},true,now(),now()) RETURNING question_id"));
                    var family = Convert.ToInt64(await Scalar(cn, $"INSERT INTO question_families(code,protected_purpose,created_at,updated_at) VALUES('{kind}:{index}','Placement',now(),now()) RETURNING id"));
                    var version = Convert.ToInt64(await Scalar(cn, $"INSERT INTO question_content_versions(question_id,bank_id,skill_area_id,version_number,family_id,stimulus_version_id,type,prompt,instructions,target_cefr,payload_schema_version,payload_json,grading_policy_version,max_points,explanation_json,origin_kind,content_hash,review_status,eligibility_status,is_current_for_selection,created_by,created_at,updated_at) VALUES({logicalQuestion},{placement.Id},{skill.Id},1,{family},{stimulusVersion},'SingleChoice','Draft prompt','','A2',1,'{{}}','objective-v1',1,'{{\"en\":\"Evidence in the source.\"}}','Manual','','Draft','Unvalidated',false,{coordinator.Id},now(),now()) RETURNING id"));
                    memberIds.Add(version);
                    await Exec(cn, $"UPDATE question_content_versions SET prompt='Edited draft prompt' WHERE id={version}");
                    await Exec(cn, $"INSERT INTO question_version_options(question_version_id,option_key,content,is_correct,display_order,created_at,updated_at) VALUES({version},'a','Correct',true,0,now(),now()),({version},'b','Incorrect',false,1,now(),now()); INSERT INTO question_objectives(question_version_id,objective_id,is_primary,created_at,updated_at) VALUES({version},{objective},true,now(),now()); INSERT INTO question_topics(question_version_id,topic_id,created_at,updated_at) VALUES({version},{topic},now(),now()); INSERT INTO question_set_items(set_version_id,question_version_id,bank_id,display_order,created_at,updated_at) VALUES({set},{version},{placement.Id},{index},now(),now())");
                }
                await Exec(cn, $"UPDATE question_set_versions SET title='Edited draft group' WHERE id={set}");
                await MustFail(cn, $"UPDATE question_set_versions SET review_status='Approved' WHERE id={set}", "QUESTION_REVIEW_INCOMPLETE");
                await using (var seal = await cn.BeginTransactionAsync())
                {
                    await Exec(cn, $"UPDATE question_set_versions SET review_status='InReview' WHERE id={set}");
                    await using var rival = new NpgsqlConnection(connection); await rival.OpenAsync();
                    var childDelete = MustFail(rival, $"DELETE FROM question_set_items WHERE set_version_id={set}", "QUESTION_VERSION_IMMUTABLE");
                    await Task.Delay(200);
                    Require(!childDelete.IsCompleted, "Group membership write bypassed the pending seal lock.");
                    await seal.CommitAsync();
                    await childDelete;
                }
                await MustFail(cn, $"UPDATE question_content_versions SET prompt='Tampered' WHERE id={memberIds[0]}", "QUESTION_VERSION_IMMUTABLE");
                await MustFail(cn, $"DELETE FROM question_set_items WHERE set_version_id={set}", "QUESTION_VERSION_IMMUTABLE");
                await MustFail(cn, $"UPDATE content_stimulus_versions SET title='Tampered' WHERE id={stimulusVersion}", "CONTENT_SOURCE_IMMUTABLE");
                await MustFail(cn, $"INSERT INTO question_set_review_decisions(set_version_id,decision,reviewer_id,comment,content_hash,created_at,updated_at) SELECT id,'Approved',{student.Id},'Unauthorized',content_hash,now(),now() FROM question_set_versions WHERE id={set}", "QUESTION_REVIEW_INCOMPLETE");
                foreach (var v in memberIds)
                    await Exec(cn, $"INSERT INTO question_review_decisions(question_version_id,decision,reviewer_id,comment,content_hash,created_at,updated_at) SELECT id,'Approved',{coordinator.Id},'Checked',content_hash,now(),now() FROM question_content_versions WHERE id={v}; UPDATE question_content_versions SET review_status='Approved',eligibility_status='Pilot' WHERE id={v}");
                await Exec(cn, $"INSERT INTO question_set_review_decisions(set_version_id,decision,reviewer_id,comment,content_hash,created_at,updated_at) SELECT id,'Approved',{coordinator.Id},'Checked group',content_hash,now(),now() FROM question_set_versions WHERE id={set}; UPDATE question_set_versions SET review_status='Approved',eligibility_status='Pilot',is_current_for_selection=true WHERE id={set}");
                Require(!(bool)(await Scalar(cn, $"SELECT catalog_set_is_eligible({set})"))!, "Pilot leaked into regular selection.");
                Require((bool)(await Scalar(cn, $"SELECT catalog_set_is_eligible({set},true)"))!, "Explicit pilot mode should accept reviewed pilot content.");
                foreach (var v in memberIds) await Exec(cn, $"UPDATE question_content_versions SET eligibility_status='Eligible' WHERE id={v}");
                await Exec(cn, $"UPDATE question_set_versions SET eligibility_status='Eligible' WHERE id={set}");
                Require((bool)(await Scalar(cn, $"SELECT catalog_set_is_eligible({set})"))!, "Eligible group was rejected.");
                await Exec(cn, $"UPDATE question_content_versions SET eligibility_status='Suspended' WHERE id={memberIds[0]}");
                Require(!(bool)(await Scalar(cn, $"SELECT catalog_set_is_eligible({set})"))!, "Suspended member remained selectable through its group.");
                await MustFail(cn, $"UPDATE question_set_versions SET review_status='Draft' WHERE id={set}", "QUESTION_VERSION_IMMUTABLE");
                await Exec(cn, $"UPDATE question_content_versions SET eligibility_status='Eligible' WHERE id={memberIds[0]}");
                await NativeDeliveryAcceptance.RunAsync(cn, placement.Id, practice.Id, coordinator.Id, student.Id, skill.Id, set, stimulusVersion, kind);

            }
            await MustFail(cn, $"INSERT INTO content_stimuli(stimulus_key,bank_id,kind,origin_stimulus_id,status,created_at,updated_at) SELECT 'Cross-bank-derived',{practice.Id},kind,id,'Draft',now(),now() FROM content_stimuli WHERE stimulus_key='Reading'", "QUESTION_SCOPE_MISMATCH");
            // Same-bank membership is also enforced structurally, before review.
            await Exec(cn, $"INSERT INTO question_set_versions(set_key,version_number,bank_id,title,instructions,review_status,eligibility_status,content_hash,is_current_for_selection,created_by,created_at,updated_at) VALUES('foreign',1,{practice.Id},'Foreign','','Draft','Unvalidated','',false,{coordinator.Id},now(),now())");
            await MustFail(cn, $"INSERT INTO question_set_items(set_version_id,question_version_id,bank_id,display_order,created_at,updated_at) SELECT s.id,q.id,{practice.Id},0,now(),now() FROM question_set_versions s CROSS JOIN question_content_versions q WHERE s.set_key='foreign' AND q.question_id={legacy.Id} LIMIT 1", "FK_");
            await MustFail(cn, $"UPDATE learning_objectives SET code='changed-meaning' WHERE id={objective}", "QUESTION_VERSION_IMMUTABLE");
            // These two check what happens before their migration. Their schema probes cache a positive answer for the whole process,
            // so they run before any scenario that reaches the ledger or self-study through the application.
            await NativeLearningLedgerAcceptance.RunAsync(admin);
            await NativeSelfStudyAcceptance.RunAsync(admin);
            await NativeSelfStudyAiAcceptance.RunAsync(admin);
            await NativeStudyAcceptance.RunAsync(cn, practice.Id, coordinator.Id, student.Id, skill.Id, objective, topic);
            await NativeCatalogAuthoringAcceptance.RunAsync(db, coordinator.Id);
            await NativeCatalogDocumentAcceptance.RunAsync(db, coordinator.Id);
            await NativeCatalogLegacyAcceptance.RunAsync(db, assessment.Id);
            await NativeAiMemoryAcceptance.RunAsync(() => new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options));
            await NativeAcademicDeletionAcceptance.RunAsync(admin);
            await NativeSessionCompletionAcceptance.RunAsync(admin);
            // v3 first: it proves the "before the migration" behavior, which the schema probe's positive cache would hide once any publish ran.
            await NativeAdaptivePlacementAcceptance.RunV3Async(admin);
            await NativeAdaptivePlacementAcceptance.RunAsync(admin);
            await NativeCatalogReviewBudget.RunAsync(admin);
            Console.WriteLine("PASS: complete source migration chain on PostgreSQL 17; legacy rows preserved; editable drafts; grouped Reading/Listening; seal/review authorization; bank isolation; pilot/regular eligibility; suspended-member exclusion; concurrent seal/membership serialization; taxonomy cycles; unknown-baseline rollback.");
            return 0;
        }
        finally { await Exec(admin, "DROP DATABASE \"" + name + "\" WITH (FORCE)"); }
    }

    private static async Task<string> LegacyDigest(NpgsqlConnection cn)
    {
        var parts = new List<string>();
        foreach (var table in new[] { "questions", "question_options", "question_banks", "assessment_questions", "assessment_attempts", "attempt_answers", "assessment_results" })
            parts.Add(Convert.ToString(await Scalar(cn, $"SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),'[]'::jsonb)::text FROM {table} t"))!);
        return string.Join("\n", parts);
    }
    private static void Require(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
    private static async Task<object?> Scalar(NpgsqlConnection cn, string sql) { await using var c = new NpgsqlCommand(sql, cn); return await c.ExecuteScalarAsync(); }
    private static async Task Exec(NpgsqlConnection cn, string sql) { await using var c = new NpgsqlCommand(sql, cn); await c.ExecuteNonQueryAsync(); }
    private static async Task MustFail(NpgsqlConnection cn, string sql, string expected)
    {
        try { await Exec(cn, sql); }
        catch (PostgresException e) when (e.MessageText.Contains(expected, StringComparison.Ordinal) || e.ConstraintName?.Contains(expected, StringComparison.Ordinal) == true) { return; }
        throw new InvalidOperationException("Expected database rejection: " + expected);
    }
}
