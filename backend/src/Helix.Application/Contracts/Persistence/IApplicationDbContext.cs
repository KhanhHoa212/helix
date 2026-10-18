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
    DbSet<SessionMaterial> SessionMaterials { get; }
    DbSet<Enrollment> Enrollments { get; }
    DbSet<AttendanceRecord> AttendanceRecords { get; }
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

    // Module 7: Audit
    DbSet<AuditLog> AuditLogs { get; }

    Task ExecuteInTransactionAsync(
        Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
    Task ExecuteClassScheduleAsync(long classId, Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);
    Task ExecuteAttendanceAsync(long actorId, long sessionId, long studentId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    Task ExecuteAttendanceFinalizationAsync(long sessionId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    Task<int> InsertMissingAttendanceAsync(long sessionId, long[] studentIds, DateTimeOffset recordedAt,
        CancellationToken cancellationToken = default);
    Task ExecuteClassEnrollmentAsync(long actorId, long sourceClassId, long targetClassId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    Task ExecuteSubmissionAsync(long assignmentId, long studentId,
        Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    Task ExecuteAssignmentDeletionAsync(Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
    Task ExecuteAssignmentRevisionAsync(long assignmentId, Func<CancellationToken, Task> operation,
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
    /// Marks every unread notification of one user as read in a single set-based UPDATE
    /// (no per-row loading/tracking). Returns the number of rows flipped.
    /// </summary>
    Task<int> MarkAllNotificationsAsReadAsync(long userId, CancellationToken cancellationToken = default);
}
