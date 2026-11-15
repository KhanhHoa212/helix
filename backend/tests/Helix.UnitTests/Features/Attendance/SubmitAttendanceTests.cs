using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.Commands.SubmitAttendance;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;
namespace Helix.UnitTests.Features.Attendance;

public class SubmitAttendanceTests
{
    [Fact]
    public async Task CompleteRoster_SavesExactlyOnceWithAllMarks()
    {
        var f = new Fixture();
        Assert.Equal(2, await f.Handler.Handle(f.Command(), default));
        Assert.Equal(2, f.Records.Count);
        Assert.Contains(f.Records, r => r.StudentId == 2 && r.Status == AttendanceStatus.Present);
        Assert.Contains(f.Records, r => r.StudentId == 3 && r.Status == AttendanceStatus.Absent);
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }
    [Fact]
    public async Task MissingStudent_RejectsBeforeStagingOrSaving()
    {
        var f = new Fixture();
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(f.Command() with { Marks = [f.Command().Marks[0]] }, default));
        Assert.Empty(f.Records);
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
    [Fact]
    public async Task StaleLastStudent_DoesNotSaveAnyEarlierStagedMark()
    {
        var f = new Fixture(); f.Records.Add(new() { SessionId = 10, StudentId = 3, UpdatedAt = DateTimeOffset.UnixEpoch });
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(f.Command(), default));
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        f.Db.Verify(d => d.DiscardTrackedChanges(), Times.Once);
    }
    [Fact]
    public async Task SaveFailure_ClearsTrackedChangesAndReportsFailure()
    {
        var f = new Fixture(); f.Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateException());
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(f.Command(), default));
        f.Db.Verify(d => d.DiscardTrackedChanges(), Times.Once);
    }
    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    public async Task CancelledOrExpired_RejectsWithoutSaving(bool cancelled, bool expired)
    {
        var f = new Fixture(); if (cancelled) f.Session.Status = SessionStatus.Cancelled;
        if (expired) f.Now = f.Now.AddDays(1);
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(f.Command(), default));
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
    [Fact]
    public async Task ForeignMentor_CannotSaveRoster()
    {
        var f = new Fixture(); f.Session.MentorId = 99;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Handler.Handle(f.Command(), default));
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
    [Fact]
    public async Task CancelledSession_ReportsCancellationRatherThanTimeWindow()
    {
        var f = new Fixture();
        f.Session.Status = SessionStatus.Cancelled;
        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(f.Command(), default));
        Assert.Equal("Attendance cannot be recorded for a cancelled session.", error.Message);
        Assert.Empty(f.Records);
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task LockedLastRecord_RejectsWholeSheetBeforeStagingAnyChange()
    {
        var f = new Fixture();
        f.Records.Add(new() { SessionId = 10, StudentId = 3, IsLocked = true, UpdatedAt = DateTimeOffset.UnixEpoch });
        var command = f.Command() with
        {
            Marks = [f.Command().Marks[0], f.Command().Marks[1] with { ExpectedUpdatedAt = DateTimeOffset.UnixEpoch }]
        };

        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(command, default));
        Assert.Equal(3, Assert.Single(f.Records).StudentId);
        Assert.Null(f.Records[0].RecordedBy);
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task CancelledSave_PropagatesOriginalCancellationAndDiscardsStagedChanges()
    {
        var f = new Fixture();
        using var cancellation = new CancellationTokenSource();
        var error = new OperationCanceledException(cancellation.Token);
        f.Db.Setup(d => d.SaveChangesAsync(cancellation.Token)).ThrowsAsync(error);

        var actual = await Assert.ThrowsAsync<OperationCanceledException>(() => f.Handler.Handle(f.Command(), cancellation.Token));

        Assert.Same(error, actual);
        Assert.Equal(cancellation.Token, actual.CancellationToken);
        f.Db.Verify(d => d.DiscardTrackedChanges(), Times.Once);
    }

    [Fact]
    public void Validator_RejectsDuplicateStudentsAndLegacyStatus()
    {
        var validator = new SubmitAttendanceCommandValidator(); var f = new Fixture();
        Assert.False(validator.Validate(f.Command() with { Marks = [new(2, AttendanceStatus.Present, null, null), new(2, AttendanceStatus.Absent, null, null)] }).IsValid);
        Assert.False(validator.Validate(f.Command() with { Marks = [new(2, AttendanceStatus.Late, null, null)] }).IsValid);
    }
    [Fact]
    public void Validator_NullRosterEntry_RejectsWithoutThrowing()
    {
        var validator = new SubmitAttendanceCommandValidator();
        Assert.False(validator.Validate(new SubmitAttendanceCommand(10, [null!])).IsValid);
    }
    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Db = new();
        public List<AttendanceRecord> Records = [];
        public Session Session = new() { Id = 10, ClassId = 5, MentorId = 1, SessionDate = new(2026, 11, 3), StartTime = new(7, 0) };
        public DateTime Now = new(2026, 11, 3, 3, 0, 0, DateTimeKind.Utc);
        public SubmitAttendanceCommandHandler Handler;
        public SubmitAttendanceCommand Command() => new(10, [new(2, AttendanceStatus.Present, "Confirmed", null), new(3, AttendanceStatus.Absent, null, null)]);
        public Fixture()
        {
            Db.SetupGet(d => d.Users).Returns(MockDbSetFactory.Create(new List<User> { new() { Id = 1, Role = UserRole.Mentor, Status = UserStatus.Active }, new() { Id = 2, FullName = "A" }, new() { Id = 3, FullName = "B" } }).Object);
            Db.SetupGet(d => d.Sessions).Returns(MockDbSetFactory.Create(new List<Session> { Session }).Object);
            Db.SetupGet(d => d.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment> { new() { ClassId = 5, StudentId = 2, EnrolledAt = DateTimeOffset.UnixEpoch }, new() { ClassId = 5, StudentId = 3, EnrolledAt = DateTimeOffset.UnixEpoch } }).Object);
            Db.SetupGet(d => d.AttendanceRecords).Returns(MockDbSetFactory.Create(Records).Object);
            Db.Setup(d => d.ExecuteAttendanceSheetAsync(It.IsAny<long>(), It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>())).Returns((long _, long __, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));
            Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(2);
            var clock = new Mock<IDateTimeService>(); clock.SetupGet(c => c.UtcNow).Returns(() => Now);
            Handler = new(Db.Object, Mock.Of<ICurrentUserService>(u => u.IsAuthenticated == true && u.UserId == "1"), clock.Object);
        }
    }
}
