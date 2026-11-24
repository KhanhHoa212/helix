using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications;
using Helix.Application.Features.StudentImports.Commands.SubmitImportBatch;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.StudentImports;

internal sealed class StudentImportTestFixture
{
    public static readonly DateTimeOffset Now = new(2026, 9, 29, 8, 0, 0, TimeSpan.Zero);

    public Mock<IApplicationDbContext> Context { get; } = new();
    public Mock<ICurrentUserService> CurrentUser { get; } = new();
    public Mock<IDateTimeService> Clock { get; } = new();
    public AuditScope AuditScope { get; } = new() { Current = new AuditLog() };
    public List<User> Users { get; } = [];
    public List<ImportBatch> Batches { get; } = [];
    public List<ImportBatchRow> Rows { get; } = [];
    public List<OutboxEmailJob> OutboxJobs { get; } = [];
    public List<Class> Classes { get; } = [];
    public List<Enrollment> Enrollments { get; } = [];
    public Mock<DbSet<User>> UserSet { get; }
    public Mock<DbSet<ImportBatch>> BatchSet { get; }
    public Mock<DbSet<ImportBatchRow>> RowSet { get; }
    public Mock<DbSet<OutboxEmailJob>> OutboxSet { get; }
    public Mock<DbSet<Class>> ClassSet { get; }
    public Mock<DbSet<Enrollment>> EnrollmentSet { get; }
    public Mock<IAppUrlService> UrlService { get; } = new();
    public Mock<IOutboxEmailProcessor> OutboxProcessor { get; } = new();
    public Mock<IAppNotificationPublisher> Publisher { get; } = new();
    public User Actor { get; }

    public StudentImportTestFixture(UserRole role = UserRole.HopeSchoolRepresentative)
    {
        Actor = new User
        {
            Id = 7,
            FullName = "Hope Representative",
            Email = "actor@example.com",
            Role = role,
            Status = UserStatus.Active
        };
        Users.Add(Actor);
        UserSet = MockDbSetFactory.Create(Users);
        UserSet.Setup(set => set.AddRange(It.IsAny<IEnumerable<User>>()))
            .Callback<IEnumerable<User>>(users => Users.AddRange(users));
        UserSet.Setup(set => set.Remove(It.IsAny<User>()))
            .Callback<User>(user => Users.Remove(user));
        BatchSet = MockDbSetFactory.Create(Batches);
        BatchSet.Setup(set => set.Add(It.IsAny<ImportBatch>()))
            .Callback<ImportBatch>(batch =>
            {
                batch.SubmittedBy = Users.Single(user => user.Id == batch.SubmittedById);
                Batches.Add(batch);
                foreach (var row in batch.Rows)
                {
                    row.ImportBatch = batch;
                    Rows.Add(row);
                }
            });
        RowSet = MockDbSetFactory.Create(Rows);
        OutboxSet = MockDbSetFactory.Create(OutboxJobs);
        OutboxSet.Setup(set => set.AddRange(It.IsAny<IEnumerable<OutboxEmailJob>>()))
            .Callback<IEnumerable<OutboxEmailJob>>(jobs => OutboxJobs.AddRange(jobs));
        AddClass(1);
        ClassSet = MockDbSetFactory.Create(Classes);
        EnrollmentSet = MockDbSetFactory.Create(Enrollments);
        EnrollmentSet.Setup(set => set.Add(It.IsAny<Enrollment>()))
            .Callback<Enrollment>(enrollment => Enrollments.Add(enrollment));

        Context.SetupGet(context => context.Users).Returns(UserSet.Object);
        Context.SetupGet(context => context.ImportBatches).Returns(BatchSet.Object);
        Context.SetupGet(context => context.ImportBatchRows).Returns(RowSet.Object);
        Context.SetupGet(context => context.OutboxEmailJobs).Returns(OutboxSet.Object);
        Context.SetupGet(context => context.Classes).Returns(ClassSet.Object);
        Context.SetupGet(context => context.Enrollments).Returns(EnrollmentSet.Object);

        // Empty sets for the tables the unused-account cleanup checks before deleting a user.
        EmptySet(context => context.Submissions);
        EmptySet(context => context.AttendanceRecords);
        EmptySet(context => context.AttendanceExports);
        EmptySet(context => context.AssessmentAttempts);
        EmptySet(context => context.AssessmentResults);
        EmptySet(context => context.ExerciseResponseDrafts);
        EmptySet(context => context.DictationGameAttempts);
        EmptySet(context => context.StudentContentExposures);
        EmptySet(context => context.LearningEvidenceLedger);
        EmptySet(context => context.StudentLearningPlans);
        EmptySet(context => context.PracticeDecks);
        EmptySet(context => context.StudySessions);
        EmptySet(context => context.GradeComments);

        UrlService.Setup(service => service.GetLoginUrl()).Returns("https://helix.test/login");
        UrlService.Setup(service => service.GetActivationUrl(It.IsAny<string>()))
            .Returns<string>(token => $"https://app.helix.edu.vn/auth/setup-password?token={token}");
        Context.Setup(context => context.ExecuteInTransactionAsync(
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task>, CancellationToken>((action, token) => action(token));
        Context.Setup(context => context.ExecuteClassEnrollmentAsync(
                It.IsAny<long>(), It.IsAny<long>(), It.IsAny<long>(),
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, long, long, Func<CancellationToken, Task>, CancellationToken>((_, _, _, action, token) => action(token));
        Context.Setup(context => context.LockUsersAsync(
                It.IsAny<long[]>(), It.IsAny<CancellationToken>()))
            .Returns(Task.CompletedTask);
        Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(() =>
            {
                var nextUserId = Users.Max(user => user.Id) + 1;
                foreach (var user in Users.Where(user => user.Id == 0))
                    user.Id = nextUserId++;
                var nextBatchId = Batches.Count == 0 ? 1 : Batches.Max(batch => batch.Id) + 1;
                foreach (var batch in Batches.Where(batch => batch.Id == 0))
                    batch.Id = nextBatchId++;
                var nextEnrollmentId = Enrollments.Count == 0 ? 1 : Enrollments.Max(e => e.Id) + 1;
                foreach (var enrollment in Enrollments.Where(e => e.Id == 0))
                    enrollment.Id = nextEnrollmentId++;
                foreach (var row in Batches.SelectMany(batch => batch.Rows))
                {
                    row.ImportBatchId = row.ImportBatch?.Id ?? row.ImportBatchId;
                    if (row.CreatedUser is not null)
                        row.CreatedUserId = row.CreatedUser.Id;
                    if (row.Enrollment is not null)
                        row.EnrollmentId = row.Enrollment.Id;
                }
                return 1;
            });
        CurrentUser.SetupGet(current => current.IsAuthenticated).Returns(true);
        CurrentUser.SetupGet(current => current.UserId).Returns(Actor.Id.ToString());
        Clock.SetupGet(clock => clock.UtcNow).Returns(Now.UtcDateTime);
    }

    private void EmptySet<T>(System.Linq.Expressions.Expression<Func<IApplicationDbContext, DbSet<T>>> property)
        where T : class
        => Context.Setup(property).Returns(MockDbSetFactory.Create(new List<T>()).Object);

    public Class AddClass(long id = 1, string name = "ENG101-01", short capacity = 30, ClassStatus status = ClassStatus.Upcoming)
    {
        var program = new Helix.Domain.Entities.Program
        {
            Id = id,
            Name = "English Program",
            Status = ProgramStatus.Active
        };
        var course = new Course
        {
            Id = id,
            ProgramId = program.Id,
            Program = program,
            Name = "English 101",
            Status = CourseStatus.Active
        };
        var targetClass = new Class
        {
            Id = id,
            CourseId = course.Id,
            Course = course,
            Name = name,
            Capacity = capacity,
            Status = status,
            Enrollments = []
        };
        Classes.Add(targetClass);
        return targetClass;
    }

    public ImportBatch AddBatch(long id = 10, long? ownerId = null, ImportBatchStatus status = ImportBatchStatus.Pending, long? classId = null)
    {
        var owner = ownerId is null || ownerId == Actor.Id
            ? Actor
            : new User { Id = ownerId.Value, FullName = "Other Representative", Role = UserRole.HopeSchoolRepresentative };
        var batch = new ImportBatch
        {
            Id = id,
            SubmittedById = owner.Id,
            SubmittedBy = owner,
            ClassId = classId,
            FileName = "students.xlsx",
            Status = status,
            TotalRecords = 1,
            CreatedAt = Now.AddDays(-1),
            UpdatedAt = Now.AddDays(-1),
            ClientRequestId = Guid.NewGuid(),
            Rows = []
        };
        var row = new ImportBatchRow
        {
            Id = id * 10,
            ImportBatchId = id,
            ImportBatch = batch,
            SourceRowNumber = 2,
            FullName = "Nguyễn Văn An",
            Email = $"student{id}@example.com",
            PendingEmail = status == ImportBatchStatus.Pending ? $"student{id}@example.com" : null,
            Phone = "0901234567",
            ReviewStatus = ImportRowReviewStatus.Pending
        };
        batch.Rows.Add(row);
        Rows.Add(row);
        Batches.Add(batch);
        return batch;
    }

    public static SubmitImportBatchCommand ValidSubmit(long classId = 1) => new(
        Guid.NewGuid(),
        classId,
        "students.xlsx",
        [new SubmitImportBatchRow(2, "Nguyễn Văn An", "an@example.com", "0901234567")]);

    public void VerifyNoSave() => Context.Verify(
        context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
}
