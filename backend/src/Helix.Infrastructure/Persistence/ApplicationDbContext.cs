using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AiFeedback;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Features.Enrollments.Common;
using Helix.Domain.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Helix.Infrastructure.Services;
using Npgsql;

namespace Helix.Infrastructure.Persistence;

public partial class ApplicationDbContext : DbContext, IApplicationDbContext
{
    public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options)
        : base(options)
    {
    }

    public void DiscardTrackedChanges() => ChangeTracker.Clear();

    public Task<bool> IsExerciseAssetInUseAsync(string key, CancellationToken cancellationToken = default) =>
        // Assignment JSON is jsonb, while template JSON is text. Search decoded
        // JSON values so escaped Vietnamese filenames also retain their files.
        Database.SqlQuery<bool>($"""
            SELECT (
                EXISTS (SELECT 1 FROM assignment_exercises
                    WHERE source_key = {key}
                       OR jsonb_path_exists(jsonb_build_array(pages_json, question_images_json, draft_json),
                           '$.** ? (@ == $asset)', jsonb_build_object('asset', {key})))
                OR EXISTS (SELECT 1 FROM exercise_templates
                    WHERE source_key = {key}
                       OR jsonb_path_exists(jsonb_build_array(pages_json::jsonb, question_images_json::jsonb, draft_json::jsonb),
                           '$.** ? (@ == $asset)', jsonb_build_object('asset', {key})))
            ) AS "Value"
            """).SingleAsync(cancellationToken);

    // Module 1: Users & Auth
    public DbSet<User> Users => Set<User>();
    public DbSet<ImportBatch> ImportBatches => Set<ImportBatch>();
    public DbSet<ImportBatchRow> ImportBatchRows => Set<ImportBatchRow>();
    public DbSet<BulkImportRequest> BulkImportRequests => Set<BulkImportRequest>();
    public DbSet<LearningProfile> LearningProfiles => Set<LearningProfile>();
    public DbSet<GoogleCalendarConnection> GoogleCalendarConnections => Set<GoogleCalendarConnection>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

    // Module 2: Academic Structure
    public DbSet<Domain.Entities.Program> Programs => Set<Domain.Entities.Program>();
    public DbSet<Course> Courses => Set<Course>();
    public DbSet<CourseAttendancePolicy> CourseAttendancePolicies => Set<CourseAttendancePolicy>();
    public DbSet<Class> Classes => Set<Class>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<TimetableConfiguration> TimetableConfigurations => Set<TimetableConfiguration>();
    public DbSet<SessionMaterial> SessionMaterials => Set<SessionMaterial>();

    // Module 3: Enrollment & Attendance
    public DbSet<Enrollment> Enrollments => Set<Enrollment>();
    public DbSet<AttendanceRecord> AttendanceRecords => Set<AttendanceRecord>();
    public DbSet<AttendanceExport> AttendanceExports => Set<AttendanceExport>();
    public async Task ExecuteAttendanceExportAsync(long ownerId, Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default)
    {
        await Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var transaction = await Database.BeginTransactionAsync(cancellationToken);
            var key = FormattableString.Invariant($"attendance-export:{ownerId}");
            await Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0))", cancellationToken);
            await operation(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        });
    }

    // Module 4: Materials
    public DbSet<SkillArea> SkillAreas => Set<SkillArea>();
    public DbSet<Material> Materials => Set<Material>();
    public DbSet<MaterialFolder> MaterialFolders => Set<MaterialFolder>();
    public DbSet<ClassMaterial> ClassMaterials => Set<ClassMaterial>();

    public async Task ExecuteMaterialLibraryAsync(long ownerId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default)
    {
        // All library mutations use the same transaction-scoped lock, including
        // folder moves and attachment snapshots. Do not automatically replay cloud uploads.
        await Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var transaction = await Database.BeginTransactionAsync(cancellationToken);
            var lockKey = FormattableString.Invariant($"material-library:{ownerId}");
            await Database.ExecuteSqlInterpolatedAsync(
                $"SELECT pg_advisory_xact_lock(hashtextextended({lockKey}, 0))", cancellationToken);
            await operation(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        });
    }

    // Module 5: Assignments & Grading
    public DbSet<Assignment> Assignments => Set<Assignment>();
    public DbSet<AssignmentFileDeletion> AssignmentFileDeletions => Set<AssignmentFileDeletion>();
    public DbSet<AssignmentExercise> AssignmentExercises => Set<AssignmentExercise>();
    public DbSet<ExerciseTemplate> ExerciseTemplates => Set<ExerciseTemplate>();
    public DbSet<AssetOperationLog> AssetOperationLogs => Set<AssetOperationLog>();
    public DbSet<ExerciseResponseDraft> ExerciseResponseDrafts => Set<ExerciseResponseDraft>();
    public DbSet<AssignmentAttachment> AssignmentAttachments => Set<AssignmentAttachment>();
    public DbSet<Submission> Submissions => Set<Submission>();
    public DbSet<SubmissionFile> SubmissionFiles => Set<SubmissionFile>();
    public DbSet<ClassMessage> ClassMessages => Set<ClassMessage>();
    public DbSet<ClassMessageAttachment> ClassMessageAttachments => Set<ClassMessageAttachment>();
    public DbSet<Grade> Grades => Set<Grade>();
    public DbSet<GradeComment> GradeComments => Set<GradeComment>();
    public DbSet<ExerciseQuestionFeedback> ExerciseQuestionFeedbacks => Set<ExerciseQuestionFeedback>();
    public DbSet<ExerciseQuestionTopic> ExerciseQuestionTopics => Set<ExerciseQuestionTopic>();
    public DbSet<ExerciseQuestionFeedbackVersion> ExerciseQuestionFeedbackVersions => Set<ExerciseQuestionFeedbackVersion>();
    public DbSet<SubmissionAiFeedback> SubmissionAiFeedbacks => Set<SubmissionAiFeedback>();

    // Module 6: Notifications & Outbox
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<OutboxEmailJob> OutboxEmailJobs => Set<OutboxEmailJob>();

    // Versioned learning delivery; legacy assessment records remain readable.
    public DbSet<PlacementBlueprintVersion> PlacementBlueprintVersions => Set<PlacementBlueprintVersion>();
    public DbSet<StudySession> StudySessions => Set<StudySession>();
    public DbSet<PlacementItemPresentation> PlacementItemPresentations => Set<PlacementItemPresentation>();
    public DbSet<PlacementResultFeedback> PlacementResultFeedback => Set<PlacementResultFeedback>();
    public DbSet<StudentProficiencySummary> StudentProficiencySummaries => Set<StudentProficiencySummary>();
    public DbSet<SelfStudySession> SelfStudySessions => Set<SelfStudySession>();
    public DbSet<SelfStudyItem> SelfStudyItems => Set<SelfStudyItem>();
    public DbSet<SelfStudyQuestionReport> SelfStudyQuestionReports => Set<SelfStudyQuestionReport>();
    public DbSet<DailyStudyPlan> DailyStudyPlans => Set<DailyStudyPlan>();
    public DbSet<DeliveryBlock> DeliveryBlocks => Set<DeliveryBlock>();
    public DbSet<DeliveryItem> DeliveryItems => Set<DeliveryItem>();
    public DbSet<DeliveryResponseDraft> DeliveryResponseDrafts => Set<DeliveryResponseDraft>();
    public DbSet<DeliveryResponse> DeliveryResponses => Set<DeliveryResponse>();
    public DbSet<ResponseSelectedOption> ResponseSelectedOptions => Set<ResponseSelectedOption>();
    public DbSet<ResponseEvaluation> ResponseEvaluations => Set<ResponseEvaluation>();
    public DbSet<ContentAudioAccess> ContentAudioAccesses => Set<ContentAudioAccess>();
    public DbSet<StudentContentExposure> StudentContentExposures => Set<StudentContentExposure>();

    public DbSet<AssessmentDeliveryConfig> AssessmentDeliveryConfigs => Set<AssessmentDeliveryConfig>();
    public DbSet<AttemptDeliverySnapshot> AttemptDeliverySnapshots => Set<AttemptDeliverySnapshot>();
    public DbSet<ResultEstimate> ResultEstimates => Set<ResultEstimate>();

    public DbSet<LearningActivityVersion> LearningActivityVersions => Set<LearningActivityVersion>();
    public DbSet<LearningActivityStep> LearningActivitySteps => Set<LearningActivityStep>();
    public DbSet<LearningActivityReviewDecision> LearningActivityReviewDecisions => Set<LearningActivityReviewDecision>();
    public DbSet<StudentLearningPlan> StudentLearningPlans => Set<StudentLearningPlan>();
    public DbSet<StudentPlanStep> StudentPlanSteps => Set<StudentPlanStep>();

    // Module 7: Audit
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<AuditLogArchive> AuditLogArchives => Set<AuditLogArchive>();
    // Module 7: Assessments (Placement / ClassTest / Practice, 3 logical banks, 1 schema)
    public DbSet<LearningObjective> LearningObjectives => Set<LearningObjective>();
    public DbSet<ContentTopic> ContentTopics => Set<ContentTopic>();
    public DbSet<CatalogBank> CatalogBanks => Set<CatalogBank>();
    public DbSet<SourceDocumentVersion> SourceDocumentVersions => Set<SourceDocumentVersion>();
    public DbSet<SourceSegment> SourceSegments => Set<SourceSegment>();
    public DbSet<ContentStimulus> ContentStimuli => Set<ContentStimulus>();
    public DbSet<ContentStimulusVersion> ContentStimulusVersions => Set<ContentStimulusVersion>();
    public DbSet<QuestionFamily> QuestionFamilies => Set<QuestionFamily>();
    public DbSet<ContentJob> ContentJobs => Set<ContentJob>();
    public DbSet<ContentQualityCheck> ContentQualityChecks => Set<ContentQualityCheck>();
    public DbSet<ContentJobSource> ContentJobSources => Set<ContentJobSource>();
    public DbSet<ContentSourceReference> ContentSourceReferences => Set<ContentSourceReference>();

    private static volatile bool placementSchemaConfirmed;

    public async Task<bool> HasPlacementCompletionSchemaAsync(CancellationToken cancellationToken = default)
    {
        // Tables are only ever added, so a positive answer holds until restart (same reasoning as the catalog probe
        // below); a negative answer is never cached. Every placement request used to pay a database round-trip here.
        if (placementSchemaConfirmed) return true;
        var present = await Database.SqlQueryRaw<bool>("""
            SELECT to_regclass('public.placement_item_presentations') IS NOT NULL
               AND to_regclass('public.placement_result_feedback') IS NOT NULL AS "Value"
            """).SingleAsync(cancellationToken);
        if (present) placementSchemaConfirmed = true;
        return present;
    }

    private static volatile bool cancelSchemaConfirmed;

    public async Task<bool> HasPlacementCancelSchemaAsync(CancellationToken cancellationToken = default)
    {
        // The constraint only ever widens, so a positive answer holds until restart; a negative one is never cached, so
        // applying the migration is noticed without a restart.
        if (cancelSchemaConfirmed) return true;
        var present = await Database.SqlQueryRaw<bool>("""
            SELECT EXISTS (SELECT 1 FROM pg_constraint
              WHERE conname = 'ck_attempts_status' AND conrelid = to_regclass('public.assessment_attempts')
                AND pg_get_constraintdef(oid) LIKE '%cancelled%') AS "Value"
            """).SingleAsync(cancellationToken);
        if (present) cancelSchemaConfirmed = true;
        return present;
    }

    private static volatile bool placementV3SchemaConfirmed;

    public async Task<bool> HasPlacementV3SchemaAsync(CancellationToken cancellationToken = default)
    {
        // The guard function only ever widens, so a positive answer holds until restart; a negative one is never cached.
        if (placementV3SchemaConfirmed) return true;
        var present = await Database.SqlQueryRaw<bool>(
            "SELECT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'guard_placement_item_presentation' AND prosrc LIKE '%adaptive-placement-rule-v3%') AS \"Value\"")
            .SingleAsync(cancellationToken);
        if (present) placementV3SchemaConfirmed = true;
        return present;
    }

    private static volatile bool ledgerSchemaConfirmed;

    public async Task<bool> HasLearningLedgerSchemaAsync(CancellationToken cancellationToken = default)
    {
        // The table is only ever added to, so a positive answer holds until restart; a negative one is never cached, so
        // applying the migration is noticed without a restart.
        if (ledgerSchemaConfirmed) return true;
        var present = await Database.SqlQueryRaw<bool>(
            "SELECT to_regclass('public.student_learning_evidence') IS NOT NULL AS \"Value\"").SingleAsync(cancellationToken);
        if (present) ledgerSchemaConfirmed = true;
        return present;
    }

    private static volatile bool proficiencySummarySchemaConfirmed;

    public async Task<bool> HasProficiencySummarySchemaAsync(CancellationToken cancellationToken = default)
    {
        // The table is only ever added, so a positive answer holds until restart; a negative one is never cached, so applying the
        // migration is noticed without a restart.
        if (proficiencySummarySchemaConfirmed) return true;
        var present = await Database.SqlQueryRaw<bool>(
            "SELECT to_regclass('public.student_proficiency_summaries') IS NOT NULL AS \"Value\"").SingleAsync(cancellationToken);
        if (present) proficiencySummarySchemaConfirmed = true;
        return present;
    }

    private static volatile bool selfStudySchemaConfirmed;

    public async Task<bool> HasSelfStudySchemaAsync(CancellationToken cancellationToken = default)
    {
        // The tables are only ever added, so a positive answer holds until restart; a negative one is never cached, so applying
        // the migration is noticed without a restart.
        if (selfStudySchemaConfirmed) return true;
        var present = await Database.SqlQueryRaw<bool>("""
            SELECT to_regclass('public.self_study_sessions') IS NOT NULL
               AND to_regclass('public.self_study_items') IS NOT NULL
               AND to_regclass('public.self_study_question_reports') IS NOT NULL AS "Value"
            """).SingleAsync(cancellationToken);
        if (present) selfStudySchemaConfirmed = true;
        return present;
    }

    private static volatile bool listeningDictationSchemaConfirmed;

    public async Task<bool> HasListeningDictationSchemaAsync(CancellationToken cancellationToken = default)
    {
        // The table is only ever added, so a positive answer holds until restart; a negative one is never cached, so applying
        // the migration is noticed without a restart.
        if (listeningDictationSchemaConfirmed) return true;
        var present = await Database.SqlQueryRaw<bool>(
            "SELECT to_regclass('public.listening_dictation_attempts') IS NOT NULL AS \"Value\"").SingleAsync(cancellationToken);
        if (present) listeningDictationSchemaConfirmed = true;
        return present;
    }

    private static volatile bool listeningQuizIdSchemaConfirmed;

    public async Task<bool> HasListeningQuizIdSchemaAsync(CancellationToken cancellationToken = default)
    {
        // A column is only ever added, so a positive answer holds until restart; a negative one is never cached.
        if (listeningQuizIdSchemaConfirmed) return true;
        var present = await Database.SqlQueryRaw<bool>("""
            SELECT EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'listening_quiz_attempts' AND column_name = 'quiz_id') AS "Value"
            """).SingleAsync(cancellationToken);
        if (present) listeningQuizIdSchemaConfirmed = true;
        return present;
    }

    public async Task<long> InsertListeningQuizAttemptWithoutQuizIdAsync(
        ListeningQuizAttempt attempt, CancellationToken cancellationToken = default)
    {
        // Not composed (no Single/First): an INSERT cannot be wrapped in the SELECT EF would put around it.
        var ids = await Database.SqlQuery<long>($"""
            INSERT INTO listening_quiz_attempts
              (student_id, video_id, total_questions, first_try_correct, final_correct, answers_json, created_at)
            VALUES ({attempt.StudentId}, {attempt.VideoId}, {attempt.TotalQuestions}, {attempt.FirstTryCorrect},
                    {attempt.FinalCorrect}, CAST({attempt.AnswersJson} AS jsonb), {attempt.CreatedAt})
            RETURNING id AS "Value"
            """).ToListAsync(cancellationToken);
        return ids[0];
    }

    private static volatile bool dailyPlanSchemaConfirmed;

    public async Task<bool> HasDailyPlanSchemaAsync(CancellationToken cancellationToken = default)
    {
        // As for the self-study tables: a positive answer holds until restart, a negative one is never cached.
        if (dailyPlanSchemaConfirmed) return true;
        var present = await Database.SqlQueryRaw<bool>("""
            SELECT to_regclass('public.daily_study_plans') IS NOT NULL AS "Value"
            """).SingleAsync(cancellationToken);
        if (present) dailyPlanSchemaConfirmed = true;
        return present;
    }

    public async Task ExecuteSelfStudyAsync(long studentId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default)
    {
        // As in a placement session, nothing carries on after a failed save (the whole transaction is rolled back), so the
        // savepoints EF would put around every save are only extra round trips between two taps of the student.
        var savepoints = Database.AutoSavepointsEnabled;
        Database.AutoSavepointsEnabled = false;
        try
        {
            await ExecuteInTransactionAsync(async token =>
            {
                // One writer per student: two tabs cannot open two sessions or count one answer twice.
                var key = FormattableString.Invariant($"self-study:student:{studentId}");
                await Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key},0))", token);
                await operation(token);
            }, cancellationToken);
        }
        catch (DbUpdateException e) when (e.InnerException is PostgresException { SqlState: "23505" or "40001" or "40P01" })
        {
            throw new ConflictException("The practice changed while saving. Refresh and try again.",
                Helix.Application.Features.SelfStudy.SelfStudyCodes.Changed);
        }
        finally { Database.AutoSavepointsEnabled = savepoints; }
    }

    private sealed class SelfStudyInsertedRow
    {
        public long SessionId { get; set; }
        public long ItemId { get; set; }
        public int Position { get; set; }
    }

    public async Task<bool> InsertSelfStudySessionAsync(SelfStudySession session, CancellationToken cancellationToken = default)
    {
        var items = session.Items.OrderBy(i => i.Position).ToList();
        // The items travel as one jsonb array whose keys are the column names; their snapshots are JSON text inside it, cast back to
        // jsonb on the way in, so what is stored is byte for byte what the entity holds.
        var itemsJson = System.Text.Json.JsonSerializer.Serialize(items.Select(i => new Dictionary<string, object?>
        {
            ["position"] = i.Position,
            ["question_version_id"] = i.QuestionVersionId,
            ["family_id"] = i.FamilyId,
            ["source"] = i.Source,
            ["is_review"] = i.IsReview,
            ["detail_label"] = i.DetailLabel,
            ["detail_label_key"] = i.DetailLabelKey,
            ["snapshot_json"] = i.SnapshotJson,
        }));
        var createdAt = session.CreatedAt.ToUniversalTime();
        var updatedAt = session.UpdatedAt.ToUniversalTime();
        try
        {
            // One statement, so one round trip and all-or-nothing: either the session and every item exist or nothing does.
            var rows = await Database.SqlQuery<SelfStudyInsertedRow>($"""
                WITH s AS (
                    INSERT INTO self_study_sessions (student_id, skill, practice_level, focus_label_key, reason_code, passage_json,
                        status, question_count, correct_count, created_at, updated_at)
                    VALUES ({session.StudentId}, {session.Skill}, {session.PracticeLevel}, {session.FocusLabelKey}, {session.ReasonCode},
                        CAST({session.PassageJson} AS jsonb), {session.Status}, {session.QuestionCount}, 0, {createdAt}, {updatedAt})
                    RETURNING id),
                i AS (
                    INSERT INTO self_study_items (session_id, "position", question_version_id, family_id, source, is_review,
                        detail_label, detail_label_key, snapshot_json)
                    SELECT s.id, x."position", x.question_version_id, x.family_id, x.source, x.is_review, x.detail_label,
                        x.detail_label_key, CAST(x.snapshot_json AS jsonb)
                    FROM s CROSS JOIN jsonb_to_recordset(CAST({itemsJson} AS jsonb)) AS x("position" int, question_version_id bigint,
                        family_id bigint, source text, is_review boolean, detail_label text, detail_label_key text, snapshot_json text)
                    RETURNING id, "position")
                SELECT (SELECT id FROM s) AS "SessionId", i.id AS "ItemId", i."position" AS "Position" FROM i
                """).ToListAsync(cancellationToken);
            if (rows.Count != items.Count)
                throw new InvalidOperationException("The self-study session was not saved with all its items.");

            session.Id = rows[0].SessionId;
            var byPosition = rows.ToDictionary(r => r.Position, r => r.ItemId);
            foreach (var item in items)
            {
                item.Id = byPosition[item.Position];
                item.SessionId = session.Id;
                item.Session = session;
            }
            return true;
        }
        catch (Exception e) when (IsSelfStudyWriteConflict(e))
        {
            return false;
        }
    }

    private static bool IsSelfStudyWriteConflict(Exception e)
    {
        for (var inner = e; inner is not null; inner = inner.InnerException!)
        {
            if (inner is PostgresException { SqlState: "23505" or "40001" or "40P01" }) return true;
            if (inner.InnerException is null) break;
        }
        return false;
    }

    public async Task<bool> RecordSelfStudyAnswerAsync(long studentId, long sessionId, long itemId, string selectedKeysJson,
        bool isCorrect, DateTimeOffset previousUpdatedAt, DateTimeOffset now, CancellationToken cancellationToken = default)
    {
        var correct = isCorrect ? 1 : 0;
        previousUpdatedAt = previousUpdatedAt.ToUniversalTime();
        now = now.ToUniversalTime();
        var inProgress = Helix.Application.Features.SelfStudy.SelfStudyStatuses.InProgress;
        // One statement, so one round trip and all-or-nothing: the rows are locked and checked first ("ok"), and both updates only
        // happen when that found them as they were read. A concurrent writer makes the check see the new row and find nothing.
        var written = await Database.ExecuteSqlInterpolatedAsync($"""
            WITH ok AS (
                SELECT s.id FROM self_study_sessions s
                JOIN self_study_items i ON i.session_id = s.id
                WHERE s.id = {sessionId} AND s.student_id = {studentId} AND s.status = {inProgress}
                  AND s.updated_at = {previousUpdatedAt} AND i.id = {itemId} AND i.answered_at IS NULL
                FOR UPDATE OF s, i),
            bump AS (
                UPDATE self_study_sessions SET correct_count = correct_count + {correct}, updated_at = {now}
                WHERE id = {sessionId} AND EXISTS (SELECT 1 FROM ok) RETURNING id)
            UPDATE self_study_items SET selected_keys_json = CAST({selectedKeysJson} AS jsonb), is_correct = {isCorrect}, answered_at = {now}
            WHERE id = {itemId} AND EXISTS (SELECT 1 FROM ok)
            """, cancellationToken);
        return written == 1;
    }

    private static volatile bool exerciseTopicSchemaConfirmed;

    public async Task<bool> HasExerciseTopicSchemaAsync(CancellationToken cancellationToken = default)
    {
        // The table is only ever added, so a positive answer holds until restart; a negative one is never cached.
        if (exerciseTopicSchemaConfirmed) return true;
        var present = await Database.SqlQueryRaw<bool>(
            "SELECT to_regclass('public.exercise_question_topics') IS NOT NULL AS \"Value\"").SingleAsync(cancellationToken);
        if (present) exerciseTopicSchemaConfirmed = true;
        return present;
    }

    private static volatile bool catalogSchemaConfirmed;

    public async Task<bool> HasCatalogAuthoringSchemaAsync(CancellationToken cancellationToken = default)
    {
        // Columns and tables are only ever added, so once the probe reports a complete schema it stays complete until the
        // application restarts. A negative answer is never cached, so deploying the upgrade is noticed without a restart.
        if (catalogSchemaConfirmed) return true;
        var present = await Database.SqlQueryRaw<bool>("""
            SELECT EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema='public' AND table_name='question_content_versions' AND column_name='deleted_at')
              AND to_regclass('public.content_quality_checks') IS NOT NULL
            AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'source_document_versions' AND column_name = 'byte_size')
            AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'catalog_banks' AND column_name = 'legacy_placement_retired_at')
            AND to_regclass('public.question_detail_labels') IS NOT NULL AS "Value"
            """).SingleAsync(cancellationToken);
        if (present) catalogSchemaConfirmed = true;
        return present;
    }

    public Task ExecuteCatalogAuthoringAsync(Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default) =>
        ExecuteInTransactionAsync(async token =>
        {
            // A shared lock also serializes cross-bank duplicate checks and first initialization.
            // External AI/storage calls must complete before taking this short database lock.
            await Database.ExecuteSqlRawAsync(
                "SELECT pg_advisory_xact_lock(hashtextextended('helix:catalog-authoring', 0))", token);
            await operation(token);
        }, cancellationToken);

    public async Task ReloadCatalogSealedContentAsync(IReadOnlyCollection<long> setVersionIds, CancellationToken cancellationToken = default)
    {
        if (setVersionIds.Count == 0) return;
        var setIds = setVersionIds.ToArray();
        // Two reads for the whole group instead of a reload per set and per question: the stored values replace the tracked
        // ones and the entries return to Unchanged, which is what Reload does one entity at a time.
        var sets = await QuestionSetVersions.AsNoTracking().Where(s => setIds.Contains(s.Id)).ToArrayAsync(cancellationToken);
        var questionIds = await QuestionSetItems.AsNoTracking().Where(i => setIds.Contains(i.SetVersionId))
            .Select(i => i.QuestionVersionId).Distinct().ToArrayAsync(cancellationToken);
        var versions = await QuestionContentVersions.AsNoTracking().Where(q => questionIds.Contains(q.Id)).ToArrayAsync(cancellationToken);
        foreach (var stored in sets)
            Refresh(QuestionSetVersions.Local.Single(x => x.Id == stored.Id), stored);
        foreach (var stored in versions)
            if (QuestionContentVersions.Local.FirstOrDefault(x => x.Id == stored.Id) is { } tracked) Refresh(tracked, stored);
    }

    private void Refresh<T>(T tracked, T stored) where T : class
    {
        var entry = Entry(tracked);
        entry.CurrentValues.SetValues(stored);
        entry.OriginalValues.SetValues(stored);
        entry.State = EntityState.Unchanged;
    }

    public async Task ExecuteDolphinPondAsync(long studentId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default)
    {
        try
        {
            await ExecuteLockedAsync(async token =>
            {
                var key = FormattableString.Invariant($"dolphin-pond:student:{studentId}");
                await Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key},0))", token);
                await operation(token);
            }, cancellationToken);
        }
        catch (DbUpdateException e) when (e.InnerException is PostgresException { SqlState: "23505" or "40001" or "40P01" })
        {
            throw new ConflictException("The pond changed while saving. Refresh and try again.", "DOLPHIN_POND_CHANGED");
        }
    }

    public async Task ExecutePlacementSessionAsync(long studentId,Func<CancellationToken,Task> operation,CancellationToken cancellationToken=default)
    {
        // EF wraps every SaveChanges inside a transaction in a savepoint (two extra round trips each), so that a failed save leaves the
        // transaction usable. Nothing in a placement session carries on after a failed save: any failure ends the whole transaction, which is
        // rolled back. The savepoints cost a student about a quarter of the wait after pressing Next, so they are off here.
        var savepoints=Database.AutoSavepointsEnabled;
        Database.AutoSavepointsEnabled=false;
        try
        {
            await ExecuteInTransactionAsync(async token=>
            {
                var key=FormattableString.Invariant($"adaptive-placement:student:{studentId}");
                await Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key},0))",token);
                await operation(token);
            },cancellationToken);
        }
        catch(DbUpdateException e) when(e.InnerException is PostgresException p &&
            (p.SqlState is "23505" or "40001" or "40P01" || p.MessageText.StartsWith("DELIVERY_",StringComparison.Ordinal)))
        {throw new ConflictException("The test or question bank changed. Refresh the current test state and retry.","ADAPTIVE_CONTENT_CHANGED");}
        finally{Database.AutoSavepointsEnabled=savepoints;}
    }
    public DbSet<QuestionContentVersion> QuestionContentVersions => Set<QuestionContentVersion>();
    public DbSet<QuestionDetailLabel> QuestionDetailLabels => Set<QuestionDetailLabel>();
    public DbSet<QuestionVersionOption> QuestionVersionOptions => Set<QuestionVersionOption>();
    public DbSet<QuestionObjectiveLink> QuestionObjectiveLinks => Set<QuestionObjectiveLink>();
    public DbSet<QuestionTopicLink> QuestionTopicLinks => Set<QuestionTopicLink>();
    public DbSet<QuestionReviewDecision> QuestionReviewDecisions => Set<QuestionReviewDecision>();
    public DbSet<QuestionSetVersion> QuestionSetVersions => Set<QuestionSetVersion>();
    public DbSet<QuestionSetItem> QuestionSetItems => Set<QuestionSetItem>();
    public DbSet<QuestionSetReviewDecision> QuestionSetReviewDecisions => Set<QuestionSetReviewDecision>();
    public DbSet<QuestionBank> QuestionBanks => Set<QuestionBank>();
    public DbSet<Question> Questions => Set<Question>();
    public DbSet<QuestionOption> QuestionOptions => Set<QuestionOption>();
    public DbSet<Assessment> Assessments => Set<Assessment>();
    public DbSet<AssessmentQuestion> AssessmentQuestions => Set<AssessmentQuestion>();
    public DbSet<AssessmentAttempt> AssessmentAttempts => Set<AssessmentAttempt>();
    public DbSet<AttemptAnswer> AttemptAnswers => Set<AttemptAnswer>();
    public DbSet<AssessmentResult> AssessmentResults => Set<AssessmentResult>();

    // Module 8: AI Practice & Personalization
    public DbSet<StudentAiMemory> StudentAiMemories => Set<StudentAiMemory>();
    public DbSet<StudentLearningEvidence> LearningEvidenceLedger => Set<StudentLearningEvidence>();
    public DbSet<AiPracticeSession> AiPracticeSessions => Set<AiPracticeSession>();
    public DbSet<ListeningQuizAttempt> ListeningQuizAttempts => Set<ListeningQuizAttempt>();
    public DbSet<StudentListeningVideo> StudentListeningVideos => Set<StudentListeningVideo>();
    public DbSet<ListeningDictationAttempt> ListeningDictationAttempts => Set<ListeningDictationAttempt>();
    public DbSet<AiPracticeTurn> AiPracticeTurns => Set<AiPracticeTurn>();
    public DbSet<AssistantConversation> AssistantConversations => Set<AssistantConversation>();
    public DbSet<AssistantMessage> AssistantMessages => Set<AssistantMessage>();
    public DbSet<AssistantTurnMetric> AssistantTurnMetrics => Set<AssistantTurnMetric>();
    public DbSet<AiUsageEvent> AiUsageEvents => Set<AiUsageEvent>();
    public DbSet<MaintenanceSchedule> MaintenanceSchedules => Set<MaintenanceSchedule>();
    public DbSet<PracticeDeck> PracticeDecks => Set<PracticeDeck>();
    public DbSet<PracticeItem> PracticeItems => Set<PracticeItem>();
    public DbSet<DictationGameAttempt> DictationGameAttempts => Set<DictationGameAttempt>();

    // Dolphin pond
    public DbSet<StudentDolphin> StudentDolphins => Set<StudentDolphin>();
    public DbSet<DolphinLoginDay> DolphinLoginDays => Set<DolphinLoginDay>();
    public DbSet<VocabStudySession> VocabStudySessions => Set<VocabStudySession>();
    public DbSet<VocabTestAttempt> VocabTestAttempts => Set<VocabTestAttempt>();
    public DbSet<VocabWordProgress> VocabWordProgress => Set<VocabWordProgress>();
    public DbSet<DolphinCoinEntry> DolphinCoinEntries => Set<DolphinCoinEntry>();
    public DbSet<DolphinInventoryItem> DolphinInventoryItems => Set<DolphinInventoryItem>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.ApplyConfigurationsFromAssembly(typeof(ApplicationDbContext).Assembly);
    }

    public async Task ExecuteInTransactionAsync(
        Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default)
    {
        var strategy = Database.CreateExecutionStrategy();

        await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await Database.BeginTransactionAsync(cancellationToken);
            try
            {
                await operation(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }
            catch
            {
                await transaction.RollbackAsync(cancellationToken);
                throw;
            }
        });
    }

    // Serializable protects the file-key snapshot from concurrent attachment /
    // submission uploads. A serialization conflict must be retried by the caller
    // with a fresh context, not with entities already marked Deleted.
    public async Task ExecuteAssignmentDeletionAsync(Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default)
    {
        await Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var transaction = await Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, cancellationToken);
            try
            {
                await operation(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }
            catch (PostgresException exception) when (exception.SqlState is "40001" or "40P01")
            {
                throw new ConflictException("The assignment changed during deletion. Refresh and try again.", exception);
            }
        });
    }

    // Serializable for the same reason as an assignment delete, over a whole subtree: the storage-key snapshot and the
    // set-based deletes must see the same rows. The disposed transaction rolls back on any failure. A serialization failure
    // or deadlock (40001/40P01) is mapped here, inside the strategy: a set-based ExecuteDelete runs through EF's default
    // strategy, which wraps these transient errors in an InvalidOperationException, so the provider error may be the inner
    // one. A Restrict key tripped by a concurrent insert (23503) is not transient and is mapped by the handler.
    public async Task ExecuteAcademicDeletionAsync(Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default)
    {
        await Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var transaction = await Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, cancellationToken);
            try
            {
                await operation(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }
            catch (Exception exception) when ((exception as PostgresException ?? exception.InnerException as PostgresException)
                is { SqlState: "40001" or "40P01" })
            {
                throw new ConflictException("The record changed while it was being deleted. Refresh and try again.", exception,
                    Helix.Application.Features.Academic.Deletion.AcademicDeletionConflictCodes.Changed);
            }
        });
    }

    public async Task ExecuteSubmissionAsync(long assignmentId, long studentId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default)
    {
        async Task SaveWithPolicyLocks(CancellationToken token)
        {
            // Acquire locks only after uploads finish. They protect the final policy
            // read and insert from concurrent closure, deadline and enrollment edits.
            // Shared locks still allow different students to submit concurrently.
            await Database.ExecuteSqlInterpolatedAsync(
                $"SELECT 1 FROM assignments WHERE assignment_id = {assignmentId} FOR SHARE", token);
            await Database.ExecuteSqlInterpolatedAsync(
                $"SELECT 1 FROM enrollments WHERE student_id = {studentId} AND class_id = (SELECT class_id FROM assignments WHERE assignment_id = {assignmentId}) FOR SHARE", token);
            await operation(token);
        }

        // An enclosing unit of work owns its commit/rollback; do not begin a
        // nested PostgreSQL transaction or commit somebody else's transaction.
        if (Database.CurrentTransaction is not null)
            await SaveWithPolicyLocks(cancellationToken);
        else
            await ExecuteInTransactionAsync(SaveWithPolicyLocks, cancellationToken);
    }

    public Task ExecuteAssignmentRevisionAsync(long assignmentId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default) =>
        ExecuteLockedAsync(async token =>
        {
            // Serialize unpublishing with the FOR SHARE gate used by student submissions.
            // Read the submission count only after obtaining the parent lock.
            await Database.ExecuteSqlInterpolatedAsync(
                $"SELECT 1 FROM assignments WHERE assignment_id = {assignmentId} FOR UPDATE", token);
            await operation(token);
        }, cancellationToken);

    public Task ExecuteScheduledPublicationAsync(long assignmentId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default) => ExecuteAssignmentRevisionAsync(assignmentId, async token =>
        {
            // Keep the authorization and cancellation facts stable until publication commits.
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM classes WHERE class_id = (SELECT class_id FROM assignments WHERE assignment_id = {assignmentId}) FOR SHARE", token);
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM users WHERE user_id = (SELECT scheduled_publish_by FROM assignments WHERE assignment_id = {assignmentId}) FOR SHARE", token);
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM sessions WHERE session_id = (SELECT session_id FROM assignments WHERE assignment_id = {assignmentId}) FOR SHARE", token);
            await operation(token);
        }, cancellationToken);

    public Task ExecuteAttendanceAsync(long actorId, long sessionId, long studentId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default) =>
        ExecuteLockedAsync(async token =>
        {
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM users WHERE user_id = {actorId} FOR SHARE", token);
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM sessions WHERE session_id = {sessionId} FOR SHARE", token);
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM enrollments WHERE student_id = {studentId} AND class_id = (SELECT class_id FROM sessions WHERE session_id = {sessionId}) FOR SHARE", token);
            await operation(token);
        }, cancellationToken);

    public Task ExecuteClassEnrollmentAsync(long actorId, long sourceClassId, long targetClassId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default) =>
        ExecuteLockedAsync(async token =>
        {
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM users WHERE user_id = {actorId} FOR SHARE", token);
            // Lock parent rows in a stable order: serialize capacity decisions and
            // prevent concurrent session inserts while evaluating the first slot.
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM classes WHERE class_id IN ({sourceClassId}, {targetClassId}) ORDER BY class_id FOR UPDATE", token);
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM sessions WHERE class_id IN ({sourceClassId}, {targetClassId}) ORDER BY session_id FOR SHARE", token);
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM enrollments WHERE class_id IN ({sourceClassId}, {targetClassId}) ORDER BY enrollment_id FOR UPDATE", token);
            await operation(token);
        }, cancellationToken);

    public Task ExecuteAttendanceSheetAsync(long actorId, long sessionId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default) =>
        ExecuteLockedAsync(async token =>
        {
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM users WHERE user_id = {actorId} FOR SHARE", token);
            // Serialize whole-sheet edits against row saves, finalization and session changes.
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM sessions WHERE session_id = {sessionId} FOR UPDATE", token);
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM enrollments WHERE class_id = (SELECT class_id FROM sessions WHERE session_id = {sessionId}) ORDER BY enrollment_id FOR SHARE", token);
            await operation(token);
        }, cancellationToken);

    public Task LockUsersAsync(long[] userIds, CancellationToken cancellationToken = default)
    {
        var sortedUserIds = userIds.Distinct().OrderBy(id => id).ToArray();
        if (sortedUserIds.Length == 0) return Task.CompletedTask;

        return Database.ExecuteSqlInterpolatedAsync(
            $"SELECT 1 FROM users WHERE user_id = ANY({sortedUserIds}) ORDER BY user_id FOR UPDATE",
            cancellationToken);
    }

    public Task ExecuteAttendanceFinalizationAsync(long sessionId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default) =>
        ExecuteLockedAsync(async token =>
        {
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM sessions WHERE session_id = {sessionId} FOR SHARE", token);
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM enrollments WHERE class_id = (SELECT class_id FROM sessions WHERE session_id = {sessionId}) ORDER BY enrollment_id FOR SHARE", token);
            await operation(token);
        }, cancellationToken);

    public Task<int> CompleteEndedSessionAsync(long sessionId, DateTimeOffset completedAt,
        CancellationToken cancellationToken = default)
    {
        var now = PersistenceTimestamp.ToDatabasePrecision(completedAt.ToUniversalTime());
        return Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE sessions SET status = 'done', updated_at = {now} WHERE session_id = {sessionId} AND status = 'upcoming'",
            cancellationToken);
    }

    public Task<int> InsertMissingAttendanceAsync(long sessionId, long[] studentIds, DateTimeOffset recordedAt,
        CancellationToken cancellationToken = default)
    {
        var now = PersistenceTimestamp.ToDatabasePrecision(recordedAt.ToUniversalTime());
        // Deterministic insert order avoids competing workers locking unique keys
        // in opposite orders. Never overwrite an actual mentor decision.
        return Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO attendance_records (session_id, student_id, status, recorded_at, updated_at)
            SELECT {sessionId}, student_id, 'absent', {now}, {now}
            FROM unnest({studentIds}) AS roster(student_id)
            ORDER BY student_id
            ON CONFLICT (session_id, student_id) DO NOTHING
            """, cancellationToken);
    }

    // Auth token consumption: one statement consumes the link AND ends every session, so the
    // password change and the revocation commit or roll back together (no window where the
    // new password is set but old refresh tokens still work). The FOR UPDATE row lock is the
    // single-use gate: a racing submission waits, re-checks the token on the committed row
    // (now NULL) and matches nothing, so the loser gets a generic failure. Bumping
    // security_version makes every access token issued before the reset invalid. A link issued
    // before the account stopped being Active can no longer be consumed.
    public async Task<bool> ConsumePasswordResetTokenAsync(string tokenHash, string passwordHash, DateTimeOffset now,
        CancellationToken cancellationToken = default)
    {
        var timestamp = PersistenceTimestamp.ToDatabasePrecision(now.ToUniversalTime());
        var affected = await Database.ExecuteSqlInterpolatedAsync($"""
            WITH target AS (
                SELECT user_id
                FROM users
                WHERE password_reset_token = {tokenHash}
                  AND status = 'active'
                  AND password_reset_token_expires_at IS NOT NULL
                  AND password_reset_token_expires_at >= {timestamp}
                FOR UPDATE
            ),
            revoked AS (
                UPDATE refresh_tokens
                SET is_revoked = TRUE,
                    revoked_reason = 'compromised',
                    revoked_at = {timestamp}
                WHERE user_id IN (SELECT user_id FROM target)
                  AND is_revoked = FALSE
            )
            UPDATE users
            SET password_hash = {passwordHash},
                password_reset_token = NULL,
                password_reset_token_expires_at = NULL,
                failed_login_attempts = 0,
                lockout_end = NULL,
                security_version = users.security_version + 1,
                updated_at = {timestamp}
            FROM target
            WHERE users.user_id = target.user_id
            """, cancellationToken);

        return affected == 1;
    }

    // Set-based revocation: no tracked rows means the revoked_at concurrency token cannot
    // fail the caller when a refresh request rotates a token in parallel. The same statement
    // bumps security_version, so access tokens already issued stop working too.
    public Task<int> RevokeUserRefreshTokensAsync(long userId, string reason, DateTimeOffset now,
        CancellationToken cancellationToken = default)
    {
        var timestamp = PersistenceTimestamp.ToDatabasePrecision(now.ToUniversalTime());
        return Database.ExecuteSqlInterpolatedAsync($"""
            WITH bumped AS (
                UPDATE users
                SET security_version = security_version + 1
                WHERE user_id = {userId}
            )
            UPDATE refresh_tokens
            SET is_revoked = TRUE,
                revoked_reason = {reason},
                revoked_at = {timestamp}
            WHERE user_id = {userId}
              AND is_revoked = FALSE
            """, cancellationToken);
    }

    public async Task<GoogleIdentityBindResult> TryBindGoogleIdentityAsync(long userId, string googleSubject,
        DateTimeOffset now, CancellationToken cancellationToken = default)
    {
        var timestamp = PersistenceTimestamp.ToDatabasePrecision(now.ToUniversalTime());
        try
        {
            var bound = await Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE users
                SET google_id = {googleSubject},
                    updated_at = {timestamp}
                WHERE user_id = {userId}
                  AND google_id IS NULL
                """, cancellationToken);
            if (bound == 1)
            {
                return GoogleIdentityBindResult.Bound;
            }
        }
        catch (Exception exception) when (
            exception.GetBaseException() is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return GoogleIdentityBindResult.IdentityBoundToAnotherAccount;
        }

        // Not bound by this statement: a concurrent sign-in bound the account first. Same subject is fine.
        var current = await Users.AsNoTracking()
            .Where(user => user.Id == userId)
            .Select(user => user.GoogleId)
            .SingleOrDefaultAsync(cancellationToken);
        return string.Equals(current, googleSubject, StringComparison.Ordinal)
            ? GoogleIdentityBindResult.Bound
            : GoogleIdentityBindResult.AccountBoundToAnotherIdentity;
    }

    public Task ExecuteWithAdminRosterLockAsync(Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default) =>
        ExecuteInTransactionAsync(async token =>
        {
            await Database.ExecuteSqlRawAsync(
                "SELECT pg_advisory_xact_lock(hashtextextended('helix:admin-roster', 0))", token);
            await operation(token);
        }, cancellationToken);

    // Deletes, in bounded batches, rows of sessions that ended before the cutoff. A whole
    // rotation family shares session_expires_at, so reuse detection is never cut short for
    // a session that could still refresh.
    public Task<int> PurgeEndedRefreshSessionsAsync(DateTimeOffset endedBefore, int batchSize,
        CancellationToken cancellationToken = default)
    {
        var cutoff = PersistenceTimestamp.ToDatabasePrecision(endedBefore.ToUniversalTime());
        return Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM refresh_tokens
            WHERE token_id IN (
                SELECT token_id
                FROM refresh_tokens
                WHERE session_expires_at < {cutoff}
                ORDER BY token_id
                LIMIT {batchSize}
            )
            """, cancellationToken);
    }

    // Deletes, in bounded batches, the audit rows of one archived month after the archive file
    // was verified. The id bound keeps rows written later than the export out of the delete.
    public Task<int> PurgeArchivedAuditLogsAsync(DateTimeOffset periodStart, DateTimeOffset periodEnd,
        long lastAuditLogId, int batchSize, CancellationToken cancellationToken = default)
    {
        var start = PersistenceTimestamp.ToDatabasePrecision(periodStart.ToUniversalTime());
        var end = PersistenceTimestamp.ToDatabasePrecision(periodEnd.ToUniversalTime());
        return Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM audit_logs
            WHERE audit_log_id IN (
                SELECT audit_log_id
                FROM audit_logs
                WHERE created_at >= {start}
                  AND created_at < {end}
                  AND audit_log_id <= {lastAuditLogId}
                ORDER BY audit_log_id
                LIMIT {batchSize}
            )
            """, cancellationToken);
    }

    // Logout must close the whole rotation family atomically: a refresh may have committed
    // the successor token just before logout reads the old one. The recursive CTE walks
    // replaced_by_token, so both the presented token and any live successor are revoked in
    // the same statement. UNION (not UNION ALL) also makes a corrupted cycle harmless.
    // The walk may only start from a live token or from one rotated within the lost-response
    // window (the logout-vs-rotation race); an old rotated/terminal token that an attacker
    // holds must not be able to touch the live successors or bump security_version.
    // security_version is bumped only when the chain still had a live token (logging out an
    // already-ended session is a no-op), so the access token in hand dies with the session;
    // the user's other devices keep their refresh tokens and silently fetch a new access
    // token. Data-modifying CTEs see the pre-statement snapshot, so the EXISTS below still
    // sees the rows the UPDATE is about to revoke.
    public Task<int> RevokeRefreshTokenChainAsync(string tokenHash, string reason, DateTimeOffset now,
        CancellationToken cancellationToken = default)
    {
        var timestamp = PersistenceTimestamp.ToDatabasePrecision(now.ToUniversalTime());
        var recoveryCutoff = PersistenceTimestamp.ToDatabasePrecision(
            (now - AuthSessionPolicy.LostResponseRecoveryWindow).ToUniversalTime());
        return Database.ExecuteSqlInterpolatedAsync($"""
            WITH RECURSIVE session_tokens AS (
                SELECT token_id, replaced_by_token
                FROM refresh_tokens
                WHERE token = {tokenHash}
                  AND (is_revoked = FALSE
                       OR (revoked_reason = 'rotated' AND revoked_at >= {recoveryCutoff}))
                UNION
                SELECT rt.token_id, rt.replaced_by_token
                FROM refresh_tokens rt
                INNER JOIN session_tokens st ON rt.token = st.replaced_by_token
            ),
            bumped AS (
                UPDATE users
                SET security_version = security_version + 1
                WHERE user_id = (SELECT user_id FROM refresh_tokens WHERE token = {tokenHash})
                  AND EXISTS (
                      SELECT 1
                      FROM session_tokens st
                      INNER JOIN refresh_tokens live ON live.token_id = st.token_id
                      WHERE live.is_revoked = FALSE)
            )
            UPDATE refresh_tokens
            SET is_revoked = TRUE,
                revoked_reason = {reason},
                revoked_at = {timestamp}
            WHERE token_id IN (SELECT token_id FROM session_tokens)
              AND is_revoked = FALSE
            """, cancellationToken);
    }

    // Cooldown check, token write and email queueing in one statement. Two concurrent requests
    // both reach the UPDATE; the second waits on the row lock, then re-checks the condition
    // against the committed row (whose link is now fresh) and matches nothing, so it neither
    // replaces the token nor queues a second email. The INSERT only runs for an issued token;
    // the email expires with its link (AUTH-05).
    public async Task<bool> IssuePasswordResetAsync(long userId, string tokenHash, DateTimeOffset expiresAt,
        DateTimeOffset replaceOnlyIfExpiringBy, OutboxEmailJob email, DateTimeOffset now,
        CancellationToken cancellationToken = default)
    {
        var timestamp = PersistenceTimestamp.ToDatabasePrecision(now.ToUniversalTime());
        var expiry = PersistenceTimestamp.ToDatabasePrecision(expiresAt.ToUniversalTime());
        var cutoff = PersistenceTimestamp.ToDatabasePrecision(replaceOnlyIfExpiringBy.ToUniversalTime());

        var queued = await Database.ExecuteSqlInterpolatedAsync($"""
            WITH issued AS (
                UPDATE users
                SET password_reset_token = {tokenHash},
                    password_reset_token_expires_at = {expiry},
                    updated_at = {timestamp}
                WHERE user_id = {userId}
                  AND (password_reset_token_expires_at IS NULL
                       OR password_reset_token_expires_at <= {cutoff})
                RETURNING user_id
            )
            INSERT INTO outbox_email_jobs (to_email, subject, body, status, retry_count, expires_at, created_at, updated_at)
            SELECT {email.ToEmail}, {email.Subject}, {email.Body}, 'pending', 0, {expiry}, {timestamp}, {timestamp}
            FROM issued
            """, cancellationToken);

        return queued == 1;
    }

    public async Task<bool> ConsumeActivationTokenAsync(string tokenHash, string passwordHash, DateTimeOffset now,
        CancellationToken cancellationToken = default)
    {
        var timestamp = PersistenceTimestamp.ToDatabasePrecision(now.ToUniversalTime());
        var affected = await Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE users
            SET password_hash = {passwordHash},
                status = 'active',
                activation_token = NULL,
                activation_token_expires_at = NULL,
                updated_at = {timestamp}
            WHERE activation_token = {tokenHash}
              AND (status = 'pending' OR status = 'active')
              AND activation_token_expires_at IS NOT NULL
              AND activation_token_expires_at >= {timestamp}
            """, cancellationToken);

        return affected == 1;
    }

    public async Task<FailedLoginAttemptState?> RegisterFailedLoginAttemptAsync(long userId,
        int maxFailedAttempts, DateTimeOffset lockoutUntil, DateTimeOffset now,
        CancellationToken cancellationToken = default)
    {
        var timestamp = PersistenceTimestamp.ToDatabasePrecision(now.ToUniversalTime());
        var lockoutTimestamp = PersistenceTimestamp.ToDatabasePrecision(lockoutUntil.ToUniversalTime());

        var affected = await Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE users
            SET failed_login_attempts = CASE
                    WHEN lockout_end IS NOT NULL AND lockout_end <= {timestamp} THEN 1
                    ELSE failed_login_attempts + 1
                END,
                lockout_end = CASE
                    WHEN (CASE WHEN lockout_end IS NOT NULL AND lockout_end <= {timestamp}
                               THEN 1 ELSE failed_login_attempts + 1 END) >= {maxFailedAttempts}
                        THEN {lockoutTimestamp}
                    WHEN lockout_end IS NOT NULL AND lockout_end <= {timestamp} THEN NULL
                    ELSE lockout_end
                END,
                updated_at = {timestamp}
            WHERE user_id = {userId}
            """, cancellationToken);

        if (affected == 0)
        {
            return null;
        }

        return await Users.AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new FailedLoginAttemptState(u.FailedLoginAttempts, u.LockoutEnd))
            .SingleOrDefaultAsync(cancellationToken);
    }

    // Set-based update: bounded DTO-facing mutation should cost one roundtrip even when
    // the user has accumulated thousands of notifications.
    public Task<int> MarkAllNotificationsAsReadAsync(long userId, CancellationToken cancellationToken = default)
    {
        return Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE notifications
            SET is_read = TRUE
            WHERE user_id = {userId}
              AND is_read = FALSE
            """, cancellationToken);
    }

    public async Task<bool> ChangeAssistantFeedbackAsync(long conversationId, long messageId, short? previous, short? rating,
        DateTimeOffset? ratedAt, CancellationToken cancellationToken = default)
    {
        var changed = false;
        await ExecuteInTransactionAsync(async token =>
        {
            // The WHERE on the old vote makes the change a compare-and-swap, so two tabs voting at once cannot both count.
            var rows = await Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE assistant_messages
                SET feedback = CAST({rating} AS smallint), feedback_at = CAST({ratedAt} AS timestamp with time zone)
                WHERE message_id = {messageId}
                  AND conversation_id = {conversationId}
                  AND feedback IS NOT DISTINCT FROM CAST({previous} AS smallint)
                """, token);
            if (rows == 0) return;

            var up = (rating == 1 ? 1 : 0) - (previous == 1 ? 1 : 0);
            var down = (rating == -1 ? 1 : 0) - (previous == -1 ? 1 : 0);
            // Deliberately leaves updated_at alone (it is the conversation's concurrency token).
            await Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE assistant_conversations
                SET thumbs_up_count = GREATEST(0, thumbs_up_count + {up}),
                    thumbs_down_count = GREATEST(0, thumbs_down_count + {down})
                WHERE conversation_id = {conversationId}
                """, token);
            changed = true;
        }, cancellationToken);
        return changed;
    }

    // Outbox claiming is one atomic UPDATE per step, so two processor instances can never
    // hold the same job. FOR UPDATE SKIP LOCKED lets competing claimants take other rows
    // instead of queueing behind the same batch; the lease releases jobs abandoned by a
    // crashed instance, and the retry backoff is evaluated in the claim so a backlog of
    // failing jobs cannot delay fresh mail.
    public async Task<IReadOnlyList<OutboxEmailJob>> ClaimPendingOutboxJobsAsync(string claimantId,
        int batchSize, TimeSpan lease, DateTimeOffset now, CancellationToken cancellationToken = default)
    {
        var timestamp = PersistenceTimestamp.ToDatabasePrecision(now.ToUniversalTime());

        // A pending email whose link already expired is useless; dropping it also removes the
        // live-looking token from the table instead of leaving it there while the queue is stuck.
        await Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE outbox_email_jobs
            SET status = 'failed',
                body = {OutboxEmailProcessor.RemovedBody},
                last_error = 'Expired before delivery.',
                claimed_at = NULL,
                claimed_by = NULL,
                updated_at = {timestamp}
            WHERE status = 'pending'
              AND expires_at IS NOT NULL
              AND expires_at <= {timestamp}
            """, cancellationToken);

        await Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE outbox_email_jobs
            SET status = 'pending', claimed_at = NULL, claimed_by = NULL
            WHERE status = 'processing'
              AND claimed_at < {timestamp} - make_interval(secs => {lease.TotalSeconds})
            """, cancellationToken);

        await Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE outbox_email_jobs
            SET status = 'processing', claimed_at = {timestamp}, claimed_by = {claimantId}
            WHERE outbox_email_job_id IN (
                SELECT outbox_email_job_id
                FROM outbox_email_jobs
                WHERE status = 'pending'
                  -- OutboxEmailRetryPolicy: a job with a link is retried until it expires (dropped
                  -- above), one without a link a bounded number of times, with growing backoff.
                  AND retry_count < {OutboxEmailRetryPolicy.MaxAttempts}
                  AND (expires_at IS NOT NULL OR retry_count < {OutboxEmailRetryPolicy.MaxAttemptsWithoutExpiry})
                  AND (retry_count = 0 OR updated_at <= {timestamp} - make_interval(mins => CASE
                          WHEN retry_count = 1 THEN {OutboxEmailRetryPolicy.BackoffMinutes[0]}
                          WHEN retry_count = 2 THEN {OutboxEmailRetryPolicy.BackoffMinutes[1]}
                          WHEN retry_count = 3 THEN {OutboxEmailRetryPolicy.BackoffMinutes[2]}
                          WHEN retry_count = 4 THEN {OutboxEmailRetryPolicy.BackoffMinutes[3]}
                          ELSE {OutboxEmailRetryPolicy.MaxBackoffMinutes} END))
                ORDER BY retry_count, created_at, outbox_email_job_id
                LIMIT {batchSize}
                FOR UPDATE SKIP LOCKED)
            """, cancellationToken);

        return await OutboxEmailJobs
            .Where(job => job.ClaimedBy == claimantId && job.Status == OutboxEmailStatus.Processing)
            .OrderBy(job => job.RetryCount)
            .ThenBy(job => job.CreatedAt)
            .ThenBy(job => job.Id)
            .ToListAsync(cancellationToken);
    }

    public Task<int> HeartbeatOutboxClaimsAsync(string claimantId, DateTimeOffset now,
        CancellationToken cancellationToken = default)
    {
        var timestamp = PersistenceTimestamp.ToDatabasePrecision(now.ToUniversalTime());
        return Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE outbox_email_jobs
            SET claimed_at = {timestamp}
            WHERE claimed_by = {claimantId}
              AND status = 'processing'
            """, cancellationToken);
    }

    public Task<int> ReleaseOutboxClaimsAsync(string claimantId, CancellationToken cancellationToken = default)
    {
        return Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE outbox_email_jobs
            SET status = 'pending', claimed_at = NULL, claimed_by = NULL
            WHERE claimed_by = {claimantId}
              AND status = 'processing'
            """, cancellationToken);
    }

    public Task<int> HeartbeatSubmissionAiFeedbackClaimAsync(
        long feedbackId,
        string claimantId,
        DateTimeOffset now,
        CancellationToken cancellationToken = default)
    {
        var timestamp = PersistenceTimestamp.ToDatabasePrecision(now.ToUniversalTime());
        return Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE submission_ai_feedbacks
            SET claimed_at = {timestamp}
            WHERE ai_feedback_id = {feedbackId}
              AND claimed_by = {claimantId}
              AND generation_status = 'processing'
            """, cancellationToken);
    }

    public Task<int> ReleaseSubmissionAiFeedbackClaimAsync(
        long feedbackId,
        string claimantId,
        DateTimeOffset now,
        CancellationToken cancellationToken = default)
    {
        var timestamp = PersistenceTimestamp.ToDatabasePrecision(now.ToUniversalTime());
        return Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE submission_ai_feedbacks
            SET generation_status = 'pending',
                attempt_count = GREATEST(attempt_count - 1, 0),
                claimed_at = NULL,
                claimed_by = NULL,
                next_attempt_at = NULL,
                updated_at = {timestamp}
            WHERE ai_feedback_id = {feedbackId}
              AND claimed_by = {claimantId}
              AND generation_status = 'processing'
            """, cancellationToken);
    }

    public async Task<IReadOnlyList<long>> ClaimPendingSubmissionAiFeedbacksAsync(
        string claimantId,
        int batchSize,
        TimeSpan lease,
        DateTimeOffset now,
        CancellationToken cancellationToken = default)
    {
        var timestamp = PersistenceTimestamp.ToDatabasePrecision(now.ToUniversalTime());
        var maxAttempts = SubmissionEssayEvaluationPolicy.MaxAttempts;

        await Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE submission_ai_feedbacks
            SET generation_status = CASE
                    WHEN attempt_count >= {maxAttempts} AND per_question_json IS NOT NULL AND per_question_json <> '[]'::jsonb THEN 'generated'
                    WHEN attempt_count >= {maxAttempts} THEN 'failed'
                    ELSE 'pending'
                END,
                failure_reason = CASE
                    WHEN attempt_count >= {maxAttempts} AND per_question_json IS NOT NULL AND per_question_json <> '[]'::jsonb THEN 'Some essay questions could not be evaluated after the maximum number of attempts.'
                    WHEN attempt_count >= {maxAttempts} THEN 'AI essay evaluation failed after the maximum number of attempts.'
                    ELSE failure_reason
                END,
                generated_at = CASE
                    WHEN attempt_count >= {maxAttempts} AND per_question_json IS NOT NULL AND per_question_json <> '[]'::jsonb THEN COALESCE(generated_at, {timestamp})
                    ELSE generated_at
                END,
                claimed_at = NULL,
                claimed_by = NULL,
                -- updated_at is the row's concurrency token: moving it fences out the worker
                -- whose lease expired, so its late SaveChanges fails instead of overwriting.
                updated_at = {timestamp}
            WHERE generation_status = 'processing'
              AND claimed_at < {timestamp} - make_interval(secs => {lease.TotalSeconds})
            """, cancellationToken);

        await Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE submission_ai_feedbacks
            SET generation_status = 'processing',
                claimed_at = {timestamp},
                claimed_by = {claimantId},
                attempt_count = attempt_count + 1,
                next_attempt_at = NULL,
                updated_at = {timestamp}
            WHERE ai_feedback_id IN (
                SELECT ai_feedback_id
                FROM submission_ai_feedbacks
                WHERE generation_status = 'pending'
                  AND attempt_count < {maxAttempts}
                  AND (next_attempt_at IS NULL OR next_attempt_at <= {timestamp})
                ORDER BY created_at, ai_feedback_id
                LIMIT {batchSize}
                FOR UPDATE SKIP LOCKED)
            """, cancellationToken);

        return await SubmissionAiFeedbacks
            .Where(f => f.ClaimedBy == claimantId &&
                        f.ClaimedAt == timestamp &&
                        f.GenerationStatus == AiFeedbackGenerationStatus.Processing)
            .OrderBy(f => f.CreatedAt)
            .ThenBy(f => f.Id)
            .Select(f => f.SubmissionId)
            .ToListAsync(cancellationToken);
    }

    // The claim is the UPDATE itself: pushing RetryAt forward by the lease gives every row
    // a visibility timeout, and the read-back matches the exact claimed timestamp so an
    // instance only ever processes rows it just won.
    public async Task<IReadOnlyList<AssignmentFileDeletion>> ClaimAssignmentFileDeletionsAsync(int batchSize,
        TimeSpan lease, DateTimeOffset now, CancellationToken cancellationToken = default)
    {
        var timestamp = PersistenceTimestamp.ToDatabasePrecision(now.ToUniversalTime());
        var claimedUntil = PersistenceTimestamp.ToDatabasePrecision(now.Add(lease).ToUniversalTime());

        await Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE assignment_file_deletions
            SET retry_at = {claimedUntil}
            WHERE id IN (
                SELECT id
                FROM assignment_file_deletions
                WHERE retry_at <= {timestamp}
                ORDER BY retry_at, id
                LIMIT {batchSize}
                FOR UPDATE SKIP LOCKED)
            """, cancellationToken);

        return await AssignmentFileDeletions
            .Where(job => job.RetryAt == claimedUntil)
            .OrderBy(job => job.Id)
            .ToListAsync(cancellationToken);
    }

    private async Task ExecuteLockedAsync(Func<CancellationToken, Task> operation, CancellationToken cancellationToken)
    {
        if (Database.CurrentTransaction is not null)
        {
            await operation(cancellationToken);
            return;
        }

        await Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            // Do not replay a tracked mutation after a failed commit.
            await using var transaction = await Database.BeginTransactionAsync(cancellationToken);
            try
            {
                await operation(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }
            catch (Exception exception) when (exception.GetBaseException() is PostgresException
            { SqlState: PostgresErrorCodes.DeadlockDetected or PostgresErrorCodes.SerializationFailure })
            {
                throw new ConflictException("The academic data changed concurrently. Refresh and try again.", exception);
            }
        });
    }

    public Task ExecuteTimetableConfigurationAsync(Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default) => ExecuteLockedAsync(async token =>
    {
        await Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(hashtextextended('timetable-configuration', 0))", token);
        await operation(token);
    }, cancellationToken);

    public Task ExecuteProgramConfigurationAsync(long programId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default) => ExecuteLockedAsync(async token =>
    {
        await Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock_shared(hashtextextended('timetable-configuration', 0))", token);
        // Conflicts with the parent SHARE lock taken by every class timetable mutation.
        await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM programs WHERE program_id = {programId} FOR NO KEY UPDATE", token);
        await operation(token);
    }, cancellationToken);

    public async Task ExecuteClassCreationAsync(long programId, long? mentorId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default)
    {
        try
        {
            await ExecuteLockedAsync(async token =>
            {
                await Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock_shared(hashtextextended('timetable-configuration', 0))", token);
                await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM programs WHERE program_id = {programId} FOR NO KEY UPDATE", token);
                if (mentorId.HasValue)
                    await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM users WHERE user_id = {mentorId.Value} FOR SHARE", token);
                await operation(token);
            }, cancellationToken);
        }
        catch (DbUpdateConcurrencyException error)
        {
            throw new ConflictException("The class or sessions changed concurrently. Refresh and review the plan again.", error);
        }
    }

    public async Task ExecuteClassBundleCreationAsync(long? mentorId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default)
    {
        try
        {
            await ExecuteLockedAsync(async token =>
            {
                await Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock_shared(hashtextextended('timetable-configuration', 0))", token);
                if (mentorId.HasValue)
                    await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM users WHERE user_id = {mentorId.Value} FOR SHARE", token);
                await operation(token);
            }, cancellationToken);
        }
        catch (DbUpdateConcurrencyException error)
        {
            throw new ConflictException("The class or sessions changed concurrently. Refresh and review the plan again.", error);
        }
    }

    public async Task ExecuteClassScheduleAsync(long classId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default)
    {
        try
        {
            await ExecuteLockedAsync(async token =>
            {
                // No key changes: allow child FK KEY SHARE locks while serializing setup/bulk writes.
                await Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock_shared(hashtextextended('timetable-configuration', 0))", token);
                await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM classes WHERE class_id = {classId} FOR NO KEY UPDATE", token);
                await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM courses WHERE course_id = (SELECT course_id FROM classes WHERE class_id = {classId}) FOR SHARE", token);
                await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM programs WHERE program_id = (SELECT program_id FROM courses WHERE course_id = (SELECT course_id FROM classes WHERE class_id = {classId})) FOR SHARE", token);
                await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM users WHERE user_id = (SELECT mentor_id FROM classes WHERE class_id = {classId}) FOR SHARE", token);
                await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM sessions WHERE class_id = {classId} ORDER BY session_id FOR UPDATE", token);
                await operation(token);
            }, cancellationToken);
        }
        catch (DbUpdateConcurrencyException error)
        {
            throw new ConflictException("The class or sessions changed concurrently. Refresh and review the plan again.", error);
        }
    }

    public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        // Serialize every attachment path (including library bulk attach) with schedule replacement.
        // FK checks alone are insufficient: an insert can otherwise resume after a session was cancelled.
        var sessionIds = ChangeTracker.Entries<SessionMaterial>()
            .Where(e => e.State == EntityState.Added).Select(e => e.Entity.SessionId)
            .Concat(ChangeTracker.Entries<Assignment>()
                .Where(e => e.Entity.SessionId.HasValue && (e.State == EntityState.Added
                    || e.State == EntityState.Modified && e.Property(nameof(Assignment.SessionId)).IsModified))
                .Select(e => e.Entity.SessionId!.Value))
            .Distinct().OrderBy(id => id).ToArray();
        if (sessionIds.Length == 0) return await SaveCoreAsync(cancellationToken);

        var affected = 0;
        await ExecuteLockedAsync(async token =>
        {
            await Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM sessions WHERE session_id = ANY({sessionIds}) ORDER BY session_id FOR SHARE", token);
            if (await Sessions.AsNoTracking().CountAsync(s => sessionIds.Contains(s.Id)
                    && s.Status != Helix.Domain.Enums.SessionStatus.Cancelled, token) != sessionIds.Length)
                throw new ConflictException("This session was cancelled or replaced. Refresh and attach content to an available session instead.");
            affected = await SaveCoreAsync(token);
        }, cancellationToken);
        return affected;
    }

    private async Task<int> SaveCoreAsync(CancellationToken cancellationToken)
    {
        var now = PersistenceTimestamp.ToDatabasePrecision(DateTimeOffset.UtcNow);
        foreach (var entry in ChangeTracker.Entries<StudentDolphin>()
                     .Where(entry => entry.State is EntityState.Added or EntityState.Modified))
        {
            entry.Entity.RankScore = Helix.Application.Features.DolphinPond.PondCatalog.RankScore(entry.Entity);
        }

        foreach (var entry in ChangeTracker.Entries<BaseEntity>())
        {
            // Assignment/submission versions are returned by a database trigger.
            // A version-only touch would otherwise have no writable SQL column,
            // so EF would skip both the UPDATE and its concurrency check.
            if (entry.State == EntityState.Modified &&
                entry.Entity is Assignment or Submission &&
                entry.Property(nameof(BaseEntity.UpdatedAt)).IsModified)
            {
                entry.Property(nameof(Assignment.Status)).IsModified = true;
            }

            switch (entry.State)
            {
                case EntityState.Added:
                    entry.Entity.CreatedAt = now;
                    entry.Entity.UpdatedAt = now;
                    break;
            }
        }

        foreach (var entry in ChangeTracker.Entries<IHasUpdatedAt>()
                     .Where(entry => entry.State is EntityState.Added or EntityState.Modified))
        {
            entry.Entity.UpdatedAt = now;
        }

        foreach (var entry in ChangeTracker.Entries<Notification>()
                     .Where(entry => entry.State is EntityState.Added or EntityState.Modified))
        {
            entry.Entity.LinkUrl = NotificationUrlSanitizer.Sanitize(entry.Entity.LinkUrl);
        }

        try
        {
            return await base.SaveChangesAsync(cancellationToken);
        }
        catch (Exception exception) when (
            exception.GetBaseException() is PostgresException
            {
                SqlState: PostgresErrorCodes.DeadlockDetected
            } && ChangeTracker.Entries<ImportBatch>()
                .Any(entry => entry.State is EntityState.Added or EntityState.Modified))
        {
            // Overlapping batches can acquire email reservations in different orders.
            // Include execution-strategy wrappers; the enclosing transaction rolls back
            // before the caller retries or resolves its existing idempotency key.
            throw new StudentImportConflictException(
                "Another import is processing the same students. No changes from this request were committed. Refresh and retry.", exception);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: "uq_import_batches_submitter_request" or "uq_import_batch_rows_pending_email"
                    or "uq_import_batch_rows_batch_email" or "uq_import_batch_rows_batch_source_row"
                    or "uq_bulk_import_requests_submitter_request"
            })
        {
            throw new StudentImportConflictException(
                "The request or one of its student emails is already included in a pending import. Refresh and try again.", exception);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: "uq_users_email"
            } && ChangeTracker.Entries<ImportBatch>().Any(entry => entry.State == EntityState.Modified))
        {
            throw new StudentImportConflictException(
                "A student email was registered while this batch was being reviewed. No accounts were created by this approval.", exception);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: "uq_attendance_session_student" or "pk_course_attendance_policies"
            })
        {
            throw new ConflictException("Attendance or its course policy changed in another request. Refresh and try again.", exception);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } duplicate &&
            duplicate.ConstraintName is "uq_exercise_response_draft_student" or "uq_assignment_exercises_assignment")
        {
            throw new ConflictException("The exercise changed. Refresh and try again.", exception);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } conflict &&
            conflict.ConstraintName is "uq_submission_attempt" or "uq_submission_idempotency" or "uq_grades_one_current")
        {
            throw new ConflictException("A competing submission or grade changed this record. Refresh and try again.", exception);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: "uq_assistant_messages_client_message_id"
            })
        {
            throw new ConflictException(
                "This message was already sent. Reload the conversation.",
                exception,
                "ASSISTANT_DUPLICATE_MESSAGE");
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } conflict &&
            conflict.ConstraintName is "uq_exercise_question_feedbacks_assignment_question" or "uq_eqfv_feedback_version")
        {
            throw new ConflictException("A feedback record or version changed concurrently. Refresh and try again.", exception);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: "uq_enrollments_student_class_active"
            })
        {
            throw new ConflictException(
                "The student is already enrolled in this class. Refresh and try again.",
                exception,
                EnrollmentConflictCodes.AlreadyActive);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: "session_schedule_overlap"
            })
        {
            throw new ConflictException(
                "The class or assigned mentor already has an overlapping session.",
                exception,
                "SESSION_SCHEDULE_OVERLAP");
        }
    }
}
