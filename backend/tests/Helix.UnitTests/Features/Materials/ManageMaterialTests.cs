using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.Commands.ManageMaterial;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;
using Microsoft.EntityFrameworkCore;

namespace Helix.UnitTests.Features.Materials;

public class ManageMaterialTests
{
    [Fact]
    public async Task ArchiveAndRestore_KeepFilesAndHistoricalAssociations()
    {
        var f = new Fixture();
        f.Material.SessionMaterials.Add(new() { SessionId = 20, MaterialId = 10 });
        await f.Archive().Handle(new(10, true, f.Version), default);
        Assert.NotNull(f.Material.ArchivedAt);
        Assert.Equal(7, f.Material.ArchivedBy);
        Assert.Single(f.Material.SessionMaterials);
        Assert.Equal("uploads/original.pdf", f.Material.FileUrl);
        Assert.Empty(f.Deletions);
        await f.Archive().Handle(new(10, false, f.Version), default);
        Assert.Null(f.Material.ArchivedAt);
        Assert.Single(f.Material.SessionMaterials);
    }

    [Fact]
    public async Task UpdateMetadata_ChangesClassificationWithoutReplacingFile()
    {
        var f = new Fixture();
        await f.Update().Handle(new(10, " Updated title ", " Notes ", 1, MaterialLevel.Intermediate, f.Version), default);
        Assert.Equal("Updated title", f.Material.Title);
        Assert.Equal("Notes", f.Material.Description);
        Assert.Equal(MaterialLevel.Intermediate, f.Material.Level);
        Assert.Equal("uploads/original.pdf", f.Material.FileUrl);
        f.Storage.Verify(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Archive_StaleVersion_DoesNotChangeState()
    {
        var f = new Fixture();
        await Assert.ThrowsAsync<ConflictException>(() => f.Archive().Handle(new(10, true, f.Version.AddMinutes(-1)), default));
        Assert.Null(f.Material.ArchivedAt);
        f.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Manage_AnotherMentorsMaterial_RejectsWithoutSaving()
    {
        var f = new Fixture();
        f.Material.LibraryOwnerId = 99;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Archive().Handle(new(10, true, f.Version), default));
        f.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Replace_DatabaseFailure_DetachesPendingWritesBeforeJournalCleanup()
    {
        var f = new Fixture();
        using var source = new MemoryStream("%PDF-1.7"u8.ToArray());
        f.Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateException());
        var sequence = new MockSequence();
        f.Db.InSequence(sequence).Setup(c => c.DiscardTrackedChanges());
        f.Journal.InSequence(sequence).Setup(j => j.MarkFailedAndCleanupAsync(1, It.IsAny<string>(), CancellationToken.None)).Returns(Task.CompletedTask);
        await Assert.ThrowsAsync<DbUpdateException>(() => f.Update().Handle(new(10, "Lesson", null, 1, MaterialLevel.All, f.Version,
            true, FileType.Pdf, source, "new.pdf", "application/pdf", source.Length), default));
        f.Db.Verify(c => c.DiscardTrackedChanges(), Times.Once);
        f.Journal.Verify(j => j.MarkFailedAndCleanupAsync(1, It.IsAny<string>(), CancellationToken.None), Times.Once);
        f.Storage.Verify(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Replace_Success_QueuesOldFileCleanupAndKeepsSessionReference()
    {
        var f = new Fixture();
        f.Material.SessionMaterials.Add(new() { SessionId = 20, MaterialId = 10 });
        using var source = new MemoryStream("%PDF-1.7"u8.ToArray());
        await f.Update().Handle(new(10, "Lesson", null, 1, MaterialLevel.All, f.Version, true, FileType.Pdf,
            source, "new.pdf", "application/pdf", source.Length), default);
        Assert.Equal("uploads/new.pdf", f.Material.FileUrl);
        Assert.Equal("uploads/original.pdf", Assert.Single(f.Deletions).StorageKey);
        Assert.Single(f.Material.SessionMaterials);
        f.Journal.Verify(j => j.MarkCompletedAsync(1, CancellationToken.None), Times.Once);
    }

    [Fact]
    public async Task LegacyClassMaterial_AssignedMentor_CanArchiveAndRestore()
    {
        var f = new Fixture();
        f.Material.LibraryOwnerId = null;
        f.Material.ClassId = 3;
        f.Material.Class = new Class { Id = 3, MentorId = 7 };
        f.Material.UploadedBy = 99;
        await f.Archive().Handle(new(10, true, f.Version), default);
        Assert.Equal(7, f.Material.ArchivedBy);
        await f.Archive().Handle(new(10, false, f.Version), default);
        Assert.Null(f.Material.ArchivedAt);
    }

    [Fact]
    public async Task LegacyClassMaterial_UnassignedMentor_CannotManage()
    {
        var f = new Fixture();
        f.Material.LibraryOwnerId = null;
        f.Material.UploadedBy = 99;
        f.Material.Class = new Class { Id = 3, MentorId = 99 };
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Archive().Handle(new(10, true, f.Version), default));
        f.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task ReplacementCleanupFailure_PreservesOriginalDatabaseFailure()
    {
        var f = new Fixture();
        var failure = new DbUpdateException("Synthetic save failure");
        f.Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(failure);
        f.Journal.Setup(j => j.MarkFailedAndCleanupAsync(1, It.IsAny<string>(), CancellationToken.None))
            .ThrowsAsync(new IOException("Synthetic cleanup outage"));
        using var source = new MemoryStream("%PDF-1.7"u8.ToArray());
        var actual = await Assert.ThrowsAsync<DbUpdateException>(() => f.Update().Handle(new(10, "Lesson", null, 1, MaterialLevel.All,
            f.Version, true, FileType.Pdf, source, "new.pdf", "application/pdf", source.Length), default));
        Assert.Same(failure, actual);
    }

    [Fact]
    public async Task ReplacementJournalCompletionFailure_DoesNotReportCommittedSaveAsFailed()
    {
        var f = new Fixture();
        f.Journal.Setup(j => j.MarkCompletedAsync(1, CancellationToken.None)).ThrowsAsync(new IOException("Synthetic journal outage"));
        using var source = new MemoryStream("%PDF-1.7"u8.ToArray());
        await f.Update().Handle(new(10, "Lesson", null, 1, MaterialLevel.All, f.Version, true, FileType.Pdf,
            source, "new.pdf", "application/pdf", source.Length), default);
        Assert.Equal("uploads/new.pdf", f.Material.FileUrl);
        f.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    private sealed class Fixture
    {
        public DateTimeOffset Version { get; } = new(2026, 11, 2, 0, 0, 0, TimeSpan.Zero);
        public Mock<IApplicationDbContext> Db { get; } = new();
        public Mock<IFileStorageService> Storage { get; } = new();
        public Mock<IAssetReconciliationService> Journal { get; } = new();
        public List<AssignmentFileDeletion> Deletions { get; } = [];
        public Material Material { get; }
        private ICurrentUserService User { get; } = Mock.Of<ICurrentUserService>(u => u.IsAuthenticated == true && u.UserId == "7");
        private IDateTimeService Clock { get; } = Mock.Of<IDateTimeService>(c => c.UtcNow == new DateTime(2026, 11, 2, 1, 0, 0, DateTimeKind.Utc));
        public Fixture()
        {
            Material = new() { Id = 10, LibraryOwnerId = 7, UploadedBy = 7, Title = "Lesson", FileType = FileType.Pdf, FileUrl = "uploads/original.pdf", UpdatedAt = Version };
            Db.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { new() { Id = 7, Role = UserRole.Mentor, Status = UserStatus.Active } }).Object);
            Db.SetupGet(c => c.Materials).Returns(MockDbSetFactory.Create(new List<Material> { Material }).Object);
            Db.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea> { new() { Id = 1 } }).Object);
            Db.SetupGet(c => c.AssignmentFileDeletions).Returns(MockDbSetFactory.Create(Deletions).Object);
            Db.Setup(c => c.ExecuteMaterialLibraryAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> work, CancellationToken token) => work(token));
            Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            Storage.Setup(s => s.GenerateStorageKey(It.IsAny<string>())).Returns("uploads/new.pdf");
            Storage.Setup(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync("uploads/new.pdf");
            Journal.Setup(j => j.RecordOperationAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<long?>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }
        public UpdateMaterialCommandHandler Update() => new(Db.Object, User, Storage.Object, Journal.Object,
            Microsoft.Extensions.Logging.Abstractions.NullLogger<UpdateMaterialCommandHandler>.Instance);
        public ArchiveMaterialCommandHandler Archive() => new(Db.Object, User, Clock);
    }
}
