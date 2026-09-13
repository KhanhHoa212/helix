using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.Commands.RecordAttendance;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Attendance;

public class RecordAttendanceTests
{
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
    public async Task Correct_WithinTwentyFourHoursAfterSessionEnd_Succeeds()
    {
        // Arrange
        var updatedAt = new DateTimeOffset(2026, 9, 11, 12, 0, 0, TimeSpan.Zero);
        var fixture = CreateFixture(
            now: new DateTime(2026, 9, 12, 12, 59, 0, DateTimeKind.Utc),
            existingRecordedAt: updatedAt,
            existingUpdatedAt: updatedAt,
            sessionDate: new DateOnly(2026, 9, 11),
            startTime: new TimeOnly(19, 0),
            endTime: new TimeOnly(20, 0));
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Late, null, updatedAt), CancellationToken.None);

        // Assert
        Assert.Equal(AttendanceStatus.Late, result.Status);
        Assert.False(result.IsLocked);
    }

    [Fact]
    public async Task Correct_AfterTwentyFourHoursFromSessionEnd_ThrowsConflict()
    {
        // Arrange
        var updatedAt = new DateTimeOffset(2026, 9, 11, 12, 0, 0, TimeSpan.Zero);
        var fixture = CreateFixture(
            now: new DateTime(2026, 9, 12, 13, 1, 0, DateTimeKind.Utc),
            existingRecordedAt: updatedAt,
            existingUpdatedAt: updatedAt,
            sessionDate: new DateOnly(2026, 9, 11),
            startTime: new TimeOnly(19, 0),
            endTime: new TimeOnly(20, 0));
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Late, null, updatedAt), CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
        Assert.Equal(AttendanceStatus.Absent, fixture.Records[0].Status);
    }

    [Fact]
    public async Task Record_BeforeSessionStarts_ThrowsConflict()
    {
        // Arrange
        var fixture = CreateFixture(
            now: new DateTime(2026, 9, 12, 11, 59, 0, DateTimeKind.Utc),
            sessionDate: new DateOnly(2026, 9, 12),
            startTime: new TimeOnly(19, 0),
            endTime: new TimeOnly(20, 0));
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(
            new RecordAttendanceCommand(1, 3, AttendanceStatus.Present, null), CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
        Assert.Empty(fixture.Records);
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
                1, 3, AttendanceStatus.Excused, "Approved", fixture.Records[0].UpdatedAt),
            CancellationToken.None);

        // Assert
        Assert.Equal(AttendanceStatus.Excused, result.Status);
        Assert.Equal(9, result.RecordedBy);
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

    private static Fixture CreateFixture(
        UserRole actorRole = UserRole.Mentor,
        long actorId = 2,
        bool enrolled = true,
        DateTime? now = null,
        DateTimeOffset? existingRecordedAt = null,
        DateTimeOffset? existingUpdatedAt = null,
        DateOnly? sessionDate = null,
        TimeOnly? startTime = null,
        TimeOnly? endTime = null)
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
            StartTime = startTime ?? TimeOnly.MinValue,
            EndTime = endTime ?? TimeOnly.MinValue,
            Status = SessionStatus.Upcoming
        };
        var enrollments = enrolled
            ? new List<Enrollment> { new() { Id = 1, ClassId = 10, StudentId = 3, Student = student, Status = EnrollmentStatus.Active } }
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
                RecordedAt = existingRecordedAt,
                UpdatedAt = existingUpdatedAt ?? existingRecordedAt.Value
            });
        }

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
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
