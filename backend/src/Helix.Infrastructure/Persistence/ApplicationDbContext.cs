using Helix.Application.Contracts.Persistence;
using Helix.Application.Common.Exceptions;
using Helix.Domain.Common;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Helix.Infrastructure.Persistence;

public class ApplicationDbContext : DbContext, IApplicationDbContext
{
    public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options)
        : base(options)
    {
    }

    // Module 1: Users & Auth
    public DbSet<User> Users => Set<User>();
    public DbSet<LearningProfile> LearningProfiles => Set<LearningProfile>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

    // Module 2: Academic Structure
    public DbSet<Domain.Entities.Program> Programs => Set<Domain.Entities.Program>();
    public DbSet<Course> Courses => Set<Course>();
    public DbSet<Class> Classes => Set<Class>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<SessionMaterial> SessionMaterials => Set<SessionMaterial>();

    // Module 3: Enrollment & Attendance
    public DbSet<Enrollment> Enrollments => Set<Enrollment>();
    public DbSet<AttendanceRecord> AttendanceRecords => Set<AttendanceRecord>();

    // Module 4: Materials
    public DbSet<SkillArea> SkillAreas => Set<SkillArea>();
    public DbSet<Material> Materials => Set<Material>();

    // Module 5: Assignments & Grading
    public DbSet<Assignment> Assignments => Set<Assignment>();
    public DbSet<AssignmentAttachment> AssignmentAttachments => Set<AssignmentAttachment>();
    public DbSet<Submission> Submissions => Set<Submission>();
    public DbSet<SubmissionFile> SubmissionFiles => Set<SubmissionFile>();
    public DbSet<Grade> Grades => Set<Grade>();
    public DbSet<GradeComment> GradeComments => Set<GradeComment>();

    // Module 6: Notifications
    public DbSet<Notification> Notifications => Set<Notification>();

    // Module 7: Audit
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    // Module 7: Assessments (Placement / ClassTest / Practice, 3 logical banks, 1 schema)
    public DbSet<QuestionBank> QuestionBanks => Set<QuestionBank>();
    public DbSet<Question> Questions => Set<Question>();
    public DbSet<QuestionOption> QuestionOptions => Set<QuestionOption>();
    public DbSet<Assessment> Assessments => Set<Assessment>();
    public DbSet<AssessmentQuestion> AssessmentQuestions => Set<AssessmentQuestion>();
    public DbSet<AssessmentAttempt> AssessmentAttempts => Set<AssessmentAttempt>();
    public DbSet<AttemptAnswer> AttemptAnswers => Set<AttemptAnswer>();
    public DbSet<AssessmentResult> AssessmentResults => Set<AssessmentResult>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.ApplyConfigurationsFromAssembly(typeof(ApplicationDbContext).Assembly);
    }

    public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        foreach (var entry in ChangeTracker.Entries<BaseEntity>())
        {
            switch (entry.State)
            {
                case EntityState.Added:
                    entry.Entity.CreatedAt = DateTimeOffset.UtcNow;
                    entry.Entity.UpdatedAt = DateTimeOffset.UtcNow;
                    break;
            }
        }

        foreach (var entry in ChangeTracker.Entries<IHasUpdatedAt>()
                     .Where(entry => entry.State is EntityState.Added or EntityState.Modified))
        {
            entry.Entity.UpdatedAt = DateTimeOffset.UtcNow;
        }

        try
        {
            return await base.SaveChangesAsync(cancellationToken);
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
                exception);
        }
    }
}
