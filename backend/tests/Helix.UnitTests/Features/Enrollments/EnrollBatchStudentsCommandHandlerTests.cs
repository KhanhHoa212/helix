using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Enrollments.Commands.EnrollBatchStudents;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Enrollments;

public class EnrollBatchStudentsCommandHandlerTests
{
    private static readonly DateTimeOffset Now = new(2026, 9, 30, 9, 0, 0, TimeSpan.Zero);

    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<ICurrentUserService> _currentUser = new();
    private readonly Mock<IDateTimeService> _clock = new();
    private readonly AuditScope _auditScope = new() { Current = new AuditLog() };

    private readonly List<User> _users = [];
    private readonly List<Class> _classes = [];
    private readonly List<ImportBatch> _batches = [];
    private readonly List<Enrollment> _enrollments = [];
    private readonly List<Notification> _notifications = [];

    private readonly User _coordinator;
    private readonly Course _course;

    public EnrollBatchStudentsCommandHandlerTests()
    {
        _coordinator = new User
        {
            Id = 10,
            FullName = "Test Coordinator",
            Email = "coordinator@example.com",
            Role = UserRole.Coordinator,
            Status = UserStatus.Active
        };
        _users.Add(_coordinator);

        _course = new Course
        {
            Id = 1,
            Name = "English Level 1",
            Program = new Helix.Domain.Entities.Program { Status = ProgramStatus.Active }
        };

        _currentUser.Setup(s => s.UserId).Returns(_coordinator.Id.ToString());
        _currentUser.Setup(s => s.Email).Returns(_coordinator.Email);
        _currentUser.Setup(s => s.IsAuthenticated).Returns(true);
        _clock.Setup(c => c.UtcNow).Returns(Now.UtcDateTime);

        var userSet = MockDbSetFactory.Create(_users);
        var classSet = MockDbSetFactory.Create(_classes);
        var batchSet = MockDbSetFactory.Create(_batches);
        var enrollmentSet = MockDbSetFactory.Create(_enrollments);
        var notificationSet = MockDbSetFactory.Create(_notifications);

        _context.Setup(c => c.Users).Returns(userSet.Object);
        _context.Setup(c => c.Classes).Returns(classSet.Object);
        _context.Setup(c => c.ImportBatches).Returns(batchSet.Object);
        _context.Setup(c => c.Enrollments).Returns(enrollmentSet.Object);
        _context.Setup(c => c.Notifications).Returns(notificationSet.Object);
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _context.Setup(c => c.ExecuteClassEnrollmentAsync(It.IsAny<long>(), It.IsAny<long>(), It.IsAny<long>(),
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((long actor, long source, long target, Func<CancellationToken, Task> action, CancellationToken ct) => action(ct));
    }

    private EnrollBatchStudentsCommandHandler CreateHandler() =>
        new(_context.Object, _currentUser.Object, _clock.Object, _auditScope,
            new Helix.Application.Common.Notifications.AppNotificationPublisher(
                _context.Object, _clock.Object, Microsoft.Extensions.Logging.Abstractions.NullLogger<Helix.Application.Common.Notifications.AppNotificationPublisher>.Instance));

    [Fact]
    public async Task Handle_ValidBatchAndClass_EnrollsStudentsAndCreatesNotifications()
    {
        var student1 = new User { Id = 101, FullName = "Student One", Email = "one@test.com", Role = UserRole.Student, Status = UserStatus.Active };
        var student2 = new User { Id = 102, FullName = "Student Two", Email = "two@test.com", Role = UserRole.Student, Status = UserStatus.Active };
        _users.AddRange([student1, student2]);

        var testClass = new Class
        {
            Id = 5,
            Name = "ENG101-01",
            CourseId = _course.Id,
            Course = _course,
            Capacity = 30,
            Status = ClassStatus.Upcoming
        };
        _classes.Add(testClass);

        var batch = new ImportBatch
        {
            Id = 1,
            Status = ImportBatchStatus.Approved,
            TotalRecords = 2,
            Rows =
            [
                new ImportBatchRow { Id = 1, ImportBatchId = 1, FullName = "Student One", Email = "one@test.com", CreatedUserId = 101 },
                new ImportBatchRow { Id = 2, ImportBatchId = 1, FullName = "Student Two", Email = "two@test.com", CreatedUserId = 102 }
            ]
        };
        _batches.Add(batch);

        var result = await CreateHandler().Handle(new EnrollBatchStudentsCommand(batch.Id, testClass.Id), CancellationToken.None);

        Assert.Equal(2, result.EnrolledCount);
        Assert.Equal(0, result.AlreadyEnrolledCount);
        Assert.Equal(2, result.TotalActiveInClass);
        Assert.Equal(30, result.ClassCapacity);
        Assert.Equal(2, _enrollments.Count);
        Assert.All(_enrollments, e =>
        {
            Assert.Equal(testClass.Id, e.ClassId);
            Assert.Equal(EnrollmentStatus.Active, e.Status);
            Assert.Equal(Now, e.EnrolledAt);
        });
        Assert.Equal(2, _notifications.Count);
        Assert.All(_notifications, n =>
        {
            Assert.Equal(NotificationType.Enrollment, n.Type);
            Assert.Contains("ENG101-01", n.Title);
            Assert.Equal("/student/courses", n.LinkUrl);
        });
    }

    [Fact]
    public async Task Handle_WithEmailServices_EmailsOnlyActiveStudentsAfterCommit()
    {
        // Arrange: one active account (needs the class email) and one pending account
        // (already has its activation email, so no second email).
        _users.AddRange([
            new User { Id = 101, FullName = "Active One", Email = "one@test.com", Role = UserRole.Student, Status = UserStatus.Active },
            new User { Id = 102, FullName = "Pending Two", Email = "two@test.com", Role = UserRole.Student, Status = UserStatus.Pending },
        ]);
        var testClass = new Class { Id = 5, Name = "ENG101-01", CourseId = _course.Id, Course = _course, Capacity = 30, Status = ClassStatus.Upcoming };
        _classes.Add(testClass);
        _batches.Add(new ImportBatch
        {
            Id = 1,
            Status = ImportBatchStatus.Approved,
            TotalRecords = 2,
            Rows =
            [
                new ImportBatchRow { Id = 1, ImportBatchId = 1, Email = "one@test.com", CreatedUserId = 101 },
                new ImportBatchRow { Id = 2, ImportBatchId = 1, Email = "two@test.com", CreatedUserId = 102 },
            ],
        });
        var outbox = new List<OutboxEmailJob>();
        _context.Setup(c => c.OutboxEmailJobs).Returns(MockDbSetFactory.Create(outbox).Object);
        var url = new Mock<IAppUrlService>();
        url.Setup(u => u.GetLoginUrl()).Returns("https://helix.test/login");
        var processor = new Mock<IOutboxEmailProcessor>();
        var handler = new EnrollBatchStudentsCommandHandler(
            _context.Object, _currentUser.Object, _clock.Object, _auditScope,
            new Helix.Application.Common.Notifications.AppNotificationPublisher(
                _context.Object, _clock.Object, Microsoft.Extensions.Logging.Abstractions.NullLogger<Helix.Application.Common.Notifications.AppNotificationPublisher>.Instance),
            url.Object, processor.Object);

        // Act
        await handler.Handle(new EnrollBatchStudentsCommand(1, testClass.Id), CancellationToken.None);

        // Assert
        var job = Assert.Single(outbox);
        Assert.Equal("one@test.com", job.ToEmail);
        Assert.Contains("ENG101-01", job.Subject);
        Assert.Contains("https://helix.test/login", job.Body);
        Assert.All(_notifications, n => Assert.StartsWith("Đã xếp vào lớp", n.Title));
        processor.Verify(p => p.Trigger(), Times.Once);
    }

    [Fact]
    public async Task Handle_NotCoordinatorOrAdmin_ThrowsForbiddenAccessException()
    {
        _coordinator.Role = UserRole.Student;

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            CreateHandler().Handle(new EnrollBatchStudentsCommand(1, 1), CancellationToken.None));
    }

    [Theory]
    [InlineData(EnrollmentStatus.Dropped)]
    [InlineData(EnrollmentStatus.Transferred)]
    public async Task Handle_StudentReturnsToClass_PreservesClosedEnrollmentPeriod(EnrollmentStatus previousStatus)
    {
        // Arrange
        var enrolledAt = Now.AddDays(-10);
        var unenrolledAt = Now.AddDays(-5);
        var previous = new Enrollment
        {
            Id = 12,
            StudentId = 101,
            ClassId = 5,
            Status = previousStatus,
            EnrolledAt = enrolledAt,
            UnenrolledAt = unenrolledAt,
            TransferredToClassId = previousStatus == EnrollmentStatus.Transferred ? 6 : null
        };
        _enrollments.Add(previous);
        _users.Add(new User { Id = 101, Role = UserRole.Student, Status = UserStatus.Active });
        _classes.Add(new Class
        {
            Id = 5, Name = "ENG101-01", Course = _course, Capacity = 1,
            Status = ClassStatus.Upcoming, Enrollments = [previous]
        });
        _batches.Add(new ImportBatch
        {
            Id = 1, Status = ImportBatchStatus.Approved,
            Rows = [new ImportBatchRow { Id = 1, Email = "one@test.com", CreatedUserId = 101 }]
        });

        // Act
        var result = await CreateHandler().Handle(new EnrollBatchStudentsCommand(1, 5), CancellationToken.None);

        // Assert
        Assert.Equal(1, result.EnrolledCount);
        Assert.Equal(1, result.TotalActiveInClass);
        Assert.Equal(previousStatus, previous.Status);
        Assert.Equal(enrolledAt, previous.EnrolledAt);
        Assert.Equal(unenrolledAt, previous.UnenrolledAt);
        Assert.Equal(previousStatus == EnrollmentStatus.Transferred ? (long?)6 : null, previous.TransferredToClassId);
        Assert.Equal(2, _enrollments.Count);
        var current = Assert.Single(_enrollments, item => item.Status == EnrollmentStatus.Active);
        Assert.NotSame(previous, current);
        Assert.Equal(Now, current.EnrolledAt);
        Assert.Null(current.UnenrolledAt);
        Assert.Null(current.TransferredToClassId);
        Assert.Single(_notifications);
    }

    [Fact]
    public async Task Handle_BatchNotApproved_ThrowsConflictException()
    {
        var testClass = new Class { Id = 5, Name = "ENG101-01", Course = _course, Capacity = 30, Status = ClassStatus.Upcoming };
        _classes.Add(testClass);

        var batch = new ImportBatch
        {
            Id = 1,
            Status = ImportBatchStatus.Pending,
            Rows = [new ImportBatchRow { Id = 1, Email = "one@test.com", CreatedUserId = 101 }]
        };
        _batches.Add(batch);

        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            CreateHandler().Handle(new EnrollBatchStudentsCommand(batch.Id, testClass.Id), CancellationToken.None));
        Assert.Contains("Only approved batches", ex.Message);
    }

    [Fact]
    public async Task Handle_ClassArchived_ThrowsConflictException()
    {
        var testClass = new Class { Id = 5, Name = "ENG101-01", Course = _course, Capacity = 30, Status = ClassStatus.Archived };
        _classes.Add(testClass);

        var batch = new ImportBatch
        {
            Id = 1,
            Status = ImportBatchStatus.Approved,
            Rows = [new ImportBatchRow { Id = 1, Email = "one@test.com", CreatedUserId = 101 }]
        };
        _batches.Add(batch);

        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            CreateHandler().Handle(new EnrollBatchStudentsCommand(batch.Id, testClass.Id), CancellationToken.None));
        Assert.Contains("status 'Archived'", ex.Message);
    }

    [Fact]
    public async Task Handle_CapacityExceeded_ThrowsConflictException()
    {
        var student1 = new User { Id = 101, FullName = "Student One", Email = "one@test.com", Role = UserRole.Student };
        var student2 = new User { Id = 102, FullName = "Student Two", Email = "two@test.com", Role = UserRole.Student };
        _users.AddRange([student1, student2]);

        var testClass = new Class
        {
            Id = 5,
            Name = "ENG101-01",
            Course = _course,
            Capacity = 1, // Only 1 seat available
            Status = ClassStatus.Upcoming
        };
        _classes.Add(testClass);

        var batch = new ImportBatch
        {
            Id = 1,
            Status = ImportBatchStatus.Approved,
            Rows =
            [
                new ImportBatchRow { Id = 1, Email = "one@test.com", CreatedUserId = 101 },
                new ImportBatchRow { Id = 2, Email = "two@test.com", CreatedUserId = 102 }
            ]
        };
        _batches.Add(batch);

        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            CreateHandler().Handle(new EnrollBatchStudentsCommand(batch.Id, testClass.Id), CancellationToken.None));
        Assert.Contains("capacity exceeded", ex.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Handle_StudentAlreadyEnrolled_SkipsGracefully()
    {
        var student1 = new User { Id = 101, FullName = "Student One", Email = "one@test.com", Role = UserRole.Student };
        var student2 = new User { Id = 102, FullName = "Student Two", Email = "two@test.com", Role = UserRole.Student };
        _users.AddRange([student1, student2]);

        var existingEnrollment = new Enrollment
        {
            Id = 1,
            StudentId = 101,
            ClassId = 5,
            Status = EnrollmentStatus.Active
        };
        _enrollments.Add(existingEnrollment);

        var testClass = new Class
        {
            Id = 5,
            Name = "ENG101-01",
            Course = _course,
            Capacity = 30,
            Status = ClassStatus.Upcoming,
            Enrollments = [existingEnrollment]
        };
        _classes.Add(testClass);

        var batch = new ImportBatch
        {
            Id = 1,
            Status = ImportBatchStatus.Approved,
            Rows =
            [
                new ImportBatchRow { Id = 1, Email = "one@test.com", CreatedUserId = 101 },
                new ImportBatchRow { Id = 2, Email = "two@test.com", CreatedUserId = 102 }
            ]
        };
        _batches.Add(batch);

        var result = await CreateHandler().Handle(new EnrollBatchStudentsCommand(batch.Id, testClass.Id), CancellationToken.None);

        Assert.Equal(1, result.EnrolledCount);
        Assert.Equal(1, result.AlreadyEnrolledCount);
        Assert.Equal(2, result.TotalActiveInClass);
    }
}
