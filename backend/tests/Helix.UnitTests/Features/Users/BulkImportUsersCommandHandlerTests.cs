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

        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(ActorId.ToString());

        // Execute the transaction body inline like the real DbContext does.
        _contextMock.Setup(c => c.ExecuteInTransactionAsync(
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task>, CancellationToken>((operation, token) => operation(token));

        var clockMock = new Mock<IDateTimeService>();
        clockMock.Setup(c => c.UtcNow).Returns(DateTime.UtcNow);

        _handler = new BulkImportUsersCommandHandler(
            _contextMock.Object,
            _currentUserMock.Object,
            _outboxProcessorMock.Object,
            _auditScopeMock.Object,
            _urlMock.Object,
            clockMock.Object,
            Mock.Of<ILogger<BulkImportUsersCommandHandler>>());
    }

    private static List<User> UsersWithAdmin() => new()
    {
        new() { Id = ActorId, Email = "admin@helix.local", Role = UserRole.Admin, Status = UserStatus.Active }
    };

    [Fact]
    public async Task Handle_WithValidRows_CreatesUsersInPendingStatusAndQueuesOutboxJobs()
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
        _contextMock.Verify(c => c.Users.AddRange(It.Is<IEnumerable<User>>(u => u.Count() == 2)), Times.Once);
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
    public async Task Handle_WithFileName_EnrichesAuditScopeWithFileNameAndAccountsCount()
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
            Mock.Of<ILogger<BulkImportUsersCommandHandler>>());

        _contextMock.Setup(c => c.Users).Returns(UsersWithAdmin().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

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
        Assert.Equal("students_k18.xlsx", auditLog.EntityId);
        Assert.NotNull(auditLog.Details);
        Assert.Contains("Accounts: 2 student accounts added", auditLog.Details);
        Assert.Contains("File: students_k18.xlsx", auditLog.Details);
        Assert.Contains("Status: Pending", auditLog.Details);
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
}
