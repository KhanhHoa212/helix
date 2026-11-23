using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.Commands.FinalizeAttendance;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Attendance;

public class FinalizeAttendanceTests
{
    [Theory]
    [InlineData(-1, 0)]
    [InlineData(0, 1)]
    [InlineData(1, 1)]
    public async Task Finalize_AroundSessionEnd_OnlyCountsEndedSlots(int secondsFromEnd, int expected)
    {
        var fixture = new Fixture();
        fixture.Clock.SetupGet(clock => clock.UtcNow).Returns(Fixture.End.UtcDateTime.AddSeconds(secondsFromEnd));
        var result = await fixture.Run();
        Assert.Equal(expected, result.CreatedCount);
        Assert.Equal(expected, fixture.Records.Count);
    }

    [Theory]
    [InlineData(EnrollmentStatus.Active, true)]
    [InlineData(EnrollmentStatus.Dropped, true)]
    [InlineData(EnrollmentStatus.Transferred, false)]
    public async Task Finalize_SelfWithdrawalVsTransfer_KeepsAttendanceObligation(EnrollmentStatus status, bool expected)
    {
        var fixture = new Fixture();
        fixture.Enrollments[0].Status = status;
        fixture.Enrollments[0].UnenrolledAt = Fixture.End.AddDays(-2);
        await fixture.Run();
        Assert.Equal(expected ? 1 : 0, fixture.Records.Count);
    }

    [Fact]
    public async Task Finalize_EnrolledAfterStart_DoesNotBackdateAbsence()
    {
        var fixture = new Fixture();
        fixture.Enrollments[0].EnrolledAt = Fixture.End.AddMinutes(-30);
        await fixture.Run();
        Assert.Empty(fixture.Records);
    }

    [Theory]
    [InlineData(AttendanceStatus.Present)]
    [InlineData(AttendanceStatus.Late)]
    [InlineData(AttendanceStatus.Absent)]
    [InlineData(AttendanceStatus.Excused)]
    public async Task Finalize_AlreadyRecorded_DoesNotOverwriteDecision(AttendanceStatus status)
    {
        var fixture = new Fixture();
        var record = new AttendanceRecord { SessionId = 1, StudentId = 3, Status = status, Note = "Keep", RecordedBy = 7 };
        fixture.Records.Add(record);
        await fixture.Run();
        Assert.Same(record, Assert.Single(fixture.Records));
        Assert.Equal(status, record.Status);
        Assert.Equal("Keep", record.Note);
        Assert.Equal(7, record.RecordedBy);
        fixture.Context.Verify(context => context.InsertMissingAttendanceAsync(It.IsAny<long>(), It.IsAny<long[]>(),
            It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Finalize_Retry_DoesNotCreateDuplicate()
    {
        var fixture = new Fixture();
        await fixture.Run();
        var second = await fixture.Run();
        Assert.Equal(0, second.CreatedCount);
        Assert.Single(fixture.Records);
    }

    [Theory]
    [InlineData("cancelled")]
    [InlineData("rescheduled")]
    public async Task Finalize_SessionChangesWhileWaitingForLock_RechecksPolicy(string change)
    {
        var fixture = new Fixture();
        fixture.BeforeLock = () =>
        {
            if (change == "cancelled") fixture.Sessions[0].Status = SessionStatus.Cancelled;
            else fixture.Sessions[0].SessionDate = fixture.Sessions[0].SessionDate.AddDays(1);
        };
        await fixture.Run();
        Assert.Empty(fixture.Records);
    }

    [Fact]
    public async Task Finalize_KeysetBatch_AdvancesAndResetsWithoutStarvingLaterSlots()
    {
        var fixture = new Fixture();
        fixture.Sessions.AddRange(Enumerable.Range(2, 22).Select(id => new Session
        {
            Id = id, ClassId = 10, SessionDate = new DateOnly(2026, 10, 7),
            StartTime = new TimeOnly(9, 0), EndTime = new TimeOnly(10, 0)
        }));
        var first = await fixture.Run();
        Assert.Equal(20, first.LastSessionId);
        var second = await fixture.Run(first.LastSessionId);
        Assert.Equal(23, second.LastSessionId);
        Assert.Equal(0, (await fixture.Run(second.LastSessionId)).LastSessionId);
        Assert.Equal(23, fixture.Records.Count);
    }

    [Theory]
    [InlineData(-1, SessionStatus.Upcoming)]
    [InlineData(0, SessionStatus.Done)]
    [InlineData(1, SessionStatus.Done)]
    public async Task Finalize_AroundSessionEnd_CompletesOnlyEndedSessions(int secondsFromEnd, SessionStatus expected)
    {
        var fixture = new Fixture();
        fixture.Clock.SetupGet(clock => clock.UtcNow).Returns(Fixture.End.UtcDateTime.AddSeconds(secondsFromEnd));
        await fixture.Run();
        Assert.Equal(expected, fixture.Sessions[0].Status);
    }

    [Fact]
    public async Task Finalize_CancelledSession_StaysCancelled()
    {
        var fixture = new Fixture();
        fixture.Sessions[0].Status = SessionStatus.Cancelled;
        await fixture.Run();
        Assert.Equal(SessionStatus.Cancelled, fixture.Sessions[0].Status);
        fixture.Context.Verify(context => context.CompleteEndedSessionAsync(It.IsAny<long>(), It.IsAny<DateTimeOffset>(),
            It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Finalize_AlreadyDone_IsNotTouchedAgain()
    {
        var fixture = new Fixture();
        fixture.Sessions[0].Status = SessionStatus.Done;
        await fixture.Run();
        fixture.Context.Verify(context => context.CompleteEndedSessionAsync(It.IsAny<long>(), It.IsAny<DateTimeOffset>(),
            It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Finalize_SessionMovedLaterWhileWaitingForLock_IsNotCompleted()
    {
        var fixture = new Fixture();
        fixture.BeforeLock = () => fixture.Sessions[0].SessionDate = fixture.Sessions[0].SessionDate.AddDays(1);
        await fixture.Run();
        Assert.Equal(SessionStatus.Upcoming, fixture.Sessions[0].Status);
    }

    [Fact]
    public void Validate_NegativeCursor_RejectsRequest() =>
        Assert.False(new FinalizeAttendanceCommandValidator().Validate(new FinalizeAttendanceCommand(-1)).IsValid);

    private sealed class Fixture
    {
        public static readonly DateTimeOffset End = new(2026, 10, 7, 3, 0, 0, TimeSpan.Zero);
        public Mock<IApplicationDbContext> Context { get; } = new();
        public Mock<IDateTimeService> Clock { get; } = new();
        public List<Session> Sessions { get; } = [new()
        {
            Id = 1, ClassId = 10, SessionDate = new DateOnly(2026, 10, 7),
            StartTime = new TimeOnly(9, 0), EndTime = new TimeOnly(10, 0)
        }];
        public List<Enrollment> Enrollments { get; } = [new()
        {
            StudentId = 3, ClassId = 10, EnrolledAt = End.AddDays(-1)
        }];
        public List<AttendanceRecord> Records { get; } = [];
        public Action? BeforeLock { get; set; }

        public Fixture()
        {
            Clock.SetupGet(clock => clock.UtcNow).Returns(End.UtcDateTime);
            Context.SetupGet(context => context.Sessions).Returns(MockDbSetFactory.Create(Sessions).Object);
            Context.SetupGet(context => context.Enrollments).Returns(MockDbSetFactory.Create(Enrollments).Object);
            Context.SetupGet(context => context.Users).Returns(MockDbSetFactory.Create<User>([new() { Id = 3 }]).Object);
            Context.SetupGet(context => context.AttendanceRecords).Returns(MockDbSetFactory.Create(Records).Object);
            Context.Setup(context => context.ExecuteAttendanceFinalizationAsync(It.IsAny<long>(),
                    It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns(async (long _, Func<CancellationToken, Task> operation, CancellationToken token) =>
                {
                    BeforeLock?.Invoke();
                    await operation(token);
                });
            Context.Setup(context => context.CompleteEndedSessionAsync(It.IsAny<long>(), It.IsAny<DateTimeOffset>(),
                    It.IsAny<CancellationToken>()))
                .ReturnsAsync((long sessionId, DateTimeOffset _, CancellationToken _) =>
                {
                    var session = Sessions.Single(item => item.Id == sessionId);
                    if (session.Status != SessionStatus.Upcoming) return 0;
                    session.Status = SessionStatus.Done;
                    return 1;
                });
            Context.Setup(context => context.InsertMissingAttendanceAsync(It.IsAny<long>(), It.IsAny<long[]>(),
                    It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync((long sessionId, long[] studentIds, DateTimeOffset now, CancellationToken _) =>
                {
                    foreach (var studentId in studentIds)
                        Records.Add(new AttendanceRecord { SessionId = sessionId, StudentId = studentId, RecordedAt = now });
                    return studentIds.Length;
                });
        }

        public Task<FinalizeAttendanceResult> Run(long afterId = 0) =>
            new FinalizeAttendanceCommandHandler(Context.Object, Clock.Object).Handle(new(afterId), CancellationToken.None);
    }
}
