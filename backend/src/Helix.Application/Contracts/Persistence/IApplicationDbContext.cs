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
    DbSet<Grade> Grades { get; }
    DbSet<GradeComment> GradeComments { get; }
    DbSet<Notification> Notifications { get; }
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
    DbSet<AiPracticeSession> AiPracticeSessions { get; }
    DbSet<AiPracticeTurn> AiPracticeTurns { get; }

    // Module 7: Audit
    DbSet<AuditLog> AuditLogs { get; }

    Task ExecuteInTransactionAsync(
        Func<CancellationToken, Task> operation,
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
    Task ExecuteAttendanceAsync(long actorId, long sessionId, long studentId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    Task ExecuteAttendanceSheetAsync(long actorId, long sessionId, Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    Task ExecuteAttendanceFinalizationAsync(long sessionId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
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
    Task ExecuteAssignmentRevisionAsync(long assignmentId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);
    Task ExecuteScheduledPublicationAsync(long assignmentId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Atomically consumes a password reset token (single-use, BR-02): the conditional UPDATE
    /// matches the token only while it is unconsumed and unexpired, so two concurrent
    /// submissions cannot both reset the password. Returns false when the token no longer
    /// matches (expired, already consumed by a racing request, or unknown).
    /// </summary>
    Task<bool> ConsumePasswordResetTokenAsync(string token, string passwordHash, DateTimeOffset now,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Atomically consumes an activation token (single-use, BR-03), setting the password and
    /// activating the account in one conditional UPDATE. Returns false when the token no
    /// longer matches (expired, already consumed, or unknown).
    /// </summary>
    Task<bool> ConsumeActivationTokenAsync(string token, string passwordHash, DateTimeOffset now,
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
    /// Revokes every active refresh token of one user in a single set-based UPDATE.
    /// Password reset must not load the rows and save them one by one: a refresh rotating
    /// at the same time owns the revoked_at concurrency token and would turn the reset
    /// into a 500 even though the password was already changed. Returns the rows revoked.
    /// </summary>
    Task<int> RevokeUserRefreshTokensAsync(long userId, string reason, DateTimeOffset now,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Revokes the active token(s) in one rotation family in a single set-based UPDATE.
    /// Logout can race a refresh: the presented token may already be rotated and the
    /// successor may be the live cookie. Following replaced_by_token closes that race
    /// without revoking the user's other devices. Returns the rows revoked.
    /// </summary>
    Task<int> RevokeRefreshTokenChainAsync(string tokenHash, string reason, DateTimeOffset now,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Marks every unread notification of one user as read in a single set-based UPDATE
    /// (no per-row loading/tracking). Returns the number of rows flipped.
    /// </summary>
    Task<int> MarkAllNotificationsAsReadAsync(long userId, CancellationToken cancellationToken = default);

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
    /// Atomically claims up to <paramref name="batchSize"/> due file-deletion rows by pushing
    /// their RetryAt forward by <paramref name="lease"/> (visibility timeout). Competing
    /// instances skip locked rows, and a crashed batch becomes eligible again once the
    /// lease elapses.
    /// </summary>
    Task<IReadOnlyList<AssignmentFileDeletion>> ClaimAssignmentFileDeletionsAsync(int batchSize,
        TimeSpan lease, DateTimeOffset now, CancellationToken cancellationToken = default);
}

public sealed record FailedLoginAttemptState(int FailedLoginAttempts, DateTimeOffset? LockoutEnd);
