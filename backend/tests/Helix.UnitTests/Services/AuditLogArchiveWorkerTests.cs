using System.Security.Cryptography;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using Npgsql;

namespace Helix.UnitTests.Services;

public class AuditLogArchiveWorkerTests
{
    private static readonly DateTime Now = new(2027, 1, 5, 0, 0, 0, DateTimeKind.Utc);
    private const string Period = "2026-09";
    private const string Key = "uploads/audit-archives/2026/helix-audit-2026-09.zip";

    private sealed class Fixture
    {
        public List<AuditLog> Logs { get; } = [];
        public List<AuditLogArchive> Archives { get; } = [];
        public Mock<IApplicationDbContext> Db { get; } = MockDbSetFactory.CreateContext();
        public Mock<IFileStorageService> Storage { get; } = new();
        public byte[]? Uploaded;
        public byte[]? DownloadOverride;
        public bool DownloadMissing;
        public Action? OnDownload;
        public int SaveCalls;
        public Action<int>? SaveHook;
        public bool PurgeThrowsOnFirstCall;
        public List<int> PurgeResults { get; } = [];
        public int PurgeCalls;
        public long? PurgeLastId;
        public R2Options R2 { get; } = new();
        public AuditLogArchiveWorker Worker { get; }
        public WorkerHeartbeat Heartbeat { get; }

        public Fixture(DateTime? now = null, int rowsInSeptember = 3)
        {
            for (var i = 1; i <= rowsInSeptember; i++)
                Logs.Add(new AuditLog { Id = i, Action = "User.Created", CreatedAt = new DateTimeOffset(2026, 9, 10, 1, 0, i, TimeSpan.Zero) });

            Db.SetupGet(d => d.AuditLogs).Returns(() => MockDbSetFactory.Create(Logs).Object);
            Db.SetupGet(d => d.AuditLogArchives).Returns(() => MockDbSetFactory.Create(Archives).Object);
            Db.SetupGet(d => d.Users).Returns(MockDbSetFactory.Create(new List<User>()).Object);
            Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).Returns(() => { SaveCalls++; SaveHook?.Invoke(SaveCalls); return Task.FromResult(1); });
            Db.Setup(d => d.PurgeArchivedAuditLogsAsync(It.IsAny<DateTimeOffset>(), It.IsAny<DateTimeOffset>(),
                    It.IsAny<long>(), 1000, It.IsAny<CancellationToken>()))
                .Returns((DateTimeOffset _, DateTimeOffset _, long last, int _, CancellationToken _) =>
                {
                    PurgeLastId = last;
                    if (PurgeThrowsOnFirstCall && PurgeCalls == 0)
                    {
                        PurgeCalls++;
                        PurgeThrowsOnFirstCall = false;
                        throw new InvalidOperationException("db down");
                    }
                    var result = PurgeCalls < PurgeResults.Count ? PurgeResults[PurgeCalls] : 0;
                    PurgeCalls++;
                    return Task.FromResult(result);
                });

            Storage.Setup(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(),
                    It.IsAny<string>(), It.IsAny<CancellationToken>()))
                .Returns(async (Stream s, string _, string _, string key, CancellationToken _) =>
                {
                    using var copy = new MemoryStream();
                    await s.CopyToAsync(copy);
                    Uploaded = copy.ToArray();
                    return key;
                });
            Storage.Setup(s => s.DownloadFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()))
                .Returns(() =>
                {
                    OnDownload?.Invoke();
                    return Task.FromResult<Stream?>(DownloadMissing
                        ? null
                        : new MemoryStream(DownloadOverride ?? Uploaded ?? []));
                });

            var clock = new Mock<IDateTimeService>();
            clock.SetupGet(c => c.UtcNow).Returns(now ?? Now);
            var services = new ServiceCollection();
            services.AddSingleton(Db.Object);
            services.AddSingleton(Storage.Object);
            services.AddSingleton(clock.Object);
            var scopes = services.BuildServiceProvider().GetRequiredService<IServiceScopeFactory>();
            Heartbeat = new WorkerHeartbeat(new ServiceCollection().BuildServiceProvider(), clock.Object);
            Worker = new AuditLogArchiveWorker(scopes, Options.Create(new AuditArchiveOptions()),
                Options.Create(R2), NullLogger<AuditLogArchiveWorker>.Instance, Heartbeat, TimeSpan.Zero);
        }

        public AuditLogArchive Manifest(AuditLogArchiveStatus status) => new()
        {
            Period = Period,
            PeriodStart = new DateTimeOffset(2026, 8, 31, 17, 0, 0, TimeSpan.Zero),
            PeriodEnd = new DateTimeOffset(2026, 9, 30, 17, 0, 0, TimeSpan.Zero),
            StorageKey = Key,
            Status = status,
            UpdatedAt = new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero),
        };
    }

    [Fact]
    public async Task RunOnce_EligibleMonth_UploadsVerifiesDeletesAndCompletes()
    {
        var f = new Fixture();
        f.PurgeResults.AddRange([1000, 1000, 5]);

        var completed = await f.Worker.RunOnceAsync(CancellationToken.None);

        Assert.Equal(1, completed);
        f.Storage.Verify(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), "helix-audit-2026-09.zip",
            "application/zip", Key, It.IsAny<CancellationToken>()), Times.Once);
        Assert.Equal(3, f.PurgeCalls);
        Assert.Equal(3, f.PurgeLastId);
        var manifest = Assert.Single(f.Archives);
        Assert.Equal(AuditLogArchiveStatus.Completed, manifest.Status);
        Assert.Equal(3, manifest.RowCount);
        Assert.Equal(Convert.ToHexString(SHA256.HashData(f.Uploaded!)).ToLowerInvariant(), manifest.Sha256!.ToLowerInvariant());
        Assert.Equal(f.Uploaded!.Length, manifest.ByteSize);
        Assert.Null(manifest.FailureCode);
        Assert.NotNull(manifest.CompletedAt);
        var audit = Assert.Single(f.Logs, l => l.Action == "Audit.Archived");
        Assert.Null(audit.ActorUserId);
        Assert.Equal("AuditArchive", audit.EntityType);
        Assert.Equal(Period, audit.EntityId);
        Assert.StartsWith("Rows=3; Bytes=", audit.Details);
        Assert.Contains("; Sha256=", audit.Details);
    }

    [Fact]
    public async Task RunOnce_UploadThrows_NothingDeletedAttemptsIncremented()
    {
        var f = new Fixture();
        f.Storage.Setup(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<string>(), It.IsAny<CancellationToken>())).ThrowsAsync(new IOException("r2 down"));

        var completed = await f.Worker.RunOnceAsync(CancellationToken.None);

        Assert.Equal(0, completed);
        var manifest = Assert.Single(f.Archives);
        Assert.Equal(AuditLogArchiveStatus.Exporting, manifest.Status);
        Assert.Equal("UploadFailed", manifest.FailureCode);
        Assert.Equal(1, manifest.Attempts);
        Assert.Equal(0, f.PurgeCalls);
    }

    [Fact]
    public async Task RunOnce_DownloadReturnsNull_VerifyFailedNothingDeleted()
    {
        var f = new Fixture { DownloadMissing = true };

        await f.Worker.RunOnceAsync(CancellationToken.None);

        var manifest = Assert.Single(f.Archives);
        Assert.Equal(AuditLogArchiveStatus.Exporting, manifest.Status);
        Assert.Equal("VerifyFailed", manifest.FailureCode);
        Assert.Equal(1, manifest.Attempts);
        Assert.Equal(0, f.PurgeCalls);
    }

    [Fact]
    public async Task RunOnce_DownloadedHashDiffers_VerifyFailedNothingDeleted()
    {
        var f = new Fixture { DownloadOverride = [1, 2, 3] };

        await f.Worker.RunOnceAsync(CancellationToken.None);

        var manifest = Assert.Single(f.Archives);
        Assert.Equal("VerifyFailed", manifest.FailureCode);
        Assert.Equal(AuditLogArchiveStatus.Exporting, manifest.Status);
        Assert.Equal(0, f.PurgeCalls);
    }

    [Fact]
    public async Task RunOnce_RowCountChangedBeforeDelete_FailedRowCountMismatch()
    {
        var f = new Fixture();
        f.OnDownload = () => f.Logs.RemoveAt(0);

        await f.Worker.RunOnceAsync(CancellationToken.None);

        var manifest = Assert.Single(f.Archives);
        Assert.Equal(AuditLogArchiveStatus.Failed, manifest.Status);
        Assert.Equal("RowCountMismatch", manifest.FailureCode);
        Assert.Equal(0, f.PurgeCalls);
    }

    [Fact]
    public async Task RunOnce_ZipLargerThanR2Limit_FailedTooLargeNoUpload()
    {
        var f = new Fixture();
        f.R2.MaxFileSizeBytes = 1;

        await f.Worker.RunOnceAsync(CancellationToken.None);

        var manifest = Assert.Single(f.Archives);
        Assert.Equal(AuditLogArchiveStatus.Failed, manifest.Status);
        Assert.Equal("TooLarge", manifest.FailureCode);
        f.Storage.Verify(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        Assert.Equal(0, f.PurgeCalls);
    }

    [Fact]
    public async Task RunOnce_ExistingExportingRow_ReusesRowAndKey()
    {
        var f = new Fixture();
        f.Archives.Add(f.Manifest(AuditLogArchiveStatus.Exporting));
        f.Archives[0].Attempts = 1;
        f.Archives[0].FailureCode = "UploadFailed";

        var completed = await f.Worker.RunOnceAsync(CancellationToken.None);

        Assert.Equal(1, completed);
        var manifest = Assert.Single(f.Archives);
        Assert.Equal(AuditLogArchiveStatus.Completed, manifest.Status);
        Assert.Null(manifest.FailureCode);
        f.Storage.Verify(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(),
            Key, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task RunOnce_ExistingDeletingRow_FinishesDeleteAndCompletes()
    {
        var f = new Fixture();
        var existing = f.Manifest(AuditLogArchiveStatus.Deleting);
        existing.RowCount = 3;
        existing.LastAuditLogId = 3;
        existing.ByteSize = 100;
        existing.Sha256 = new string('a', 64);
        f.Archives.Add(existing);
        f.PurgeResults.Add(2);

        var completed = await f.Worker.RunOnceAsync(CancellationToken.None);

        Assert.Equal(1, completed);
        Assert.Equal(AuditLogArchiveStatus.Completed, existing.Status);
        Assert.Equal(1, f.PurgeCalls);
        Assert.Equal(3, f.PurgeLastId);
        f.Storage.Verify(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        Assert.Single(f.Logs, l => l.Action == "Audit.Archived");
    }

    [Fact]
    public async Task RunOnce_CompletedMonthAndEmptyMonth_Skipped()
    {
        var f = new Fixture(rowsInSeptember: 0);
        f.Logs.Add(new AuditLog { Id = 50, Action = "User.Created", CreatedAt = new DateTimeOffset(2026, 8, 10, 1, 0, 0, TimeSpan.Zero) });
        f.Archives.Add(new AuditLogArchive
        {
            Period = "2026-08",
            PeriodStart = new DateTimeOffset(2026, 7, 31, 17, 0, 0, TimeSpan.Zero),
            PeriodEnd = new DateTimeOffset(2026, 8, 31, 17, 0, 0, TimeSpan.Zero),
            StorageKey = "uploads/audit-archives/2026/helix-audit-2026-08.zip",
            Status = AuditLogArchiveStatus.Completed,
        });

        var completed = await f.Worker.RunOnceAsync(CancellationToken.None);

        Assert.Equal(0, completed);
        Assert.Single(f.Archives);
        f.Storage.Verify(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        Assert.Equal(0, f.PurgeCalls);
    }

    [Fact]
    public async Task RunOnce_MonthNotYetEligible_DoesNothing()
    {
        var f = new Fixture(now: new DateTime(2026, 12, 29, 16, 59, 0, DateTimeKind.Utc));

        var completed = await f.Worker.RunOnceAsync(CancellationToken.None);

        Assert.Equal(0, completed);
        Assert.Empty(f.Archives);
        f.Storage.Verify(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        Assert.Equal(0, f.PurgeCalls);
    }

    [Fact]
    public async Task RunOnce_PurgeThrows_DatabaseErrorStatusStaysDeleting()
    {
        var f = new Fixture { PurgeThrowsOnFirstCall = true };

        var first = await f.Worker.RunOnceAsync(CancellationToken.None);

        Assert.Equal(0, first);
        var manifest = Assert.Single(f.Archives);
        Assert.Equal(AuditLogArchiveStatus.Deleting, manifest.Status);
        Assert.Equal("DatabaseError", manifest.FailureCode);
        Assert.Equal(1, manifest.Attempts);
        Assert.DoesNotContain(f.Logs, l => l.Action == "Audit.Archived");

        var second = await f.Worker.RunOnceAsync(CancellationToken.None);

        Assert.Equal(1, second);
        Assert.Equal(AuditLogArchiveStatus.Completed, manifest.Status);
        Assert.Single(f.Logs, l => l.Action == "Audit.Archived");
    }

    [Fact]
    public async Task RunOnce_DeletingRowWithoutLastId_RefusesToDelete()
    {
        var f = new Fixture();
        var existing = f.Manifest(AuditLogArchiveStatus.Deleting);
        existing.LastAuditLogId = null;
        f.Archives.Add(existing);

        var completed = await f.Worker.RunOnceAsync(CancellationToken.None);

        Assert.Equal(0, completed);
        Assert.Equal(0, f.PurgeCalls);
        Assert.Equal(AuditLogArchiveStatus.Failed, existing.Status);
        Assert.Equal("RowCountMismatch", existing.FailureCode);
    }

    [Fact]
    public async Task RunOnce_FirstMonthFails_LaterMonthUntouched()
    {
        var f = new Fixture();
        f.Logs.Add(new AuditLog { Id = 50, Action = "User.Created", CreatedAt = new DateTimeOffset(2026, 8, 10, 1, 0, 0, TimeSpan.Zero) });
        f.Storage.Setup(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<string>(), It.IsAny<CancellationToken>())).ThrowsAsync(new IOException("r2 down"));

        var completed = await f.Worker.RunOnceAsync(CancellationToken.None);

        Assert.Equal(0, completed);
        var manifest = Assert.Single(f.Archives);
        Assert.Equal("2026-08", manifest.Period);
        Assert.DoesNotContain(f.Archives, a => a.Period == Period);
        f.Storage.Verify(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
        Assert.Equal(0, f.PurgeCalls);
    }

    [Fact]
    public async Task RunOnce_ExistingFailedMonth_HeartbeatReportsFailure()
    {
        var f = new Fixture();
        var failedMonth = f.Manifest(AuditLogArchiveStatus.Failed);
        failedMonth.Period = "2026-08";
        failedMonth.PeriodStart = new DateTimeOffset(2026, 7, 31, 17, 0, 0, TimeSpan.Zero);
        failedMonth.PeriodEnd = new DateTimeOffset(2026, 8, 31, 17, 0, 0, TimeSpan.Zero);
        failedMonth.FailureCode = "TooLarge";
        f.Archives.Add(failedMonth);

        var completed = await f.Worker.RunOnceAsync(CancellationToken.None);

        Assert.Equal(1, completed);
        var state = Assert.Single(f.Heartbeat.Read(), s => s.Key == WorkerHeartbeat.AuditArchive);
        Assert.Equal(1, state.ConsecutiveFailures);
        Assert.Equal(nameof(AuditArchiveFailureException), state.LastFailureType);
    }

    [Fact]
    public async Task RunOnce_Completion_SavesStatusAndAuditRowTogether()
    {
        var f = new Fixture();
        var saves = new List<(AuditLogArchiveStatus Status, bool HasAuditRow)>();
        f.SaveHook = _ => saves.Add((f.Archives[0].Status, f.Logs.Any(l => l.Action == "Audit.Archived")));

        await f.Worker.RunOnceAsync(CancellationToken.None);

        var completedSaves = saves.Where(s => s.Status == AuditLogArchiveStatus.Completed).ToList();
        var only = Assert.Single(completedSaves);
        Assert.True(only.HasAuditRow);
        Assert.DoesNotContain(saves, s => s.Status != AuditLogArchiveStatus.Completed && s.HasAuditRow);
    }

    [Fact]
    public async Task RunOnce_UniqueViolationOnClaim_SkipsMonthWithoutFailure()
    {
        var f = new Fixture();
        f.SaveHook = _ => throw new DbUpdateException("duplicate",
            new PostgresException("duplicate key", "ERROR", "ERROR", PostgresErrorCodes.UniqueViolation));

        var completed = await f.Worker.RunOnceAsync(CancellationToken.None);

        Assert.Equal(0, completed);
        f.Storage.Verify(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        Assert.Equal(0, f.PurgeCalls);
        Assert.All(f.Archives, a => { Assert.Null(a.FailureCode); Assert.Equal(0, a.Attempts); });
        Assert.Equal(1, f.SaveCalls);
    }
}
