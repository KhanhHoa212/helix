using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.Commands.RecordAttendance;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;
using Microsoft.EntityFrameworkCore;

namespace Helix.UnitTests.Features.Attendance;

public class RecordAttendanceTests
{
    [Fact]
    public async Task Record_VersionForMissingRecord_IsConflictWithoutRecreatingHistory()
    {
        var fixture = CreateFixture();
        await Assert.ThrowsAsync<ConflictException>(() => fixture.CreateHandler().Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null, DateTimeOffset.UnixEpoch), CancellationToken.None));
        Assert.Empty(fixture.Records);
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Record_WithAssignedMentor_CreatesServerAuditedRecord()
    {
        // Arrange
        var fixture = CreateFixture();
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, "On time"), CancellationToken.None);

        // Assert
        Assert.True(result.IsRecorded);
        Assert.Equal(2, result.RecordedBy);
        Assert.Single(fixture.Records);
    }

    [Fact]
    public async Task Correct_BeforeMidnightVietnamTime_Succeeds()
    {
        // Arrange
        var updatedAt = new DateTimeOffset(2026, 9, 11, 12, 0, 0, TimeSpan.Zero);
        var fixture = CreateFixture(
            now: new DateTime(2026, 9, 12, 16, 59, 0, DateTimeKind.Utc),
            existingRecordedAt: updatedAt,
            existingUpdatedAt: updatedAt,
            sessionDate: new DateOnly(2026, 9, 12));
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null, updatedAt, "Checked attendance evidence"), CancellationToken.None);

        // Assert
        Assert.Equal(AttendanceStatus.Present, result.Status);
        Assert.False(result.IsLocked);
    }

    [Fact]
    public async Task Correct_AtMidnightNextDayVietnamTime_ThrowsConflict()
    {
        // Arrange
        var updatedAt = new DateTimeOffset(2026, 9, 11, 12, 0, 0, TimeSpan.Zero);
        var fixture = CreateFixture(
            now: new DateTime(2026, 9, 12, 17, 0, 0, DateTimeKind.Utc),
            existingRecordedAt: updatedAt,
            existingUpdatedAt: updatedAt,
            sessionDate: new DateOnly(2026, 9, 12));
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Late, null, updatedAt, "Checked attendance evidence"), CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
        Assert.Equal(AttendanceStatus.Absent, fixture.Records[0].Status);
    }

    [Theory]
    [InlineData(-1, false)]
    [InlineData(0, true)]
    [InlineData(1, true)]
    public async Task Record_AroundSessionStart_EnforcesOpeningTime(int seconds, bool allowed)
    {
        // Arrange
        var fixture = CreateFixture(
            now: new DateTime(2026, 9, 12, 12, 0, 0, DateTimeKind.Utc).AddSeconds(seconds),
            sessionDate: new DateOnly(2026, 9, 12));
        var handler = fixture.CreateHandler();
        fixture.Context.Object.Sessions.Single().StartTime = new TimeOnly(19, 0);

        // Act
        var error = await Record.ExceptionAsync(() => handler.Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null), CancellationToken.None));

        // Assert
        if (allowed) { Assert.Null(error); Assert.Single(fixture.Records); }
        else { Assert.IsType<ConflictException>(error); Assert.Empty(fixture.Records); }
    }

    [Fact]
    public async Task Correct_WithStaleVersion_ThrowsConflict()
    {
        // Arrange
        var updatedAt = new DateTimeOffset(2026, 9, 12, 0, 0, 0, TimeSpan.Zero);
        var fixture = CreateFixture(existingRecordedAt: updatedAt, existingUpdatedAt: updatedAt);
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null, updatedAt.AddSeconds(-1)),
            CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
        Assert.Equal(AttendanceStatus.Absent, fixture.Records[0].Status);
    }

    [Fact]
    public async Task Correct_AfterGracePeriodAsAdmin_Succeeds()
    {
        // Arrange
        var recordedAt = new DateTimeOffset(2026, 9, 10, 0, 0, 0, TimeSpan.Zero);
        var fixture = CreateFixture(
            actorRole: UserRole.Admin,
            actorId: 9,
            now: new DateTime(2026, 9, 12, 0, 0, 0, DateTimeKind.Utc),
            existingRecordedAt: recordedAt);
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(
            new RecordAttendanceCommand(
                1, 3, AttendanceStatus.Present, "Approved", fixture.Records[0].UpdatedAt, "Admin verified the class record"),
            CancellationToken.None);

        // Assert
        Assert.Equal(AttendanceStatus.Present, result.Status);
        Assert.Equal(9, result.RecordedBy);
        Assert.Equal(new DateTimeOffset(fixture.Clock.Object.UtcNow), result.RecordedAt);
    }

    [Fact]
    public async Task Record_WhenStudentIsNotEnrolled_ThrowsConflict()
    {
        // Arrange
        var fixture = CreateFixture(enrolled: false);
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null), CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
    }

    [Theory]
    [InlineData(AttendanceStatus.Present)]
    [InlineData(AttendanceStatus.Absent)]
    public async Task Record_WithEachStatus_PersistsConfirmedRecord(AttendanceStatus status)
    {
        var fixture = CreateFixture();
        var result = await fixture.CreateHandler().Handle(
            new RecordAttendanceCommand(1, 3, status, "  checked  "), CancellationToken.None);
        Assert.True(result.IsRecorded);
        Assert.Equal(status, result.Status);
        Assert.Equal("checked", result.Note);
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(16, 59, 59, true)]
    [InlineData(17, 0, 0, false)]
    [InlineData(17, 0, 1, false)]
    public async Task Record_AroundVietnamMidnight_EnforcesSessionDate(int hour, int minute, int second, bool allowed)
    {
        var fixture = CreateFixture(now: new DateTime(2026, 9, 12, hour, minute, second, DateTimeKind.Utc),
            sessionDate: new DateOnly(2026, 9, 12));
        var error = await Record.ExceptionAsync(() => fixture.CreateHandler().Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Absent, null), CancellationToken.None));
        if (allowed) Assert.Null(error);
        else
        {
            Assert.IsType<ConflictException>(error);
            fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }
    }

    [Theory]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Coordinator)]
    public async Task Record_WithUnauthorizedActor_DoesNotSave(UserRole role)
    {
        var fixture = CreateFixture(actorRole: role, actorId: 8);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => fixture.CreateHandler().Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null), CancellationToken.None));
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Correct_WithoutVersion_RejectsWrite()
    {
        var fixture = CreateFixture(existingRecordedAt: new DateTimeOffset(2026, 9, 12, 0, 0, 0, TimeSpan.Zero));
        await Assert.ThrowsAsync<ConflictException>(() => fixture.CreateHandler().Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null), CancellationToken.None));
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Record_WhenDatabaseFails_PreservesUnexpectedError()
    {
        var fixture = CreateFixture();
        var failure = new DbUpdateException("Unexpected storage failure");
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(failure);
        var error = await Assert.ThrowsAsync<DbUpdateException>(() => fixture.CreateHandler().Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null), CancellationToken.None));
        Assert.Same(failure, error);
    }

    [Fact]
    public async Task Record_WhenDatabaseReportsConcurrency_ReturnsConflict()
    {
        var fixture = CreateFixture();
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException("Stale write"));
        await Assert.ThrowsAsync<ConflictException>(() => fixture.CreateHandler().Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null), CancellationToken.None));
    }

    [Fact]
    public async Task Record_WhenSessionCancelled_DoesNotSave()
    {
        var fixture = CreateFixture(sessionStatus: SessionStatus.Cancelled);
        await Assert.ThrowsAsync<ConflictException>(() => fixture.CreateHandler().Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null), CancellationToken.None));
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Correct_WhenRecordLocked_DoesNotSave()
    {
        var fixture = CreateFixture(existingRecordedAt: new DateTimeOffset(2026, 9, 12, 0, 0, 0, TimeSpan.Zero));
        fixture.Records[0].IsLocked = true;
        await Assert.ThrowsAsync<ConflictException>(() => fixture.CreateHandler().Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null, fixture.Records[0].UpdatedAt, "Checked attendance evidence"), CancellationToken.None));
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Record_WhenSaveCancelled_PreservesCancellation()
    {
        var fixture = CreateFixture();
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new OperationCanceledException());
        await Assert.ThrowsAsync<OperationCanceledException>(() => fixture.CreateHandler().Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null), CancellationToken.None));
    }

    [Fact]
    public async Task Record_ReturnsServerTimeAndVietnamMidnightDeadline()
    {
        var fixture = CreateFixture();
        var result = await fixture.CreateHandler().Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null), CancellationToken.None);
        Assert.Equal(new DateTimeOffset(2026, 9, 12, 0, 0, 0, TimeSpan.Zero), result.ServerNow);
        Assert.Equal(new DateTimeOffset(2026, 9, 12, 17, 0, 0, TimeSpan.Zero), result.EditableUntil);
    }

    [Fact]
    public async Task Record_WindowClosesWhileWaitingForLock_DoesNotSave()
    {
        var fixture = CreateFixture();
        fixture.Context.Setup(context => context.ExecuteAttendanceAsync(2, 1, 3,
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns(async (long _, long _, long _, Func<CancellationToken, Task> operation, CancellationToken token) =>
            {
                fixture.Clock.SetupGet(clock => clock.UtcNow)
                    .Returns(new DateTime(2026, 9, 12, 17, 0, 0, DateTimeKind.Utc));
                await operation(token);
            });
        await Assert.ThrowsAsync<ConflictException>(() => fixture.CreateHandler().Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null), CancellationToken.None));
        Assert.Empty(fixture.Records);
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData("mentor")]
    [InlineData("cancelled")]
    [InlineData("enrollment")]
    [InlineData("actor")]
    public async Task Record_PolicyChangesWhileWaitingForLock_RechecksBeforeWriting(string change)
    {
        var fixture = CreateFixture();
        fixture.Context.Setup(context => context.ExecuteAttendanceAsync(2, 1, 3,
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns(async (long _, long _, long _, Func<CancellationToken, Task> operation, CancellationToken token) =>
            {
                switch (change)
                {
                    case "mentor": fixture.Context.Object.Sessions.Single().MentorId = 99; break;
                    case "cancelled": fixture.Context.Object.Sessions.Single().Status = SessionStatus.Cancelled; break;
                    case "enrollment": fixture.Context.Object.Enrollments.Single().Status = EnrollmentStatus.Transferred; break;
                    case "actor": fixture.Context.Object.Users.Single(user => user.Id == 2).Status = UserStatus.Inactive; break;
                }
                await operation(token);
            });

        var exception = await Record.ExceptionAsync(() => fixture.CreateHandler().Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null), CancellationToken.None));

        if (change is "mentor" or "actor") Assert.IsType<ForbiddenAccessException>(exception);
        else Assert.IsType<ConflictException>(exception);
        Assert.Empty(fixture.Records);
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Correct_WithoutReason_DoesNotAlterConfirmedDecision()
    {
        var f=CreateFixture(existingRecordedAt:DateTimeOffset.UnixEpoch);
        await Assert.ThrowsAsync<ValidationException>(()=>f.CreateHandler().Handle(
            new(1,3,AttendanceStatus.Present,null,f.Records[0].UpdatedAt),CancellationToken.None));
        Assert.Equal(AttendanceStatus.Absent,f.Records[0].Status);
        f.Context.Verify(c=>c.SaveChangesAsync(It.IsAny<CancellationToken>()),Times.Never);
    }

    [Theory]
    [InlineData(AttendanceStatus.Present)]
    [InlineData(AttendanceStatus.Absent)]
    public async Task Record_VerifiesLegacyDecision_RequiresReasonAndKeepsManualAttribution(AttendanceStatus status)
    {
        var f=CreateFixture(existingRecordedAt:DateTimeOffset.UnixEpoch);
        f.Records[0].ConfirmationState=AttendanceConfirmationState.NeedsReview;
        var result=await f.CreateHandler().Handle(new(1,3,status,null,f.Records[0].UpdatedAt,"Checked class evidence"),CancellationToken.None);
        Assert.True(result.IsRecorded); Assert.Equal(status,result.Status); Assert.Equal("Confirmed",result.RecordingState);
        Assert.Equal(AttendanceConfirmationState.Confirmed,f.Records[0].ConfirmationState);
        Assert.Equal(AttendanceRecordingSource.Manual,f.Records[0].RecordingSource);
        Assert.Equal(2,f.Records[0].RecordedBy);
    }

    [Fact]
    public async Task Void_AdminInvalidation_PreservesStoredResultAndAuditReason()
    {
        var f=CreateFixture(actorRole:UserRole.Admin,actorId:9,existingRecordedAt:DateTimeOffset.UnixEpoch);
        var audit=new Helix.Application.Common.Security.AuditScope {Current=new AuditLog()};
        var result=await new Helix.Application.Features.Attendance.Commands.VoidAttendance.VoidAttendanceCommandHandler(
            f.Context.Object,f.CurrentUser.Object,f.Clock.Object,audit).Handle(
                new(1,3,"Incorrect automatic record",f.Records[0].UpdatedAt),CancellationToken.None);
        Assert.False(result.IsRecorded); Assert.Null(result.Status);
        Assert.Equal(AttendanceConfirmationState.Voided,f.Records[0].ConfirmationState);
        Assert.Equal(AttendanceStatus.Absent,f.Records[0].Status);
        Assert.Contains("Incorrect automatic record",audit.Current!.Details);
        Assert.Contains("Previous",audit.Current.Details);
    }

    [Theory]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Student)]
    public async Task Void_NonAdmin_IsForbidden(UserRole role)
    {
        var f=CreateFixture(actorRole:role,existingRecordedAt:DateTimeOffset.UnixEpoch);
        await Assert.ThrowsAsync<ForbiddenAccessException>(()=>new Helix.Application.Features.Attendance.Commands.VoidAttendance.VoidAttendanceCommandHandler(
            f.Context.Object,f.CurrentUser.Object,f.Clock.Object).Handle(new(1,3,"Invalid",f.Records[0].UpdatedAt),CancellationToken.None));
        Assert.Equal(AttendanceConfirmationState.Confirmed,f.Records[0].ConfirmationState);
        f.Context.Verify(c=>c.SaveChangesAsync(It.IsAny<CancellationToken>()),Times.Never);
    }

    [Fact]
    public async Task Void_StaleVersion_DoesNotInvalidateDecision()
    {
        var f=CreateFixture(actorRole:UserRole.Admin,actorId:9,existingRecordedAt:DateTimeOffset.UnixEpoch);
        await Assert.ThrowsAsync<ConflictException>(()=>new Helix.Application.Features.Attendance.Commands.VoidAttendance.VoidAttendanceCommandHandler(
            f.Context.Object,f.CurrentUser.Object,f.Clock.Object).Handle(new(1,3,"Checked",f.Records[0].UpdatedAt.AddSeconds(-1)),CancellationToken.None));
        Assert.Equal(AttendanceConfirmationState.Confirmed,f.Records[0].ConfirmationState);
        f.Context.Verify(c=>c.SaveChangesAsync(It.IsAny<CancellationToken>()),Times.Never);
    }

    [Fact]
    public async Task Void_MissingReason_DoesNotInvalidateDecision()
    {
        var f=CreateFixture(actorRole:UserRole.Admin,actorId:9,existingRecordedAt:DateTimeOffset.UnixEpoch);
        await Assert.ThrowsAsync<ValidationException>(()=>new Helix.Application.Features.Attendance.Commands.VoidAttendance.VoidAttendanceCommandHandler(
            f.Context.Object,f.CurrentUser.Object,f.Clock.Object).Handle(new(1,3," ",f.Records[0].UpdatedAt),CancellationToken.None));
        Assert.Equal(AttendanceConfirmationState.Confirmed,f.Records[0].ConfirmationState);
        f.Context.Verify(c=>c.SaveChangesAsync(It.IsAny<CancellationToken>()),Times.Never);
    }

    private static Fixture CreateFixture(
        UserRole actorRole = UserRole.Mentor,
        long actorId = 2,
        bool enrolled = true,
        DateTime? now = null,
        DateTimeOffset? existingRecordedAt = null,
        DateTimeOffset? existingUpdatedAt = null,
        DateOnly? sessionDate = null,
        SessionStatus sessionStatus = SessionStatus.Upcoming)
    {
        var actor = new User { Id = actorId, Role = actorRole, Status = UserStatus.Active };
        var student = new User { Id = 3, FullName = "Student", Role = UserRole.Student, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, MentorId = 2 };
        var utcNow = now ?? new DateTime(2026, 9, 12, 0, 0, 0, DateTimeKind.Utc);
        var localDate = DateOnly.FromDateTime(new DateTimeOffset(utcNow).ToOffset(TimeSpan.FromHours(7)).DateTime);
        var session = new Session
        {
            Id = 1,
            ClassId = 10,
            Class = classEntity,
            MentorId = 2,
            SessionDate = sessionDate ?? localDate,
            Status = sessionStatus
        };
        var enrollments = enrolled
            ? new List<Enrollment> { new() { Id = 1, ClassId = 10, StudentId = 3, Student = student, Status = EnrollmentStatus.Active, EnrolledAt = DateTimeOffset.UnixEpoch } }
            : new List<Enrollment>();
        var records = new List<AttendanceRecord>();
        if (existingRecordedAt.HasValue)
        {
            records.Add(new AttendanceRecord
            {
                Id = 1,
                SessionId = 1,
                StudentId = 3,
                Status = AttendanceStatus.Absent,
                ConfirmationState = AttendanceConfirmationState.Confirmed,
                RecordedAt = existingRecordedAt,
                UpdatedAt = existingUpdatedAt ?? existingRecordedAt.Value
            });
        }

        var context = new Mock<IApplicationDbContext>();
        context.Setup(item => item.ExecuteAttendanceAsync(It.IsAny<long>(), It.IsAny<long>(), It.IsAny<long>(),
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((long actor, long sessionId, long studentId, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { actor, student }).Object);
        context.SetupGet(item => item.Sessions).Returns(MockDbSetFactory.Create(new List<Session> { session }).Object);
        context.SetupGet(item => item.Enrollments).Returns(MockDbSetFactory.Create(enrollments).Object);
        context.SetupGet(item => item.AttendanceRecords).Returns(MockDbSetFactory.Create(records).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(actorId.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(utcNow);
        return new Fixture(context, currentUser, clock, records);
    }

    private sealed record Fixture(
        Mock<IApplicationDbContext> Context,
        Mock<ICurrentUserService> CurrentUser,
        Mock<IDateTimeService> Clock,
        IList<AttendanceRecord> Records)
    {
        public RecordAttendanceCommandHandler CreateHandler() => new(Context.Object, CurrentUser.Object, Clock.Object);
    }
}
