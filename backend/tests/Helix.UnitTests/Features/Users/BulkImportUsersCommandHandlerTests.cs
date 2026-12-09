using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users.Commands.BulkImportUsers;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.Extensions.Logging;
using MockQueryable.Moq;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.Users;

public class BulkImportUsersCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<IOutboxEmailProcessor> _outboxProcessorMock = new();
    private readonly Mock<IAppUrlService> _urlMock = new();
    private readonly Mock<IAuditScope> _auditScopeMock = new();
    private readonly Mock<ICurrentUserService> _currentUserMock = new();
    private readonly List<OutboxEmailJob> _outboxJobs = new();
    private readonly List<BulkImportRequest> _importRequests = new();
    private readonly BulkImportUsersCommandHandler _handler;
    private const long ActorId = 7;

    public BulkImportUsersCommandHandlerTests()
    {
        _urlMock
            .Setup(u => u.GetActivationUrl(It.IsAny<string>()))
            .Returns<string>(token => $"http://localhost:5173/auth/setup-password?token={token}");

        var outboxDbSetMock = _outboxJobs.BuildMockDbSet();
        outboxDbSetMock.Setup(d => d.AddRange(It.IsAny<IEnumerable<OutboxEmailJob>>()))
            .Callback<IEnumerable<OutboxEmailJob>>(jobs => _outboxJobs.AddRange(jobs));
        _contextMock.Setup(c => c.OutboxEmailJobs).Returns(outboxDbSetMock.Object);

        var requestDbSetMock = _importRequests.BuildMockDbSet();
        requestDbSetMock.Setup(d => d.Add(It.IsAny<BulkImportRequest>()))
            .Callback<BulkImportRequest>(request => _importRequests.Add(request));
        _contextMock.Setup(c => c.BulkImportRequests).Returns(requestDbSetMock.Object);

        _contextMock.Setup(c => c.ImportBatchRows).Returns(new List<ImportBatchRow>().BuildMockDbSet().Object);

        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(ActorId.ToString());

        // Execute the transaction body inline like the real DbContext does.
        _contextMock.Setup(c => c.ExecuteInTransactionAsync(
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task>, CancellationToken>((operation, token) => operation(token));

        // The class lock helper also owns the transaction boundary; execute the
        // operation inline for handler-level tests.
        _contextMock.Setup(c => c.ExecuteClassEnrollmentAsync(
                It.IsAny<long>(), It.IsAny<long>(), It.IsAny<long>(),
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, long, long, Func<CancellationToken, Task>, CancellationToken>(
                (_, _, _, operation, token) => operation(token));

        var clockMock = new Mock<IDateTimeService>();
        clockMock.Setup(c => c.UtcNow).Returns(DateTime.UtcNow);

        _handler = new BulkImportUsersCommandHandler(
            _contextMock.Object,
            _currentUserMock.Object,
            _outboxProcessorMock.Object,
            _auditScopeMock.Object,
            _urlMock.Object,
            clockMock.Object,
            Mock.Of<IAppNotificationPublisher>(),
            Mock.Of<ILogger<BulkImportUsersCommandHandler>>());
    }

    private static Course ActiveCourse(
        ProgramStatus programStatus = ProgramStatus.Active,
        CourseStatus courseStatus = CourseStatus.Active) => new()
    {
        Id = 5,
        Name = "IELTS Course",
        Status = courseStatus,
        Program = new Helix.Domain.Entities.Program { Id = 3, Name = "Hope English 2026", Status = programStatus }
    };

    private static List<User> UsersWithAdmin() => new()
    {
        new() { Id = ActorId, Email = "admin@helix.local", Role = UserRole.Admin, Status = UserStatus.Active }
    };

    [Fact]
    public async Task Handle_WithValidRows_CreatesUsersInActiveStatusAndQueuesOutboxJobs()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(UsersWithAdmin().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var rows = new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "a@helix.local", "0901234567"),
            new("Tran Thi B", "b@helix.local", null)
        };
        var command = new BulkImportUsersCommand(Guid.NewGuid(), rows);

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(2, result.CreatedCount);
        Assert.Equal(0, result.SkippedCount);
        Assert.Equal(2, result.CreatedUsers.Count);
        _contextMock.Verify(c => c.Users.AddRange(It.Is<IEnumerable<User>>(u => u.Count() == 2 && u.All(x => x.Status == UserStatus.Active))), Times.Once);
        Assert.Equal(2, _outboxJobs.Count);
        Assert.Contains(_outboxJobs, j => j.ToEmail == "a@helix.local" && j.Body.Contains("/auth/setup-password?token="));
        Assert.Contains(_outboxJobs, j => j.ToEmail == "b@helix.local" && j.Body.Contains("/auth/setup-password?token="));
        _outboxProcessorMock.Verify(p => p.Trigger(), Times.Once);
        Assert.Single(_importRequests);
    }

    [Fact]
    public async Task Handle_WhenEmailAlreadyInDatabase_ThrowsConflictExceptionAndDoesNotQueueOutbox()
    {
        // Arrange
        var existingUsers = UsersWithAdmin();
        existingUsers.Add(
            new() { Id = 1, Email = "a@helix.local", Role = UserRole.Student, Status = UserStatus.Active }
        );
        _contextMock.Setup(c => c.Users).Returns(existingUsers.BuildMockDbSet().Object);

        var rows = new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "a@helix.local", "0901234567")
        };
        var command = new BulkImportUsersCommand(Guid.NewGuid(), rows);

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() => _handler.Handle(command, CancellationToken.None));
        Assert.Empty(_outboxJobs);
        _outboxProcessorMock.Verify(p => p.Trigger(), Times.Never);
    }

    [Fact]
    public async Task Handle_WithFileName_AuditsCountsAndRequestId_WithoutStudentEmails()
    {
        // Arrange
        var auditLog = new AuditLog();
        var auditScope = new AuditScope { Current = auditLog };
        var handler = new BulkImportUsersCommandHandler(
            _contextMock.Object,
            _currentUserMock.Object,
            _outboxProcessorMock.Object,
            auditScope,
            _urlMock.Object,
            Mock.Of<IDateTimeService>(),
            Mock.Of<IAppNotificationPublisher>(),
            Mock.Of<ILogger<BulkImportUsersCommandHandler>>());

        _contextMock.Setup(c => c.Users).Returns(UsersWithAdmin().BuildMockDbSet().Object);
        // The database assigns the request id on the first save; the audit row is written with the second.
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() => _importRequests.ForEach(r => r.Id = r.Id == 0 ? 77 : r.Id))
            .ReturnsAsync(1);

        var rows = new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "a@helix.local", "0901234567"),
            new("Tran Thi B", "b@helix.local", null)
        };
        var command = new BulkImportUsersCommand(Guid.NewGuid(), rows, "students_k18.xlsx");

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(2, result.CreatedCount);
        Assert.Equal("77", auditLog.EntityId);
        Assert.Equal("BulkImportRequest", command.AuditEntityType);
        Assert.NotNull(auditLog.Details);
        Assert.Contains("Accounts: 2 student accounts added", auditLog.Details);
        Assert.Contains("File: students_k18.xlsx", auditLog.Details);
        Assert.Contains("Status: Active", auditLog.Details);
        // REV-02: the trail is readable and exportable from the Admin area; no student PII in it.
        Assert.DoesNotContain("@helix.local", auditLog.Details);
        Assert.DoesNotContain("Nguyen Van A", auditLog.Details);
        _outboxProcessorMock.Verify(p => p.Trigger(), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenSameRequestKeyAndPayloadRetried_ReturnsStoredResultWithoutCreatingDuplicates()
    {
        // Arrange — first attempt already committed (users + outbox + idempotency record).
        _contextMock.Setup(c => c.Users).Returns(UsersWithAdmin().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var rows = new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "a@helix.local", "0901234567")
        };
        var requestId = Guid.NewGuid();
        var first = await _handler.Handle(new BulkImportUsersCommand(requestId, rows, "retry.xlsx"), CancellationToken.None);
        Assert.Equal(1, first.CreatedCount);
        var storedUser = Assert.Single(first.CreatedUsers);

        // Act — same key + same payload (e.g. lost response retried by the client).
        var replay = await _handler.Handle(new BulkImportUsersCommand(requestId, rows, "retry.xlsx"), CancellationToken.None);

        // Assert — stored result returned, no second batch of accounts or emails.
        Assert.Equal(first.CreatedCount, replay.CreatedCount);
        Assert.Equal(storedUser.Id, Assert.Single(replay.CreatedUsers).Id);
        Assert.Equal(storedUser.Email, Assert.Single(replay.CreatedUsers).Email);
        _contextMock.Verify(c => c.Users.AddRange(It.IsAny<IEnumerable<User>>()), Times.Once);
        Assert.Single(_importRequests);
    }

    [Fact]
    public async Task Handle_WhenSameRequestKeyWithDifferentPayload_ThrowsConflictException()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(UsersWithAdmin().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var requestId = Guid.NewGuid();
        var first = await _handler.Handle(
            new BulkImportUsersCommand(requestId, new List<BulkImportUserRow> { new("Nguyen Van A", "a@helix.local", null) }),
            CancellationToken.None);
        Assert.Equal(1, first.CreatedCount);

        // Act & Assert — same key must never silently apply different data.
        await Assert.ThrowsAsync<ConflictException>(() => _handler.Handle(
            new BulkImportUsersCommand(requestId, new List<BulkImportUserRow> { new("Someone Else", "other@helix.local", null) }),
            CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WithClassIdAndAvailableCapacity_CreatesUsersAndActiveEnrollments()
    {
        // Arrange
        var addedUsers = new List<User>();
        var usersDbSet = UsersWithAdmin().BuildMockDbSet();
        usersDbSet.Setup(d => d.AddRange(It.IsAny<IEnumerable<User>>()))
            .Callback<IEnumerable<User>>(items => addedUsers.AddRange(items));
        _contextMock.Setup(c => c.Users).Returns(usersDbSet.Object);

        var targetClass = new Class
        {
            Course = ActiveCourse(),
            Id = 20,
            Name = "IELTS K18",
            Capacity = 5,
            Status = ClassStatus.Upcoming,
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(30)),
            Enrollments = new List<Enrollment>
            {
                new() { StudentId = 1, Status = EnrollmentStatus.Active },
                new() { StudentId = 2, Status = EnrollmentStatus.Active }
            }
        };
        _contextMock.Setup(c => c.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);

        var addedEnrollments = new List<Enrollment>();
        var enrollmentsDbSet = new List<Enrollment>().BuildMockDbSet();
        enrollmentsDbSet.Setup(d => d.AddRange(It.IsAny<IEnumerable<Enrollment>>()))
            .Callback<IEnumerable<Enrollment>>(items => addedEnrollments.AddRange(items));
        _contextMock.Setup(c => c.Enrollments).Returns(enrollmentsDbSet.Object);

        var nextId = 100L;
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1)
            .Callback(() =>
            {
                foreach (var user in addedUsers.Where(user => user.Id == 0))
                {
                    user.Id = nextId++;
                }
            });

        var auditLog = new AuditLog();
        var handler = new BulkImportUsersCommandHandler(
            _contextMock.Object,
            _currentUserMock.Object,
            _outboxProcessorMock.Object,
            new AuditScope { Current = auditLog },
            _urlMock.Object,
            BuildClock(),
            Mock.Of<IAppNotificationPublisher>(),
            Mock.Of<ILogger<BulkImportUsersCommandHandler>>());

        var rows = new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "a@helix.local", "0901234567"),
            new("Tran Thi B", "b@helix.local", null)
        };

        // Act
        var result = await handler.Handle(
            new BulkImportUsersCommand(Guid.NewGuid(), rows, "students_k18.xlsx", targetClass.Id),
            CancellationToken.None);

        // Assert
        Assert.Equal(2, result.CreatedCount);
        Assert.Equal(targetClass.Id, result.ClassId);
        Assert.Equal(targetClass.Name, result.ClassName);
        Assert.Equal(4, result.EnrolledCount);
        Assert.Equal(targetClass.Capacity, result.ClassCapacity);
        Assert.Equal(2, addedUsers.Count);
        Assert.Equal(2, addedEnrollments.Count);
        Assert.All(addedEnrollments, enrollment =>
        {
            Assert.Equal(targetClass.Id, enrollment.ClassId);
            Assert.Equal(EnrollmentStatus.Active, enrollment.Status);
        });
        Assert.Contains("Class: IELTS K18 (ID: 20)", auditLog.Details);
        Assert.Contains(
            "Enrollments: 2 students added; class now has 4 active enrollments",
            auditLog.Details);
        _contextMock.Verify(c => c.ExecuteClassEnrollmentAsync(
            ActorId, targetClass.Id, targetClass.Id,
            It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Once);
        _outboxProcessorMock.Verify(p => p.Trigger(), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenClassCapacityWouldBeExceeded_ThrowsValidationExceptionWithCapacityCode()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(UsersWithAdmin().BuildMockDbSet().Object);

        var targetClass = new Class
        {
            Course = ActiveCourse(),
            Id = 21,
            Name = "IELTS K19",
            Capacity = 3,
            Status = ClassStatus.Upcoming,
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(30)),
            Enrollments = new List<Enrollment>
            {
                new() { StudentId = 1, Status = EnrollmentStatus.Active },
                new() { StudentId = 2, Status = EnrollmentStatus.Active }
            }
        };
        _contextMock.Setup(c => c.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Enrollments)
            .Returns(new List<Enrollment>().BuildMockDbSet().Object);

        var rows = new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "a@helix.local", null),
            new("Tran Thi B", "b@helix.local", null)
        };

        // Act
        var exception = await Assert.ThrowsAsync<ValidationException>(() => _handler.Handle(
            new BulkImportUsersCommand(Guid.NewGuid(), rows, null, targetClass.Id),
            CancellationToken.None));

        // Assert
        Assert.Contains(exception.Issues, issue => issue.Code == "CLASS_CAPACITY_EXCEEDED");
        _contextMock.Verify(c => c.Users.AddRange(It.IsAny<IEnumerable<User>>()), Times.Never);
        _contextMock.Verify(c => c.Enrollments.AddRange(It.IsAny<IEnumerable<Enrollment>>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenClassEndDateIsInThePast_ThrowsValidationExceptionWithEndedCode()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(UsersWithAdmin().BuildMockDbSet().Object);

        var targetClass = new Class
        {
            Course = ActiveCourse(),
            Id = 22,
            Name = "IELTS K17",
            Capacity = 30,
            Status = ClassStatus.InProgress,
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-1)),
            Enrollments = new List<Enrollment>()
        };
        _contextMock.Setup(c => c.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Enrollments)
            .Returns(new List<Enrollment>().BuildMockDbSet().Object);

        var rows = new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "a@helix.local", null)
        };

        // Act
        var exception = await Assert.ThrowsAsync<ValidationException>(() => _handler.Handle(
            new BulkImportUsersCommand(Guid.NewGuid(), rows, null, targetClass.Id),
            CancellationToken.None));

        // Assert
        Assert.Contains(exception.Issues, issue => issue.Code == "CLASS_ENDED");
        _contextMock.Verify(c => c.Users.AddRange(It.IsAny<IEnumerable<User>>()), Times.Never);
        _contextMock.Verify(c => c.Enrollments.AddRange(It.IsAny<IEnumerable<Enrollment>>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenCapacityIsExactlyFilled_EnrollsAllStudents()
    {
        // Arrange
        var addedUsers = new List<User>();
        var usersDbSet = UsersWithAdmin().BuildMockDbSet();
        usersDbSet.Setup(d => d.AddRange(It.IsAny<IEnumerable<User>>()))
            .Callback<IEnumerable<User>>(items => addedUsers.AddRange(items));
        _contextMock.Setup(c => c.Users).Returns(usersDbSet.Object);

        var targetClass = new Class
        {
            Course = ActiveCourse(),
            Id = 23,
            Name = "IELTS K20",
            Capacity = 3,
            Status = ClassStatus.Upcoming,
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(30)),
            Enrollments = new List<Enrollment>
            {
                new() { StudentId = 1, Status = EnrollmentStatus.Active }
            }
        };
        _contextMock.Setup(c => c.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);

        var addedEnrollments = new List<Enrollment>();
        var enrollmentsDbSet = new List<Enrollment>().BuildMockDbSet();
        enrollmentsDbSet.Setup(d => d.AddRange(It.IsAny<IEnumerable<Enrollment>>()))
            .Callback<IEnumerable<Enrollment>>(items => addedEnrollments.AddRange(items));
        _contextMock.Setup(c => c.Enrollments).Returns(enrollmentsDbSet.Object);

        var nextId = 200L;
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1)
            .Callback(() =>
            {
                foreach (var user in addedUsers.Where(user => user.Id == 0))
                {
                    user.Id = nextId++;
                }
            });

        var rows = new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "a@helix.local", null),
            new("Tran Thi B", "b@helix.local", null)
        };

        // Act
        var result = await _handler.Handle(
            new BulkImportUsersCommand(Guid.NewGuid(), rows, null, targetClass.Id),
            CancellationToken.None);

        // Assert — active(1) + incoming(2) == capacity(3) must be allowed.
        Assert.Equal(2, result.CreatedCount);
        Assert.Equal(3, result.EnrolledCount);
        Assert.Equal(2, addedEnrollments.Count);
        Assert.All(addedEnrollments, enrollment =>
            Assert.Equal(EnrollmentStatus.Active, enrollment.Status));
    }

    [Fact]
    public async Task Handle_WhenClassIsNotOpen_ThrowsConflictExceptionWithNotOpenCode()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(UsersWithAdmin().BuildMockDbSet().Object);

        var targetClass = new Class
        {
            Course = ActiveCourse(),
            Id = 24,
            Name = "IELTS K16",
            Capacity = 30,
            Status = ClassStatus.Completed,
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(30)),
            Enrollments = new List<Enrollment>()
        };
        _contextMock.Setup(c => c.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Enrollments)
            .Returns(new List<Enrollment>().BuildMockDbSet().Object);

        var rows = new List<BulkImportUserRow> { new("Nguyen Van A", "a@helix.local", null) };

        // Act
        var exception = await Assert.ThrowsAsync<ConflictException>(() => _handler.Handle(
            new BulkImportUsersCommand(Guid.NewGuid(), rows, null, targetClass.Id),
            CancellationToken.None));

        // Assert
        Assert.Equal("CLASS_NOT_OPEN", exception.Code);
        _contextMock.Verify(c => c.Users.AddRange(It.IsAny<IEnumerable<User>>()), Times.Never);
        _contextMock.Verify(c => c.Enrollments.AddRange(It.IsAny<IEnumerable<Enrollment>>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenProgramIsDraft_ThrowsConflictWithProgramNotPublishedCode()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(UsersWithAdmin().BuildMockDbSet().Object);

        var targetClass = new Class
        {
            Id = 26,
            Name = "IELTS K19",
            Capacity = 30,
            Status = ClassStatus.Upcoming,
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(30)),
            Course = ActiveCourse(ProgramStatus.Draft, CourseStatus.Active),
            Enrollments = new List<Enrollment>()
        };
        _contextMock.Setup(c => c.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Enrollments)
            .Returns(new List<Enrollment>().BuildMockDbSet().Object);

        var rows = new List<BulkImportUserRow> { new("Nguyen Van A", "a@helix.local", null) };

        // Act
        var exception = await Assert.ThrowsAsync<ConflictException>(() => _handler.Handle(
            new BulkImportUsersCommand(Guid.NewGuid(), rows, null, targetClass.Id),
            CancellationToken.None));

        // Assert
        Assert.Equal("IMPORT_PROGRAM_NOT_PUBLISHED", exception.Code);
        _contextMock.Verify(c => c.Users.AddRange(It.IsAny<IEnumerable<User>>()), Times.Never);
        _contextMock.Verify(c => c.Enrollments.AddRange(It.IsAny<IEnumerable<Enrollment>>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenCourseIsArchived_ThrowsConflictWithCourseArchivedCode()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(UsersWithAdmin().BuildMockDbSet().Object);

        var targetClass = new Class
        {
            Id = 26,
            Name = "IELTS K19",
            Capacity = 30,
            Status = ClassStatus.Upcoming,
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(30)),
            Course = ActiveCourse(ProgramStatus.Active, CourseStatus.Archived),
            Enrollments = new List<Enrollment>()
        };
        _contextMock.Setup(c => c.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Enrollments)
            .Returns(new List<Enrollment>().BuildMockDbSet().Object);

        var rows = new List<BulkImportUserRow> { new("Nguyen Van A", "a@helix.local", null) };

        // Act
        var exception = await Assert.ThrowsAsync<ConflictException>(() => _handler.Handle(
            new BulkImportUsersCommand(Guid.NewGuid(), rows, null, targetClass.Id),
            CancellationToken.None));

        // Assert
        Assert.Equal("IMPORT_COURSE_ARCHIVED", exception.Code);
        _contextMock.Verify(c => c.Users.AddRange(It.IsAny<IEnumerable<User>>()), Times.Never);
        _contextMock.Verify(c => c.Enrollments.AddRange(It.IsAny<IEnumerable<Enrollment>>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenClassDoesNotExist_ThrowsNotFoundExceptionWithNotFoundCode()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(UsersWithAdmin().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Classes)
            .Returns(new List<Class>().BuildMockDbSet().Object);

        var rows = new List<BulkImportUserRow> { new("Nguyen Van A", "a@helix.local", null) };

        // Act
        var exception = await Assert.ThrowsAsync<NotFoundException>(() => _handler.Handle(
            new BulkImportUsersCommand(Guid.NewGuid(), rows, null, 999),
            CancellationToken.None));

        // Assert
        Assert.Equal("CLASS_NOT_FOUND", exception.Code);
        _contextMock.Verify(c => c.Users.AddRange(It.IsAny<IEnumerable<User>>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenClassImportIsReplayed_ReturnsClassContextWithoutDuplicateEnrollments()
    {
        // Arrange
        var addedUsers = new List<User>();
        var usersDbSet = UsersWithAdmin().BuildMockDbSet();
        usersDbSet.Setup(d => d.AddRange(It.IsAny<IEnumerable<User>>()))
            .Callback<IEnumerable<User>>(items => addedUsers.AddRange(items));
        _contextMock.Setup(c => c.Users).Returns(usersDbSet.Object);

        var targetClass = new Class
        {
            Course = ActiveCourse(),
            Id = 25,
            Name = "IELTS K21",
            Capacity = 5,
            Status = ClassStatus.Upcoming,
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(30)),
            Enrollments = new List<Enrollment>
            {
                new() { StudentId = 1, Status = EnrollmentStatus.Active },
                new() { StudentId = 2, Status = EnrollmentStatus.Active }
            }
        };
        _contextMock.Setup(c => c.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);

        var addedEnrollments = new List<Enrollment>();
        var enrollmentsDbSet = new List<Enrollment>().BuildMockDbSet();
        enrollmentsDbSet.Setup(d => d.AddRange(It.IsAny<IEnumerable<Enrollment>>()))
            .Callback<IEnumerable<Enrollment>>(items =>
            {
                addedEnrollments.AddRange(items);
                foreach (var enrollment in items)
                {
                    targetClass.Enrollments.Add(enrollment);
                }
            });
        _contextMock.Setup(c => c.Enrollments).Returns(enrollmentsDbSet.Object);

        var nextId = 300L;
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1)
            .Callback(() =>
            {
                foreach (var user in addedUsers.Where(user => user.Id == 0))
                {
                    user.Id = nextId++;
                }
            });

        var requestId = Guid.NewGuid();
        var rows = new List<BulkImportUserRow> { new("Nguyen Van A", "a@helix.local", null) };

        var first = await _handler.Handle(
            new BulkImportUsersCommand(requestId, rows, "retry-class.xlsx", targetClass.Id),
            CancellationToken.None);

        // Act
        var replay = await _handler.Handle(
            new BulkImportUsersCommand(requestId, rows, "retry-class.xlsx", targetClass.Id),
            CancellationToken.None);

        // Assert
        Assert.Equal(first.CreatedCount, replay.CreatedCount);
        Assert.Equal(targetClass.Id, replay.ClassId);
        Assert.Equal(targetClass.Name, replay.ClassName);
        Assert.Equal(3, replay.EnrolledCount);
        Assert.Equal(targetClass.Capacity, replay.ClassCapacity);
        Assert.Single(replay.CreatedUsers);
        _contextMock.Verify(c => c.Users.AddRange(It.IsAny<IEnumerable<User>>()), Times.Once);
        _contextMock.Verify(c => c.Enrollments.AddRange(It.IsAny<IEnumerable<Enrollment>>()), Times.Once);
        _outboxProcessorMock.Verify(p => p.Trigger(), Times.Exactly(2));
    }

    private static IDateTimeService BuildClock()
    {
        var clockMock = new Mock<IDateTimeService>();
        clockMock.Setup(c => c.UtcNow).Returns(DateTime.UtcNow);
        return clockMock.Object;
    }

    [Fact]
    public void Validate_WhenClientRequestIdIsEmpty_FailsValidation()
    {
        // Arrange
        var validator = new BulkImportUsersCommandValidator();
        var command = new BulkImportUsersCommand(
            Guid.Empty,
            new List<BulkImportUserRow> { new("Nguyen Van A", "a@helix.local", null) });

        // Act
        var result = validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(BulkImportUsersCommand.ClientRequestId));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void Validate_WhenClassIdIsNotPositive_FailsValidation(long classId)
    {
        // Arrange
        var validator = new BulkImportUsersCommandValidator();
        var command = new BulkImportUsersCommand(
            Guid.NewGuid(),
            new List<BulkImportUserRow> { new("Nguyen Van A", "a@helix.local", null) },
            ClassId: classId);

        // Act
        var result = validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(BulkImportUsersCommand.ClassId));
    }
}
