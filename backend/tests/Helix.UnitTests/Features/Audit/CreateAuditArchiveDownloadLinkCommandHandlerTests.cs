using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Audit.Commands.CreateAuditArchiveDownloadLink;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Audit;

public class CreateAuditArchiveDownloadLinkCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<IFileStorageService> _storage = new();
    private readonly AuditScope _scope = new() { Current = new AuditLog { Action = "Audit.ArchiveDownloaded" } };

    private CreateAuditArchiveDownloadLinkCommandHandler Arrange(AuditLogArchiveStatus status)
    {
        _context.Setup(c => c.AuditLogArchives).Returns(new List<AuditLogArchive>
        {
            new()
            {
                Id = 5, Period = "2026-09", StorageKey = "uploads/audit-archives/2026/helix-audit-2026-09.zip",
                PeriodStart = new(2026, 8, 31, 17, 0, 0, TimeSpan.Zero),
                PeriodEnd = new(2026, 9, 30, 17, 0, 0, TimeSpan.Zero),
                Status = status,
            },
        }.BuildMockDbSet().Object);
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _storage.Setup(s => s.GetPresignedDownloadUrlAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("https://r2.example/signed");
        return new CreateAuditArchiveDownloadLinkCommandHandler(_context.Object, _storage.Object, _scope);
    }

    [Fact]
    public async Task Handle_CompletedArchive_ReturnsPresignedUrlAndSaves()
    {
        var handler = Arrange(AuditLogArchiveStatus.Completed);

        var url = await handler.Handle(new CreateAuditArchiveDownloadLinkCommand(5), CancellationToken.None);

        Assert.Equal("https://r2.example/signed", url);
        _storage.Verify(s => s.GetPresignedDownloadUrlAsync(
            "uploads/audit-archives/2026/helix-audit-2026-09.zip", "helix-audit-2026-09.zip", null, It.IsAny<CancellationToken>()), Times.Once);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        Assert.Equal("2026-09", _scope.Current!.EntityId);
        Assert.Equal("Period=2026-09", _scope.Current.Details);
    }

    [Theory]
    [InlineData(AuditLogArchiveStatus.Exporting)]
    [InlineData(AuditLogArchiveStatus.Deleting)]
    [InlineData(AuditLogArchiveStatus.Failed)]
    public async Task Handle_ArchiveNotCompleted_ThrowsNotFound(AuditLogArchiveStatus status)
    {
        var handler = Arrange(status);

        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(new CreateAuditArchiveDownloadLinkCommand(5), CancellationToken.None));
        _storage.Verify(s => s.GetPresignedDownloadUrlAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()), Times.Never);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_UnknownArchive_ThrowsNotFound()
    {
        var handler = Arrange(AuditLogArchiveStatus.Completed);

        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(new CreateAuditArchiveDownloadLinkCommand(99), CancellationToken.None));
    }

    [Fact]
    public void Command_ImplementsAuditable_WithArchiveDownloadedAction()
    {
        IAuditableCommand command = new CreateAuditArchiveDownloadLinkCommand(7);

        Assert.Equal("Audit.ArchiveDownloaded", command.AuditAction);
        Assert.Equal("AuditArchive", command.AuditEntityType);
        Assert.Equal("7", command.AuditEntityId);
    }
}
