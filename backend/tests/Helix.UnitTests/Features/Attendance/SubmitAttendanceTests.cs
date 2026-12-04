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
    public async Task Handle_WithFourExplicitMarks_SavesTheWholeRosterOnce()
    {
        var fixture = new Fixture(rosterSize: 4);
        var command = fixture.Command();

        var saved = await fixture.Handler.Handle(command, default);

        Assert.Equal(4, saved);
        Assert.Equal(4, fixture.Records.Count);
        Assert.All(command.Marks, mark =>
        {
            var record = Assert.Single(fixture.Records, row => row.StudentId == mark.StudentId);
            Assert.Equal(command.SessionId, record.SessionId);
            Assert.Equal(mark.Status, record.Status);
            Assert.Equal(mark.Note, record.Note);
            Assert.Equal(1, record.RecordedBy);
            Assert.Equal(new DateTimeOffset(fixture.Now), record.RecordedAt);
        });
        fixture.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenFourthStudentIsMissing_RejectsWithoutStagingMarks()
    {
        var fixture = new Fixture(rosterSize: 4);
        var command = fixture.Command();

        await Assert.ThrowsAsync<ConflictException>(() =>
            fixture.Handler.Handle(command with { Marks = command.Marks.Take(3).ToArray() }, default));

        Assert.Empty(fixture.Records);
        fixture.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenMentorIsNotAssigned_RejectsTheFourStudentSheet()
    {
        var fixture = new Fixture(rosterSize: 4);
        fixture.Session.MentorId = 99;

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => fixture.Handler.Handle(fixture.Command(), default));

        Assert.Empty(fixture.Records);
        fixture.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public void Validate_WithFourMarksAndOneDuplicate_RejectsTheRoster()
    {
        var fixture = new Fixture(rosterSize: 4);
        var command = fixture.Command();
        var validator = new SubmitAttendanceCommandValidator();

        var result = validator.Validate(command with { Marks = [.. command.Marks, command.Marks[0]] });

        Assert.Contains(result.Errors, error => error.PropertyName == nameof(SubmitAttendanceCommand.Marks));
        fixture.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenFourthMarkHasAStaleVersion_PreservesAllFourRecords()
    {
        var fixture = new Fixture(rosterSize: 4);
        var command = fixture.Command();
        var version = DateTimeOffset.UnixEpoch;
        foreach (var mark in command.Marks)
        {
            fixture.Records.Add(new AttendanceRecord
            {
                SessionId = command.SessionId, StudentId = mark.StudentId, Status = AttendanceStatus.Absent, UpdatedAt = version
            });
        }
        var changed = command.Marks.Select(mark => mark with { ExpectedUpdatedAt = version }).ToArray();
        changed[^1] = changed[^1] with { ExpectedUpdatedAt = version.AddMinutes(-1) };

        await Assert.ThrowsAsync<ConflictException>(() => fixture.Handler.Handle(command with { Marks = changed }, default));

        Assert.Equal(4, fixture.Records.Count);
        Assert.All(fixture.Records, row =>
        {
            Assert.Equal(AttendanceStatus.Absent, row.Status);
            Assert.Equal(version, row.UpdatedAt);
            Assert.Null(row.RecordedBy);
        });
        fixture.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        fixture.Db.Verify(d => d.DiscardTrackedChanges(), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenSavingFourMarksFails_ReportsConflictAndDiscardsChanges()
    {
        var fixture = new Fixture(rosterSize: 4);
        var error = new DbUpdateException();
        fixture.Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(error);

        var conflict = await Assert.ThrowsAsync<ConflictException>(() => fixture.Handler.Handle(fixture.Command(), default));

        Assert.Same(error, conflict.InnerException);
        fixture.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        fixture.Db.Verify(d => d.DiscardTrackedChanges(), Times.Once);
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
        private readonly AttendanceMark[] marks;
        public Mock<IApplicationDbContext> Db = new();
        public List<AttendanceRecord> Records = [];
        public Session Session = new() { Id = 10, ClassId = 5, MentorId = 1, SessionDate = new(2026, 11, 3), StartTime = new(7, 0) };
        public DateTime Now = new(2026, 11, 3, 3, 0, 0, DateTimeKind.Utc);
        public SubmitAttendanceCommandHandler Handler;
        public SubmitAttendanceCommand Command() => new(10, marks);
        public Fixture(int rosterSize = 2)
        {
            marks = rosterSize == 4
                ? [new(2, AttendanceStatus.Present, "Confirmed", null), new(3, AttendanceStatus.Absent, null, null),
                    new(4, AttendanceStatus.Absent, "Not in class", null), new(5, AttendanceStatus.Present, null, null)]
                : [new(2, AttendanceStatus.Present, "Confirmed", null), new(3, AttendanceStatus.Absent, null, null)];
            var users = marks.Select(mark => new User { Id = mark.StudentId, FullName = $"Student {mark.StudentId}" }).ToList();
            users.Add(new User { Id = 1, Role = UserRole.Mentor, Status = UserStatus.Active });
            Db.SetupGet(d => d.Users).Returns(MockDbSetFactory.Create(users).Object);
            Db.SetupGet(d => d.Sessions).Returns(MockDbSetFactory.Create(new List<Session> { Session }).Object);
            var enrollments = marks.Select(mark => new Enrollment { ClassId = 5, StudentId = mark.StudentId, EnrolledAt = DateTimeOffset.UnixEpoch }).ToList();
            Db.SetupGet(d => d.Enrollments).Returns(MockDbSetFactory.Create(enrollments).Object);
            Db.SetupGet(d => d.AttendanceRecords).Returns(MockDbSetFactory.Create(Records).Object);
            Db.Setup(d => d.ExecuteAttendanceSheetAsync(It.IsAny<long>(), It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>())).Returns((long _, long __, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));
            Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(rosterSize);
            var clock = new Mock<IDateTimeService>(); clock.SetupGet(c => c.UtcNow).Returns(() => Now);
            Handler = new(Db.Object, Mock.Of<ICurrentUserService>(u => u.IsAuthenticated == true && u.UserId == "1"), clock.Object);
        }
    }
}
