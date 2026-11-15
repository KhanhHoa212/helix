using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.Exports;
using Helix.Application.Features.Attendance.Queries.GetAttendanceHistory;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Attendance;

public class AttendanceHistoryExportTests
{
    [Fact]
    public async Task History_FiltersDatesAndStudent_AndExcludesCancelledSessions()
    {
        var f = new Fixture();
        var result = await new GetAttendanceHistoryQueryHandler(f.Db.Object, f.User).Handle(new(5,
            new(2026, 10, 23), new(2026, 11, 2), StudentId: 2, Search: "ALICE", PageSize: 1), default);
        Assert.Equal(2, result.TotalCount);
        Assert.Equal(2, Assert.Single(result.Items).Id);
    }

    [Fact]
    public async Task ForeignClass_HistoryAndExportAreForbidden()
    {
        var f = new Fixture();
        f.Class.MentorId = 99;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => new GetAttendanceHistoryQueryHandler(f.Db.Object, f.User).Handle(new(5), default));
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Request().Handle(f.RequestData(), default));
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task RequestRetry_IsIdempotent_ButDifferentFiltersCannotReuseKey()
    {
        var f = new Fixture();
        var first = await f.Request().Handle(f.RequestData(), default);
        var second = await f.Request().Handle(f.RequestData(), default);
        Assert.Equal(first.Id, second.Id);
        Assert.Single(f.Jobs);
        Assert.Equal("Queued", f.Jobs[0].Status);
        await Assert.ThrowsAsync<ConflictException>(() => f.Request().Handle(f.RequestData() with { ToDate = new(2026, 11, 1) }, default));
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Process_WritesCsvAndNotification_ThenQueuesExpiryCleanup()
    {
        var f = new Fixture();
        var job = f.Claim();
        string? csv = null;
        f.Storage.Setup(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .Returns(async (Stream source, string _, string _, string key, CancellationToken token) =>
            { using var reader = new StreamReader(source, leaveOpen: true); csv = await reader.ReadToEndAsync(token); return key; });
        await f.Process().Handle(new(job.Id, job.UpdatedAt), default);
        Assert.Equal("Ready", job.Status);
        Assert.Equal(3, job.RowCount);
        Assert.NotNull(csv);
        Assert.DoesNotContain("Cancelled", csv);
        Assert.Contains("' =1+1", csv);
        Assert.Equal(f.Now.AddDays(1), job.ExpiresAt);
        Assert.Equal(job.StorageKey, Assert.Single(f.Deletions).StorageKey);
        Assert.Equal(job.ExpiresAt, f.Deletions[0].RetryAt);
        f.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task StaleClaim_DoesNotUpload_AndRequesterRoleIsRechecked()
    {
        var f = new Fixture();
        var job = f.Claim();
        await f.Process().Handle(new(job.Id, job.UpdatedAt.AddSeconds(-1)), default);
        f.Users[0].Role = UserRole.Student;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Process().Handle(new(job.Id, job.UpdatedAt), default));
        f.Storage.Verify(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Download_EnforcesOwnershipCurrentClassScopeAndExpiry()
    {
        var f = new Fixture();
        var job = f.Claim();
        job.Status = "Ready";
        job.ExpiresAt = f.Now.AddMinutes(1);
        var handler = new DownloadAttendanceExportQueryHandler(f.Db.Object, f.User, f.Clock.Object, f.Storage.Object);
        await handler.Handle(new(job.Id), default);
        f.Storage.Verify(s => s.GetPresignedDownloadUrlAsync(job.StorageKey!, It.IsAny<string>(), TimeSpan.FromMinutes(1), It.IsAny<CancellationToken>()), Times.Once);
        job.ExpiresAt = f.Now;
        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(new(job.Id), default));
        job.RequestedBy = 99;
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(new(job.Id), default));
        job.RequestedBy = 1;
        f.Class.MentorId = 99;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => handler.Handle(new(job.Id), default));
    }

    [Fact]
    public async Task FailedSave_DoesNotDispatchSuccessNotification()
    {
        var f = new Fixture();
        var job = f.Claim();
        f.Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateException());
        await Assert.ThrowsAsync<DbUpdateException>(() => f.Process().Handle(new(job.Id, job.UpdatedAt), default));
        f.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData("=1+1")]
    [InlineData("  @SUM(A1)")]
    [InlineData("\tFormula")]
    [InlineData("-2+3")]
    public void Csv_NeutralizesFormulasWithoutLosingQuotesOrLineBreaks(string name)
    {
        using var output = new StringWriter();
        AttendanceCsv.Header(output, "vi");
        AttendanceCsv.Row(output, new(1, 1, 2, name, new(2026, 11, 1), new(7, 0), new(9, 0), "Lesson", AttendanceStatus.Present,
            "A \"quote\"\nand a new line", "Mentor", null), "vi");
        var csv = output.ToString();
        Assert.Contains("\"'" + name + "\"", csv);
        Assert.Contains("A \"\"quote\"\"\nand a new line", csv);
        Assert.Contains("Có mặt", csv);
    }

    [Fact]
    public void ExportValidator_RejectsReversedOrOversizedPeriod()
    {
        var f = new Fixture();
        var validator = new RequestAttendanceExportCommandValidator();
        Assert.True(validator.Validate(f.RequestData()).IsValid);
        Assert.False(validator.Validate(f.RequestData() with { ToDate = new(2026, 9, 1) }).IsValid);
        Assert.False(validator.Validate(f.RequestData() with { ToDate = new(2028, 1, 1) }).IsValid);
        Assert.False(validator.Validate(f.RequestData() with { RequestKey = "" }).IsValid);
    }

    private sealed class Fixture
    {
        public DateTimeOffset Now { get; } = new(2026, 11, 2, 7, 0, 0, TimeSpan.Zero);
        public Mock<IApplicationDbContext> Db { get; } = new();
        public Mock<IFileStorageService> Storage { get; } = new();
        public Mock<IAppNotificationPublisher> Publisher { get; } = new();
        public Mock<IDateTimeService> Clock { get; } = new();
        public ICurrentUserService User { get; } = Mock.Of<ICurrentUserService>(u => u.IsAuthenticated == true && u.UserId == "1");
        public Class Class { get; } = new() { Id = 5, MentorId = 1 };
        public List<User> Users { get; } = [new() { Id = 1, Role = UserRole.Mentor, Status = UserStatus.Active },
            new() { Id = 2, Role = UserRole.Student, FullName = "Alice" }, new() { Id = 3, Role = UserRole.Student, FullName = "Bob" }];
        public List<AttendanceExport> Jobs { get; } = [];
        public List<AssignmentFileDeletion> Deletions { get; } = [];
        public Fixture()
        {
            Clock.SetupGet(c => c.UtcNow).Returns(Now.UtcDateTime);
            var records = new List<AttendanceRecord>();
            for (var i = 1; i <= 4; i++)
                records.Add(new() { Id = i, StudentId = i == 3 ? 3 : 2, Student = Users[i == 3 ? 2 : 1],
                    SessionId = i, Session = new() { Id = i, ClassId = 5, SessionDate = i == 1 ? new(2026, 10, 23) : new(2026, 11, 1),
                        StartTime = new(7, 0), EndTime = new(9, 0), Status = i == 4 ? SessionStatus.Cancelled : SessionStatus.Done },
                    Status = AttendanceStatus.Present, Note = i == 1 ? " =1+1" : null });
            Db.SetupGet(d => d.Users).Returns(MockDbSetFactory.Create(Users).Object);
            Db.SetupGet(d => d.Classes).Returns(MockDbSetFactory.Create(new List<Class> { Class }).Object);
            Db.SetupGet(d => d.AttendanceRecords).Returns(MockDbSetFactory.Create(records).Object);
            Db.SetupGet(d => d.AttendanceExports).Returns(MockDbSetFactory.Create(Jobs).Object);
            Db.SetupGet(d => d.AssignmentFileDeletions).Returns(MockDbSetFactory.Create(Deletions).Object);
            Db.Setup(d => d.ExecuteAttendanceExportAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> work, CancellationToken token) => work(token));
            Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            Storage.Setup(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync("exports/attendance.csv");
            Storage.Setup(s => s.GetPresignedDownloadUrlAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>())).ReturnsAsync("https://files.example.invalid/export.csv");
        }
        public RequestAttendanceExportCommand RequestData() => new(5, new(2026, 10, 1), new(2026, 11, 2), "f7b2d4bc-9a08-4f9c-9bf8-4acaf0064bbc");
        public RequestAttendanceExportCommandHandler Request() => new(Db.Object, User, Clock.Object);
        public ProcessAttendanceExportCommandHandler Process() => new(Db.Object, Clock.Object, Storage.Object, Publisher.Object);
        public AttendanceExport Claim()
        {
            var job = new AttendanceExport { Id = 30, ClassId = 5, RequestedBy = 1, FromDate = new(2026, 10, 1), ToDate = new(2026, 11, 2),
                Status = "Processing", StorageKey = "exports/attendance.csv", UpdatedAt = Now, ProcessingStartedAt = Now };
            Jobs.Add(job);
            return job;
        }
    }
}
