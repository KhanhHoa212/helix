using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Contracts.Persistence;

public interface IApplicationDbContext
{
    DbSet<User> Users { get; }
    DbSet<ImportBatch> ImportBatches { get; }
    DbSet<ImportBatchRow> ImportBatchRows { get; }
    DbSet<BulkImportRequest> BulkImportRequests { get; }
    DbSet<LearningProfile> LearningProfiles { get; }
    DbSet<RefreshToken> RefreshTokens { get; }
    DbSet<Domain.Entities.Program> Programs { get; }
    DbSet<Course> Courses { get; }
    DbSet<CourseAttendancePolicy> CourseAttendancePolicies { get; }
    DbSet<Class> Classes { get; }
    DbSet<Session> Sessions { get; }
    DbSet<TimetableConfiguration> TimetableConfigurations { get; }
    Task ExecuteTimetableConfigurationAsync(Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);
    DbSet<SessionMaterial> SessionMaterials { get; }
    DbSet<Enrollment> Enrollments { get; }
    DbSet<AttendanceRecord> AttendanceRecords { get; }
    DbSet<AttendanceExport> AttendanceExports { get; }
    Task ExecuteAttendanceExportAsync(long ownerId, Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    DbSet<SkillArea> SkillAreas { get; }
    DbSet<Material> Materials { get; }
    DbSet<MaterialFolder> MaterialFolders { get; }
    DbSet<ClassMaterial> ClassMaterials { get; }
    Task ExecuteMaterialLibraryAsync(long ownerId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);
    DbSet<Assignment> Assignments { get; }
    DbSet<AssignmentFileDeletion> AssignmentFileDeletions { get; }
    DbSet<AssignmentExercise> AssignmentExercises { get; }
    DbSet<ExerciseTemplate> ExerciseTemplates { get; }
    DbSet<AssetOperationLog> AssetOperationLogs { get; }
    DbSet<ExerciseResponseDraft> ExerciseResponseDrafts { get; }
    DbSet<AssignmentAttachment> AssignmentAttachments { get; }
    DbSet<Submission> Submissions { get; }
    DbSet<SubmissionFile> SubmissionFiles { get; }
    DbSet<ClassMessage> ClassMessages { get; }
    DbSet<ClassMessageAttachment> ClassMessageAttachments { get; }
    DbSet<Grade> Grades { get; }
    DbSet<GradeComment> GradeComments { get; }
    DbSet<ExerciseQuestionFeedback> ExerciseQuestionFeedbacks { get; }
    DbSet<ExerciseQuestionTopic> ExerciseQuestionTopics { get; }
    DbSet<ExerciseQuestionFeedbackVersion> ExerciseQuestionFeedbackVersions { get; }
    DbSet<SubmissionAiFeedback> SubmissionAiFeedbacks { get; }
    DbSet<Notification> Notifications { get; }
    DbSet<LearningObjective> LearningObjectives { get; }
    DbSet<ContentTopic> ContentTopics { get; }
    DbSet<CatalogBank> CatalogBanks { get; }
    DbSet<SourceDocumentVersion> SourceDocumentVersions { get; }
    DbSet<SourceSegment> SourceSegments { get; }
    DbSet<ContentStimulus> ContentStimuli { get; }
    DbSet<ContentStimulusVersion> ContentStimulusVersions { get; }
    DbSet<QuestionFamily> QuestionFamilies { get; }
    DbSet<ContentJob> ContentJobs { get; }
    DbSet<ContentQualityCheck> ContentQualityChecks { get; }
    DbSet<ContentJobSource> ContentJobSources { get; }
    DbSet<ContentSourceReference> ContentSourceReferences { get; }
    Task<bool> HasPlacementCompletionSchemaAsync(CancellationToken cancellationToken = default);
    /// <summary>Whether the database accepts the 'cancelled' attempt status (migration AddCancelledAttemptStatus). Until it
    /// does, a Placement test cannot be cancelled and behaves as before.</summary>
    Task<bool> HasPlacementCancelSchemaAsync(CancellationToken cancellationToken = default);
    /// <summary>Whether the database accepts attempts of the v3 placement algorithm (migration AllowPlacementAlgorithmV3). Until it does, v3
    /// cannot be published, because a test could not show its first question.</summary>
    Task<bool> HasPlacementV3SchemaAsync(CancellationToken cancellationToken = default);
    /// <summary>Whether the learning evidence ledger table exists (migration AddStudentLearningEvidence). Until it does,
    /// nothing is recorded and no skill state is built, and the features that would record evidence behave as before.</summary>
    Task<bool> HasLearningLedgerSchemaAsync(CancellationToken cancellationToken = default);
    /// <summary>Whether the database has the proficiency summary table (its migration is applied).</summary>
    Task<bool> HasProficiencySummarySchemaAsync(CancellationToken cancellationToken = default);
    /// <summary>Whether the self-study tables exist (their migration is applied). Until they do, self-study answers
    /// "unavailable" and everything else behaves as before.</summary>
    Task<bool> HasSelfStudySchemaAsync(CancellationToken cancellationToken = default);
    /// <summary>Whether the listening dictation table exists (migration AddListeningDictationAttempts). Until it does,
    /// dictation answers "unavailable" and the rest of listening (and everything that counts listening) behaves as before.</summary>
    Task<bool> HasListeningDictationSchemaAsync(CancellationToken cancellationToken = default);
    /// <summary>Whether listening quiz attempts have their quiz id column (migration AddListeningQuizAttemptQuizId). Until they
    /// do, a quiz is saved as before quizzes had an id (<see cref="InsertListeningQuizAttemptWithoutQuizIdAsync"/>).</summary>
    Task<bool> HasListeningQuizIdSchemaAsync(CancellationToken cancellationToken = default);
    /// <summary>
    /// Saves a listening quiz attempt without its quiz id, for a database that does not have that column yet (the mapped entity
    /// would name it), and returns the id the database gave the row.
    /// </summary>
    Task<long> InsertListeningQuizAttemptWithoutQuizIdAsync(ListeningQuizAttempt attempt, CancellationToken cancellationToken = default);

    /// <summary>
    /// Saves a new self-study session with all its items in one statement and one round trip, assigning the ids the database made.
    /// Returns false, having written nothing, when the student already has an open session of that skill (or another writer got in
    /// the way): the caller then starts again under <see cref="ExecuteSelfStudyAsync"/>, which finds the open session.
    /// </summary>
    Task<bool> InsertSelfStudySessionAsync(Helix.Domain.Entities.SelfStudySession session, CancellationToken cancellationToken = default);

    /// <summary>
    /// Writes one answer of a self-study set that does not end it, in a single statement and one round trip, and says whether it did:
    /// false when the session is no longer as it was read (<paramref name="previousUpdatedAt"/>), already answered, or no longer open,
    /// in which case nothing was written and the caller takes the answer again under <see cref="ExecuteSelfStudyAsync"/>.
    /// </summary>
    Task<bool> RecordSelfStudyAnswerAsync(long studentId, long sessionId, long itemId, string selectedKeysJson, bool isCorrect,
        DateTimeOffset previousUpdatedAt, DateTimeOffset now, CancellationToken cancellationToken = default);

    /// <summary>False until the <c>daily_study_plans</c> table exists, so a server that has not been upgraded yet shows no plan.</summary>
    Task<bool> HasDailyPlanSchemaAsync(CancellationToken cancellationToken = default);
    /// <summary>Runs a self-study write in one transaction, one at a time per student.</summary>
    Task ExecuteSelfStudyAsync(long studentId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);
    Task<bool> HasCatalogAuthoringSchemaAsync(CancellationToken cancellationToken = default);
    /// <summary>False until the <c>exercise_question_topics</c> table exists, so a server that has not been upgraded yet tags nothing.</summary>
    Task<bool> HasExerciseTopicSchemaAsync(CancellationToken cancellationToken = default);
    Task ExecuteCatalogAuthoringAsync(Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);
    /// <summary>Refreshes the tracked sets and their questions after the database sealed them (sealed_at, content_hash),
    /// whatever the number of sets: a constant number of queries, not one per set and per question.</summary>
    Task ReloadCatalogSealedContentAsync(IReadOnlyCollection<long> setVersionIds, CancellationToken cancellationToken = default);
    Task ExecutePlacementSessionAsync(long studentId,Func<CancellationToken,Task> operation,
        CancellationToken cancellationToken=default);
    /// <summary>Writes one placement answer and what follows it in a single round trip. Only inside
    /// <see cref="ExecutePlacementSessionAsync"/>; every database rule (triggers, constraints) applies as for an entity save.</summary>
    Task<PlacementStepWritten> WritePlacementStepAsync(PlacementStepWrite step, CancellationToken cancellationToken = default);
    DbSet<QuestionContentVersion> QuestionContentVersions { get; }
    DbSet<QuestionDetailLabel> QuestionDetailLabels { get; }
    DbSet<QuestionVersionOption> QuestionVersionOptions { get; }
    DbSet<QuestionObjectiveLink> QuestionObjectiveLinks { get; }
    DbSet<QuestionTopicLink> QuestionTopicLinks { get; }
    DbSet<QuestionReviewDecision> QuestionReviewDecisions { get; }
    DbSet<QuestionSetVersion> QuestionSetVersions { get; }
    DbSet<QuestionSetItem> QuestionSetItems { get; }
    DbSet<QuestionSetReviewDecision> QuestionSetReviewDecisions { get; }
    DbSet<QuestionBank> QuestionBanks { get; }
    DbSet<Question> Questions { get; }
    DbSet<QuestionOption> QuestionOptions { get; }
    DbSet<Assessment> Assessments { get; }
    DbSet<AssessmentQuestion> AssessmentQuestions { get; }
    DbSet<AssessmentAttempt> AssessmentAttempts { get; }
    DbSet<AttemptAnswer> AttemptAnswers { get; }
    DbSet<AssessmentResult> AssessmentResults { get; }
    DbSet<OutboxEmailJob> OutboxEmailJobs { get; }
    DbSet<StudentAiMemory> StudentAiMemories { get; }
    DbSet<StudentLearningEvidence> LearningEvidenceLedger { get; }
    DbSet<AiPracticeSession> AiPracticeSessions { get; }
    DbSet<ListeningQuizAttempt> ListeningQuizAttempts { get; }
    DbSet<StudentListeningVideo> StudentListeningVideos { get; }
    DbSet<ListeningDictationAttempt> ListeningDictationAttempts { get; }
    DbSet<AiPracticeTurn> AiPracticeTurns { get; }
    DbSet<AssistantConversation> AssistantConversations { get; }
    DbSet<AssistantMessage> AssistantMessages { get; }
    DbSet<AssistantTurnMetric> AssistantTurnMetrics { get; }
    DbSet<AiUsageEvent> AiUsageEvents { get; }
    DbSet<MaintenanceSchedule> MaintenanceSchedules { get; }
    DbSet<PracticeDeck> PracticeDecks { get; }
    DbSet<PracticeItem> PracticeItems { get; }
    DbSet<DictationGameAttempt> DictationGameAttempts { get; }

    // Dolphin pond: a pet each student raises with coins earned from study.
    DbSet<StudentDolphin> StudentDolphins { get; }
    DbSet<DolphinCoinEntry> DolphinCoinEntries { get; }
    DbSet<DolphinInventoryItem> DolphinInventoryItems { get; }
    DbSet<DolphinLoginDay> DolphinLoginDays { get; }

    // TOEIC vocabulary game: study time, server-graded tests and word memory.
    DbSet<VocabStudySession> VocabStudySessions { get; }
    DbSet<VocabTestAttempt> VocabTestAttempts { get; }
    DbSet<VocabWordProgress> VocabWordProgress { get; }

    // Versioned learning delivery; legacy assessment records remain readable.
    DbSet<PlacementBlueprintVersion> PlacementBlueprintVersions { get; }
    DbSet<StudySession> StudySessions { get; }
    DbSet<PlacementItemPresentation> PlacementItemPresentations { get; }
    DbSet<PlacementResultFeedback> PlacementResultFeedback { get; }
    DbSet<StudentProficiencySummary> StudentProficiencySummaries { get; }
    DbSet<SelfStudySession> SelfStudySessions { get; }
    DbSet<SelfStudyItem> SelfStudyItems { get; }
    DbSet<SelfStudyQuestionReport> SelfStudyQuestionReports { get; }
    DbSet<DailyStudyPlan> DailyStudyPlans { get; }
    DbSet<DeliveryBlock> DeliveryBlocks { get; }
    DbSet<DeliveryItem> DeliveryItems { get; }
    DbSet<DeliveryResponseDraft> DeliveryResponseDrafts { get; }
    DbSet<DeliveryResponse> DeliveryResponses { get; }
    DbSet<ResponseSelectedOption> ResponseSelectedOptions { get; }
    DbSet<ResponseEvaluation> ResponseEvaluations { get; }
    DbSet<ContentAudioAccess> ContentAudioAccesses { get; }
    DbSet<StudentContentExposure> StudentContentExposures { get; }

    DbSet<AssessmentDeliveryConfig> AssessmentDeliveryConfigs { get; }
    DbSet<AttemptDeliverySnapshot> AttemptDeliverySnapshots { get; }
    DbSet<ResultEstimate> ResultEstimates { get; }

    DbSet<LearningActivityVersion> LearningActivityVersions { get; }
    DbSet<LearningActivityStep> LearningActivitySteps { get; }
    DbSet<LearningActivityReviewDecision> LearningActivityReviewDecisions { get; }
    DbSet<StudentLearningPlan> StudentLearningPlans { get; }
    DbSet<StudentPlanStep> StudentPlanSteps { get; }

    // Module 7: Audit
    DbSet<AuditLog> AuditLogs { get; }
    DbSet<AuditLogArchive> AuditLogArchives { get; }

    Task ExecuteInTransactionAsync(
        Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);

    /// <summary>Runs a pond change for one student under a lock, so coins are never paid or spent twice.</summary>
    Task ExecuteDolphinPondAsync(long studentId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
    /// <summary>Detach uncommitted tracked state after a failed transaction, before persisting cleanup metadata.</summary>
    void DiscardTrackedChanges();
    /// <summary>Check source, page, image and question references using the database's JSON storage types.</summary>
    Task<bool> IsExerciseAssetInUseAsync(string key, CancellationToken cancellationToken = default);
    Task ExecuteClassScheduleAsync(long classId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);
    Task ExecuteProgramConfigurationAsync(long programId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);
    /// <summary>
    /// Creates a class and its sessions in one locked transaction: the same locks as
    /// <see cref="ExecuteProgramConfigurationAsync"/>, plus a share lock on the mentor when one is chosen.
    /// </summary>
    Task ExecuteClassCreationAsync(long programId, long? mentorId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);
    /// <summary>
    /// Creates a bundled new program, course, class and sessions in one locked transaction, acquiring the
    /// timetable configuration lock and a share lock on the mentor when one is chosen.
    /// </summary>
    Task ExecuteClassBundleCreationAsync(long? mentorId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);
    Task ExecuteAttendanceAsync(long actorId, long sessionId, long studentId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    Task ExecuteAttendanceSheetAsync(long actorId, long sessionId, Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    Task ExecuteAttendanceFinalizationAsync(long sessionId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    /// <summary>
    /// Marks one still-Upcoming session Done, and moves its optimistic-concurrency token so a stale edit of it conflicts.
    /// Touches nothing else; returns the number of rows changed (0 when it was no longer Upcoming).
    /// </summary>
    Task<int> CompleteEndedSessionAsync(long sessionId, DateTimeOffset completedAt,
        CancellationToken cancellationToken = default);
    Task<int> InsertMissingAttendanceAsync(long sessionId, long[] studentIds, DateTimeOffset recordedAt,
        CancellationToken cancellationToken = default);
    Task ExecuteClassEnrollmentAsync(long actorId, long sourceClassId, long targetClassId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    /// <summary>
    /// Locks the specified user rows in stable ascending order (FOR UPDATE) within the current transaction
    /// to serialize concurrent user state transitions (such as Pending -> Active activation across different classes).
    /// </summary>
    Task LockUsersAsync(long[] userIds, CancellationToken cancellationToken = default);
    Task ExecuteSubmissionAsync(long assignmentId, long studentId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    Task ExecuteAssignmentDeletionAsync(Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    /// <summary>
    /// Runs the "delete a program, course or class with its contents" work in one Serializable transaction. The caller maps a
    /// serialization failure (40001/40P01) to a conflict; nothing is retried, because the entities may already be marked deleted.
    /// </summary>
    Task ExecuteAcademicDeletionAsync(Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    Task ExecuteAssignmentRevisionAsync(long assignmentId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);
    Task ExecuteScheduledPublicationAsync(long assignmentId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Atomically consumes a password reset token (single-use, BR-02), matched by its stored
    /// hash (<see cref="Helix.Application.Common.Security.OneTimeToken"/>). The same statement
    /// sets the new password, revokes every refresh token of the user and bumps the security
    /// version, so the password change and the end of all sessions commit or fail together.
    /// Returns false when the token no longer matches (expired, already consumed, unknown, or the
    /// account is no longer Active).
    /// </summary>
    Task<bool> ConsumePasswordResetTokenAsync(string tokenHash, string passwordHash, DateTimeOffset now,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Issues a password reset link and queues its email in one statement, but only when the
    /// user's current link (if any) expires no later than <paramref name="replaceOnlyIfExpiringBy"/>
    /// (the per-account cooldown). The row lock makes concurrent requests safe: only one of them
    /// can pass the cooldown, so no second email replaces the link the user just received.
    /// Returns false when the cooldown is still running or the user no longer exists.
    /// </summary>
    Task<bool> IssuePasswordResetAsync(long userId, string tokenHash, DateTimeOffset expiresAt,
        DateTimeOffset replaceOnlyIfExpiringBy, OutboxEmailJob email, DateTimeOffset now,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Atomically consumes an activation token (single-use, BR-03), matched by its stored hash,
    /// setting the password and activating the account in one conditional UPDATE. Returns false
    /// when the token no longer matches (expired, already consumed, or unknown).
    /// </summary>
    Task<bool> ConsumeActivationTokenAsync(string tokenHash, string passwordHash, DateTimeOffset now,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Atomically counts one failed password attempt (BR-01). The increment, lockout threshold
    /// and expired-lockout reset happen in one UPDATE, so parallel attempts cannot each read
    /// the same pre-increment counter. Returns the state after the update, or null when the
    /// user no longer exists.
    /// </summary>
    Task<FailedLoginAttemptState?> RegisterFailedLoginAttemptAsync(long userId, int maxFailedAttempts,
        DateTimeOffset lockoutUntil, DateTimeOffset now, CancellationToken cancellationToken = default);

    /// <summary>
    /// Revokes every active refresh token of one user and bumps the user's security version
    /// (so issued access tokens stop working) in a single statement. Callers must not load the rows and save them one by one: a refresh rotating
    /// at the same time owns the revoked_at concurrency token and would turn the reset
    /// into a 500 even though the password was already changed. Returns the rows revoked.
    /// </summary>
    Task<int> RevokeUserRefreshTokensAsync(long userId, string reason, DateTimeOffset now,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Binds a Google subject to an account only if it has none, in one conditional UPDATE, so two
    /// concurrent first sign-ins cannot both bind (the later one would otherwise overwrite the first).
    /// A subject already used by another account is reported instead of failing on the unique index.
    /// </summary>
    Task<GoogleIdentityBindResult> TryBindGoogleIdentityAsync(long userId, string googleSubject, DateTimeOffset now,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Runs <paramref name="operation"/> in a transaction that holds the admin-roster lock. Every change
    /// that can leave fewer active Admins checks the remaining Admins and saves inside it, so two
    /// concurrent demotions/deactivations cannot each see "another Admin is still active" and both win.
    /// </summary>
    Task ExecuteWithAdminRosterLockAsync(Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Revokes the active token(s) in one rotation family in a single set-based UPDATE.
    /// Logout can race a refresh: the presented token may already be rotated and the
    /// successor may be the live cookie. Following replaced_by_token closes that race
    /// without revoking the user's other devices' refresh tokens. The user's security version is
    /// bumped, so the access token in hand stops working; other devices silently refresh.
    /// Returns the rows revoked.
    /// </summary>
    Task<int> RevokeRefreshTokenChainAsync(string tokenHash, string reason, DateTimeOffset now,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Deletes up to <paramref name="batchSize"/> refresh-token rows whose session ended before
    /// <paramref name="endedBefore"/>. Returns the rows deleted (fewer than the batch = done).
    /// </summary>
    Task<int> PurgeEndedRefreshSessionsAsync(DateTimeOffset endedBefore, int batchSize,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Deletes up to <paramref name="batchSize"/> audit-log rows of the archived month
    /// [<paramref name="periodStart"/>, <paramref name="periodEnd"/>) with id at most
    /// <paramref name="lastAuditLogId"/>. Returns the rows deleted (fewer than the batch = done).
    /// </summary>
    Task<int> PurgeArchivedAuditLogsAsync(DateTimeOffset periodStart, DateTimeOffset periodEnd,
        long lastAuditLogId, int batchSize, CancellationToken cancellationToken = default);

    /// <summary>
    /// Marks every unread notification of one user as read in a single set-based UPDATE
    /// (no per-row loading/tracking). Returns the number of rows flipped.
    /// </summary>
    Task<int> MarkAllNotificationsAsReadAsync(long userId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Reads every number of the admin monitoring page in one read-only statement: queue counts, sign-in security
    /// events, accounts waiting for action and recent job failures (classified codes only, never raw error text).
    /// </summary>
    Task<Features.SystemMonitoring.SystemMonitoringSnapshot> ReadSystemMonitoringAsync(
        DateTimeOffset now, DateTimeOffset todayStart, DateTimeOffset weekStart, CancellationToken cancellationToken = default);

    /// <summary>
    /// Reads the counts of every function a non-admin role watches on its task monitoring page in one read-only
    /// statement, limited to that account's own data (see <see cref="Features.RoleMonitoring.RoleMonitoringScope"/>).
    /// </summary>
    Task<IReadOnlyList<Features.RoleMonitoring.RoleMonitoringCounts>> ReadRoleMonitoringAsync(
        Features.RoleMonitoring.RoleMonitoringScope scope, long userId, DateTimeOffset now,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Reads the two daily counts of every trend the role sees over the last <paramref name="days"/> Vietnam days in one
    /// read-only statement, inside the same data limits as <see cref="ReadRoleMonitoringAsync"/>. Only days with
    /// activity come back.
    /// </summary>
    Task<IReadOnlyList<Features.RoleMonitoring.RoleMonitoringTrendCounts>> ReadRoleMonitoringTrendAsync(
        Features.RoleMonitoring.RoleMonitoringScope scope, long userId, DateTimeOffset now, int days,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Changes the thumbs vote of one assistant answer from <paramref name="previous"/> to <paramref name="rating"/> and moves
    /// the thumbs counters of its conversation by the difference (never below 0), in one transaction. The conversation row's
    /// <c>updated_at</c> is NOT touched: it is the version the chat turns and confirm buttons check, and a vote must not
    /// invalidate them. Returns false, changing nothing, when the vote is no longer <paramref name="previous"/> (another
    /// request voted first).
    /// </summary>
    Task<bool> ChangeAssistantFeedbackAsync(long conversationId, long messageId, short? previous, short? rating,
        DateTimeOffset? ratedAt, CancellationToken cancellationToken = default);

    /// <summary>
    /// Atomically claims up to <paramref name="batchSize"/> due email jobs for one processor
    /// instance. Expired leases are released first, then due rows are marked 'processing'
    /// with FOR UPDATE SKIP LOCKED, so two instances can never hold the same job. The retry
    /// backoff (first failure 1 minute, later failures 5 minutes) is applied inside the
    /// claim; returns only the rows owned by <paramref name="claimantId"/>.
    /// </summary>
    Task<IReadOnlyList<OutboxEmailJob>> ClaimPendingOutboxJobsAsync(string claimantId, int batchSize,
        TimeSpan lease, DateTimeOffset now, CancellationToken cancellationToken = default);

    /// <summary>
    /// Extends the claim timestamp of every job still held by <paramref name="claimantId"/>.
    /// Called between sends so a slow SMTP server cannot let another instance reclaim jobs
    /// that are still being processed.
    /// </summary>
    Task<int> HeartbeatOutboxClaimsAsync(string claimantId, DateTimeOffset now,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Returns every unfinished job of <paramref name="claimantId"/> to 'pending' so a
    /// graceful shutdown does not leave mail waiting for the lease to expire. Sent and
    /// failed jobs are untouched.
    /// </summary>
    Task<int> ReleaseOutboxClaimsAsync(string claimantId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Extends the claim timestamp of a submission AI feedback job still held by <paramref name="claimantId"/>.
    /// Called between essay question evaluations so long essay responses cannot let another instance
    /// reclaim the job while it is actively being evaluated.
    /// Returns the number of affected rows (1 if still held, 0 if lost).
    /// </summary>
    Task<int> HeartbeatSubmissionAiFeedbackClaimAsync(long feedbackId, string claimantId, DateTimeOffset now,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Releases a processing claim only if it is still owned by <paramref name="claimantId"/>.
    /// Used during graceful shutdown to return the job to pending without overwriting a newer claim.
    /// The reserved attempt is decremented only when the conditional release succeeds.
    /// </summary>
    Task<int> ReleaseSubmissionAiFeedbackClaimAsync(long feedbackId, string claimantId, DateTimeOffset now,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Atomically claims up to <paramref name="batchSize"/> pending submission AI feedback generation jobs
    /// for one worker instance. Expired leases are recovered first, then due rows are marked 'processing'
    /// with FOR UPDATE SKIP LOCKED, so multiple replicas never process the same submission concurrently.
    /// Returns the SubmissionIds claimed by <paramref name="claimantId"/>.
    /// </summary>
    Task<IReadOnlyList<long>> ClaimPendingSubmissionAiFeedbacksAsync(string claimantId, int batchSize,
        TimeSpan lease, DateTimeOffset now, CancellationToken cancellationToken = default);

    /// <summary>
    /// Atomically claims up to <paramref name="batchSize"/> due file-deletion rows by pushing
    /// their RetryAt forward by <paramref name="lease"/> (visibility timeout). Competing
    /// instances skip locked rows, and a crashed batch becomes eligible again once the
    /// lease elapses.
    /// </summary>
    Task<IReadOnlyList<AssignmentFileDeletion>> ClaimAssignmentFileDeletionsAsync(int batchSize,
        TimeSpan lease, DateTimeOffset now, CancellationToken cancellationToken = default);
}

public sealed record FailedLoginAttemptState(int FailedLoginAttempts, DateTimeOffset? LockoutEnd);
