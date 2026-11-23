using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Enrollments.Commands.EnrollBatchStudents;
using Helix.Application.Features.Notifications.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Enrollments;

public class EnrollmentReportCoverageTests
{
    [Fact]
    public async Task Enroll_OneSelectedStudent_DoesNotEnrollOtherBatchMembers()
    {
        var f = new Fixture();
        var result = await f.Handle([101]);
        Assert.Equal(101, Assert.Single(f.Enrollments).StudentId);
        Assert.Equal(101, Assert.Single(f.Notifications).UserId);
        Assert.Equal(1, result.EnrolledCount);
        Assert.Equal(1, result.TotalActiveInClass);
        f.SavedOnce();
    }

    [Fact]
    public async Task Enroll_SelectedStudentAlreadyActive_ReturnsSkippedCountWithoutDuplicates()
    {
        var f = new Fixture();
        f.AddActiveEnrollment(101);
        var result = await f.Handle([101]);
        Assert.Equal(0, result.EnrolledCount);
        Assert.Equal(1, result.AlreadyEnrolledCount);
        Assert.Single(f.Enrollments);
        Assert.Empty(f.Notifications);
        f.Realtime.Verify(r => r.PushNotificationsAsync(It.IsAny<IEnumerable<long>>(),
            It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Enroll_OneSeatRemaining_AllowsExactlyOneSelectedStudent()
    {
        var f = new Fixture();
        f.Target.Capacity = 2;
        f.AddActiveEnrollment(999);
        var result = await f.Handle([101]);
        Assert.Equal(1, result.EnrolledCount);
        Assert.Equal(2, result.TotalActiveInClass);
        f.SavedOnce();
    }

    [Theory]
    [InlineData("unauthenticated")]
    [InlineData("wrong-role")]
    [InlineData("inactive-actor")]
    public async Task Enroll_InvalidActor_DoesNotEnterEnrollmentTransaction(string state)
    {
        var f = new Fixture();
        if (state == "unauthenticated") f.Current.SetupGet(u => u.IsAuthenticated).Returns(false);
        if (state == "wrong-role") f.Actor.Role = UserRole.Mentor;
        if (state == "inactive-actor") f.Actor.Status = UserStatus.Inactive;
        var error = await Record.ExceptionAsync(() => f.Handle([101]));
        if (state == "unauthenticated") Assert.IsType<UnauthorizedAccessException>(error);
        else Assert.IsType<ForbiddenAccessException>(error);
        f.Db.Verify(d => d.ExecuteClassEnrollmentAsync(It.IsAny<long>(), It.IsAny<long>(), It.IsAny<long>(),
            It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Never);
        f.NotSaved();
    }

    [Theory]
    [InlineData("missing-batch")]
    [InlineData("missing-class")]
    [InlineData("pending-batch")]
    [InlineData("completed-class")]
    [InlineData("unresolved-students")]
    [InlineData("selection-outside-batch")]
    [InlineData("over-capacity")]
    public async Task Enroll_InvalidBatchOrSelection_RejectsBeforeAddingRecords(string state)
    {
        var f = new Fixture();
        if (state == "missing-batch") f.Batches.Clear();
        if (state == "missing-class") f.Classes.Clear();
        if (state == "pending-batch") f.Batch.Status = ImportBatchStatus.Pending;
        if (state == "completed-class") f.Target.Status = ClassStatus.Completed;
        if (state == "unresolved-students")
        {
            foreach (var row in f.Batch.Rows) row.CreatedUserId = null;
            f.Users.RemoveAll(u => u.Role == UserRole.Student);
        }
        if (state == "over-capacity") f.Target.Capacity = 0;
        var error = await Record.ExceptionAsync(() => f.Handle(state == "selection-outside-batch" ? [999] : [101]));
        if (state.StartsWith("missing-")) Assert.IsType<NotFoundException>(error);
        else if (state is "unresolved-students" or "selection-outside-batch") Assert.IsType<ValidationException>(error);
        else Assert.IsType<ConflictException>(error);
        Assert.Empty(f.Enrollments);
        Assert.Empty(f.Notifications);
        f.NotSaved();
    }

    [Theory]
    [InlineData(0, 5)]
    [InlineData(1, 0)]
    public void Validate_NonPositiveIdentifiers_ReturnsFieldErrors(long batchId, long classId)
    {
        var result = new EnrollBatchStudentsCommandValidator().Validate(new EnrollBatchStudentsCommand(batchId, classId));
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == (batchId == 0 ? "BatchId" : "ClassId"));
    }

    [Fact]
    public void Validate_ValidIdentifiersAndOptionalSubset_AcceptsRequest()
    {
        Assert.True(new EnrollBatchStudentsCommandValidator().Validate(new EnrollBatchStudentsCommand(1, 5, [101])).IsValid);
    }

    [Fact]
    public async Task Enroll_UnlinkedExistingStudent_ResolvesEmailCaseInsensitively()
    {
        var f = new Fixture();
        f.Batch.Rows.First().CreatedUserId = null;
        f.Batch.Rows.First().Email = "ONE@TEST.COM";
        var result = await f.Handle([101]);
        Assert.Equal(1, result.EnrolledCount);
        Assert.Equal(101, Assert.Single(f.Enrollments).StudentId);
        f.SavedOnce();
    }

    [Fact]
    public async Task Enroll_RepeatedStudentReferences_CreatesOneEnrollmentAndNotification()
    {
        var f = new Fixture();
        f.Batch.Rows.Last().CreatedUserId = 101;
        var result = await f.Handle();
        Assert.Equal(1, result.EnrolledCount);
        Assert.Single(f.Enrollments);
        Assert.Single(f.Notifications);
    }

    [Fact]
    public async Task Enroll_FillsCapacityExactly_ReturnsConsistentCounts()
    {
        var f = new Fixture();
        f.Target.Capacity = 2;
        var result = await f.Handle();
        Assert.Equal(2, result.EnrolledCount);
        Assert.Equal(0, result.AlreadyEnrolledCount);
        Assert.Equal(2, result.TotalActiveInClass);
        Assert.Equal(2, result.ClassCapacity);
        f.SavedOnce();
    }

    [Fact]
    public async Task Enroll_CompletesTransactionBeforePushingRealtimeNotification()
    {
        var f = new Fixture();
        var transactionCompleted = false;
        f.Db.Setup(d => d.ExecuteClassEnrollmentAsync(10, 5, 5,
            It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns(async (long _, long _, long _, Func<CancellationToken, Task> operation, CancellationToken ct) =>
            {
                await operation(ct);
                Assert.NotNull(f.Audit.Current!.Details);
                transactionCompleted = true;
            });
        f.Realtime.Setup(r => r.PushNotificationAsync(It.IsAny<long>(),
            It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()))
            .Callback(() => Assert.True(transactionCompleted)).Returns(Task.CompletedTask);
        await f.Handle();
        f.Realtime.Verify(r => r.PushNotificationAsync(101L,
            It.Is<NotificationDto>(n => n.Id > 0 && n.Type == NotificationType.Enrollment), It.IsAny<CancellationToken>()), Times.Once);
        f.Realtime.Verify(r => r.PushNotificationAsync(102L,
            It.Is<NotificationDto>(n => n.Id > 0 && n.Type == NotificationType.Enrollment), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Enroll_SaveFails_DoesNotPushRealtimeOrReturnSuccess()
    {
        var f = new Fixture();
        f.Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateException("Injected failure"));
        await Assert.ThrowsAsync<DbUpdateException>(() => f.Handle());
        f.Realtime.Verify(r => r.PushNotificationAsync(It.IsAny<long>(),
            It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Enroll_RoleChangesWhileWaitingForLock_RechecksAuthorization()
    {
        var f = new Fixture();
        f.Db.Setup(d => d.ExecuteClassEnrollmentAsync(10, 5, 5,
            It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns(async (long _, long _, long _, Func<CancellationToken, Task> operation, CancellationToken ct) =>
            {
                f.Actor.Role = UserRole.Student;
                await operation(ct);
            });
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Handle());
        Assert.Empty(f.Enrollments);
        f.NotSaved();
    }

    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Db { get; } = new();
        public Mock<ICurrentUserService> Current { get; } = new();
        public Mock<IDateTimeService> Clock { get; } = new();
        public Mock<INotificationRealtimeService> Realtime { get; } = new();
        public AuditScope Audit { get; } = new() { Current = new AuditLog() };
        public User Actor { get; } = new() { Id = 10, Role = UserRole.Coordinator, Status = UserStatus.Active };
        public List<User> Users { get; } = [];
        public List<Class> Classes { get; } = [];
        public List<ImportBatch> Batches { get; } = [];
        public List<Enrollment> Enrollments { get; } = [];
        public List<Notification> Notifications { get; } = [];
        public Class Target { get; } = new()
        {
            Id = 5, Name = "Class A", Capacity = 30, Status = ClassStatus.Upcoming,
            CourseId = 1, Course = new Course { Id = 1, Name = "English", Program = new Helix.Domain.Entities.Program { Status = ProgramStatus.Active } }
        };
        public ImportBatch Batch { get; } = new()
        {
            Id = 1, Status = ImportBatchStatus.Approved,
            Rows = [new() { CreatedUserId = 101, Email = "one@test.com" }, new() { CreatedUserId = 102, Email = "two@test.com" }]
        };

        public Fixture()
        {
            Users.AddRange([Actor, new User { Id = 101, Email = "one@test.com", Role = UserRole.Student, Status = UserStatus.Active },
                new User { Id = 102, Email = "two@test.com", Role = UserRole.Student, Status = UserStatus.Active }]);
            Classes.Add(Target);
            Batches.Add(Batch);
            Db.SetupGet(d => d.Users).Returns(MockDbSetFactory.Create(Users).Object);
            Db.SetupGet(d => d.Classes).Returns(MockDbSetFactory.Create(Classes).Object);
            Db.SetupGet(d => d.ImportBatches).Returns(MockDbSetFactory.Create(Batches).Object);
            Db.SetupGet(d => d.Enrollments).Returns(MockDbSetFactory.Create(Enrollments).Object);
            Db.SetupGet(d => d.Notifications).Returns(MockDbSetFactory.Create(Notifications).Object);
            long nextId = 1;
            Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()))
                .Callback(() =>
                {
                    foreach (var n in Notifications.Where(x => x.Id == 0))
                    {
                        n.Id = nextId++;
                    }
                })
                .ReturnsAsync(1);
            Db.Setup(d => d.ExecuteClassEnrollmentAsync(It.IsAny<long>(), It.IsAny<long>(), It.IsAny<long>(),
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, long _, long _, Func<CancellationToken, Task> operation, CancellationToken ct) => operation(ct));
            Current.SetupGet(u => u.IsAuthenticated).Returns(true);
            Current.SetupGet(u => u.UserId).Returns("10");
            Clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 9, 30, 9, 0, 0, DateTimeKind.Utc));
            Realtime.Setup(r => r.PushNotificationsAsync(It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationDto>(),
                It.IsAny<CancellationToken>())).Returns(Task.CompletedTask);
        }

        public Task<Helix.Application.Features.Enrollments.DTOs.BatchEnrollmentResultDto> Handle(IReadOnlyList<long>? subset = null)
            => new EnrollBatchStudentsCommandHandler(Db.Object, Current.Object, Clock.Object, Audit,
                new Helix.Application.Common.Notifications.AppNotificationPublisher(Db.Object, Clock.Object, Microsoft.Extensions.Logging.Abstractions.NullLogger<Helix.Application.Common.Notifications.AppNotificationPublisher>.Instance, Realtime.Object))
                .Handle(new(1, 5, subset), CancellationToken.None);

        public void AddActiveEnrollment(long studentId)
        {
            var enrollment = new Enrollment { ClassId = 5, StudentId = studentId, Status = EnrollmentStatus.Active };
            Target.Enrollments.Add(enrollment);
            Enrollments.Add(enrollment);
        }

        public void SavedOnce() => Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        public void NotSaved() => Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
}
