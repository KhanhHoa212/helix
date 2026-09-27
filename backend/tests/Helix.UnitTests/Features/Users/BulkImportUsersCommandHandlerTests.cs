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
    private readonly Mock<IEmailService> _emailMock = new();
    private readonly Mock<IAppUrlService> _urlMock = new();
    private readonly Mock<IAuditScope> _auditScopeMock = new();
    private readonly BulkImportUsersCommandHandler _handler;

    public BulkImportUsersCommandHandlerTests()
    {
        _urlMock
            .Setup(u => u.GetActivationUrl(It.IsAny<string>()))
            .Returns<string>(token => $"http://localhost:5173/auth/setup-password?token={token}");

        _handler = new BulkImportUsersCommandHandler(
            _contextMock.Object,
            _emailMock.Object,
            _auditScopeMock.Object,
            _urlMock.Object,
            Mock.Of<ILogger<BulkImportUsersCommandHandler>>());
    }

    [Fact]
    public async Task Handle_WithValidRows_CreatesUsersInPendingStatus()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var rows = new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "a@helix.local", "0901234567"),
            new("Tran Thi B", "b@helix.local", null)
        };
        var command = new BulkImportUsersCommand(rows);

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(2, result.CreatedCount);
        Assert.Equal(0, result.SkippedCount);
        Assert.Equal(2, result.CreatedUsers.Count);
        _contextMock.Verify(c => c.Users.AddRange(It.Is<IEnumerable<User>>(u => u.Count() == 2)), Times.Once);
    }

    [Fact]
    public async Task SendActivationEmailsAsync_DispatchesEmailsInParallel()
    {
        // Arrange
        var jobs = new List<(long Id, string FullName, string Email, string ActivationUrl)>
        {
            (1, "Nguyen Van A", "a@helix.local", "http://test/activate?token=1"),
            (2, "Tran Thi B", "b@helix.local", "http://test/activate?token=2")
        };

        // Act
        await _handler.SendActivationEmailsAsync(jobs);

        // Assert
        _emailMock.Verify(e => e.SendEmailAsync("a@helix.local", It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
        _emailMock.Verify(e => e.SendEmailAsync("b@helix.local", It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenEmailAlreadyInDatabase_ThrowsConflictException()
    {
        // Arrange
        var existingUsers = new List<User>
        {
            new() { Id = 1, Email = "a@helix.local", Role = UserRole.Student, Status = UserStatus.Active }
        };
        _contextMock.Setup(c => c.Users).Returns(existingUsers.BuildMockDbSet().Object);

        var rows = new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "a@helix.local", "0901234567")
        };
        var command = new BulkImportUsersCommand(rows);

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() => _handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenEmailFailsToSend_DoesNotFailImport()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _emailMock
            .Setup(e => e.SendEmailAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new Exception("SMTP down"));

        var rows = new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "a@helix.local", null)
        };
        var command = new BulkImportUsersCommand(rows);

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(1, result.CreatedCount);
    }

    [Fact]
    public async Task Handle_WithFileName_EnrichesAuditScopeWithFileNameAndAccountsCount()
    {
        // Arrange
        var auditLog = new AuditLog();
        var auditScope = new AuditScope { Current = auditLog };
        var handler = new BulkImportUsersCommandHandler(
            _contextMock.Object,
            _emailMock.Object,
            auditScope,
            _urlMock.Object,
            Mock.Of<ILogger<BulkImportUsersCommandHandler>>());

        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var rows = new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "a@helix.local", "0901234567"),
            new("Tran Thi B", "b@helix.local", null)
        };
        var command = new BulkImportUsersCommand(rows, "students_k18.xlsx");

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(2, result.CreatedCount);
        Assert.Equal("students_k18.xlsx", auditLog.EntityId);
        Assert.NotNull(auditLog.Details);
        Assert.Contains("Accounts: 2 student accounts added", auditLog.Details);
        Assert.Contains("File: students_k18.xlsx", auditLog.Details);
        Assert.Contains("Status: Pending", auditLog.Details);
    }
}
