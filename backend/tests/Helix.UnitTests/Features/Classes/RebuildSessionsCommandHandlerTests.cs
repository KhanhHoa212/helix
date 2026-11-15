using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Commands.RebuildSessions;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

public class RebuildSessionsCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _context = new();

    [Fact]
    public async Task Handle_WithReusableSchedule_DeletesUnusedUpcomingAndPreservesCancelledHistory()
    {
        var updatedAt = new DateTimeOffset(2026, 9, 1, 8, 0, 0, TimeSpan.Zero);
        var existingUpcoming = new Session
        {
            Id = 10,
            ClassId = 1,
            MentorId = 50,
            SessionDate = new DateOnly(2026, 9, 8),
            StartTime = new TimeOnly(17, 0),
            EndTime = new TimeOnly(18, 0),
            Status = SessionStatus.Upcoming
        };
        var existingCancelled = new Session
        {
            Id = 11,
            ClassId = 1,
            MentorId = 50,
            SessionDate = new DateOnly(2026, 9, 10),
            StartTime = new TimeOnly(17, 0),
            EndTime = new TimeOnly(18, 0),
            Status = SessionStatus.Cancelled
        };
        var targetClass = BuildClass(
            updatedAt,
            sessions: [existingUpcoming, existingCancelled]);
        var persistedSessions = new List<Session> { existingUpcoming, existingCancelled };
        var addedSessions = new List<Session>();
        ConfigureContext(targetClass, persistedSessions);
        _context.Setup(item => item.Sessions.AddRange(It.IsAny<IEnumerable<Session>>()))
            .Callback<IEnumerable<Session>>(sessions => addedSessions.AddRange(sessions));
        _context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(3);
        ConfigureTransaction();

        AcademicTestData.Prepare(_context);
        var handler = new RebuildSessionsCommandHandler(_context.Object, AcademicTestData.Clock);
        var result = await handler.Handle(
            new RebuildSessionsCommand(
                targetClass.Id,
                updatedAt,
                "https://meet.example.com/class-1",
                "Rebuilt schedule", ClassSessionPlan.SessionsVersion(targetClass.Sessions)),
            CancellationToken.None);

        Assert.Equal(1, result.DeletedSessionsCount);
        Assert.Equal(2, result.CreatedSessionsCount);
        Assert.Equal(SessionStatus.Upcoming, existingUpcoming.Status);
        _context.Verify(item => item.Sessions.RemoveRange(It.Is<IEnumerable<Session>>(rows => rows.Count() == 1 && rows.Single().Id == existingUpcoming.Id)), Times.Once);
        Assert.Equal(SessionStatus.Cancelled, existingCancelled.Status);
        Assert.Collection(
            addedSessions.OrderBy(session => session.SessionDate),
            session => AssertReplacement(session, new DateOnly(2026, 9, 7)),
            session => AssertReplacement(session, new DateOnly(2026, 9, 9)));
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Fact]
    public async Task Handle_WhenClassDoesNotExist_ThrowsNotFoundException()
    {
        _context.SetupGet(item => item.Classes)
            .Returns(new List<Class>().BuildMockDbSet().Object);
        _context.SetupGet(item => item.Sessions)
            .Returns(new List<Session>().BuildMockDbSet().Object);
        _context.SetupGet(item => item.AttendanceRecords)
            .Returns(new List<AttendanceRecord>().BuildMockDbSet().Object);

        var exception = await Assert.ThrowsAsync<NotFoundException>(() => CreateHandler().Handle(
            new RebuildSessionsCommand(
                999,
                new DateTimeOffset(2026, 9, 1, 8, 0, 0, TimeSpan.Zero),
                null,
                null),
            CancellationToken.None));

        Assert.Contains("Class", exception.Message);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        _context.Verify(item => item.Sessions.AddRange(It.IsAny<IEnumerable<Session>>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenClassIsNotUpcoming_ThrowsConflictException()
    {
        var targetClass = BuildClass(status: ClassStatus.InProgress);
        ConfigureContext(targetClass);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.Contains("delivery has already started", exception.Message);
        VerifyNoWrite();
    }

    [Fact]
    public async Task Handle_WhenClassHasCompletedSession_ThrowsConflictException()
    {
        var completed = new Session
        {
            Id = 20,
            ClassId = 1,
            MentorId = 50,
            SessionDate = new DateOnly(2026, 9, 7),
            StartTime = new TimeOnly(18, 0),
            EndTime = new TimeOnly(19, 30),
            Status = SessionStatus.Done
        };
        var targetClass = BuildClass(sessions: completed);
        ConfigureContext(targetClass, [completed]);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.Contains("delivery has already started", exception.Message);
        VerifyNoWrite();
    }

    [Fact]
    public async Task Handle_WhenAttendanceHistoryExists_ThrowsConflictException()
    {
        var upcoming = new Session
        {
            Id = 30,
            ClassId = 1,
            MentorId = 50,
            SessionDate = new DateOnly(2026, 9, 7),
            StartTime = new TimeOnly(18, 0),
            EndTime = new TimeOnly(19, 30),
            Status = SessionStatus.Upcoming
        };
        var targetClass = BuildClass(sessions: upcoming);
        ConfigureContext(
            targetClass,
            [upcoming],
            [new AttendanceRecord { Id = 1, SessionId = upcoming.Id, StudentId = 100 }]);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.Contains("attendance history", exception.Message);
        VerifyNoWrite();
    }

    [Fact]
    public async Task Handle_WhenMentorHasOverlappingSession_ThrowsConflictException()
    {
        var targetClass = BuildClass();
        var conflict = new Session
        {
            Id = 40,
            ClassId = 2,
            MentorId = targetClass.MentorId!.Value,
            SessionDate = new DateOnly(2026, 9, 7),
            StartTime = new TimeOnly(18, 30),
            EndTime = new TimeOnly(20, 0),
            Status = SessionStatus.Upcoming
        };
        ConfigureContext(targetClass, [conflict]);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.Contains("overlap", exception.Message);
        VerifyNoWrite();
    }

    [Fact]
    public async Task Handle_WhenClassVersionIsStale_ThrowsConflictException()
    {
        var targetClass = BuildClass();
        ConfigureContext(targetClass);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            new RebuildSessionsCommand(
                targetClass.Id,
                targetClass.UpdatedAt.AddMinutes(-1),
                null,
                null),
            CancellationToken.None));

        Assert.Contains("changed", exception.Message);
        VerifyNoWrite();
    }

    [Fact]
    public async Task Handle_WhenClassHasNoMentor_ThrowsConflictException()
    {
        var targetClass = BuildClass();
        targetClass.MentorId = null;
        targetClass.Mentor = null;
        ConfigureContext(targetClass);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.Contains("Assign a mentor", exception.Message);
        VerifyNoWrite();
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Handle_WhenClassDeliveryPeriodIsIncomplete_ThrowsConflictException(bool missingStartDate)
    {
        var targetClass = BuildClass();
        if (missingStartDate)
            targetClass.StartDate = null;
        else
            targetClass.EndDate = null;
        ConfigureContext(targetClass);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.Contains("start and end dates", exception.Message);
        VerifyNoWrite();
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Handle_WhenClassHasNoStructuredSchedule_ThrowsConflictException(bool scheduleIsNull)
    {
        var targetClass = BuildClass();
        targetClass.ScheduleSlots = scheduleIsNull ? null : [];
        ConfigureContext(targetClass);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.Contains("structured weekly schedule", exception.Message);
        VerifyNoWrite();
    }

    [Fact]
    public async Task Handle_WhenScheduleSlotEndsBeforeItStarts_ThrowsConflictException()
    {
        var targetClass = BuildClass();
        targetClass.ScheduleSlots =
        [
            new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(18, 0))
        ];
        ConfigureContext(targetClass);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.Contains("không hợp lệ", exception.Message);
        VerifyNoWrite();
    }

    [Fact]
    public async Task Handle_WhenScheduleSlotsOverlapOnTheSameDay_ThrowsConflictException()
    {
        var targetClass = BuildClass();
        targetClass.ScheduleSlots =
        [
            new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 30)),
            new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(20, 0))
        ];
        ConfigureContext(targetClass);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.Contains("trùng nhau", exception.Message);
        VerifyNoWrite();
    }

    [Fact]
    public async Task Handle_WhenScheduleHasNoOccurrenceInDeliveryPeriod_ThrowsConflictException()
    {
        var targetClass = BuildClass();
        targetClass.StartDate = new DateOnly(2026, 9, 8);
        targetClass.EndDate = new DateOnly(2026, 9, 8);
        targetClass.ScheduleSlots =
        [
            new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 30))
        ];
        ConfigureContext(targetClass);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.Contains("does not create any sessions", exception.Message);
        VerifyNoWrite();
    }

    [Theory]
    [InlineData(CourseStatus.Archived, ProgramStatus.Active, "course is archived")]
    [InlineData(CourseStatus.Active, ProgramStatus.Completed, "program is completed")]
    [InlineData(CourseStatus.Active, ProgramStatus.Archived, "program is completed or archived")]
    public async Task Handle_WhenCourseOrProgramIsClosed_ThrowsConflictException(
        CourseStatus courseStatus,
        ProgramStatus programStatus,
        string expectedMessage)
    {
        var targetClass = BuildClass();
        targetClass.Course = new Course
        {
            Status = courseStatus,
            Program = new Helix.Domain.Entities.Program { Status = programStatus }
        };
        ConfigureContext(targetClass);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.Contains(expectedMessage, exception.Message);
        VerifyNoWrite();
    }

    [Fact]
    public async Task Handle_WhenScheduledDeliveryHasStarted_ThrowsConflictException()
    {
        var existingUpcoming = new Session
        {
            Id = 50,
            ClassId = 1,
            MentorId = 50,
            SessionDate = new DateOnly(2026, 9, 7),
            StartTime = new TimeOnly(18, 0),
            EndTime = new TimeOnly(19, 30),
            Status = SessionStatus.Upcoming
        };
        var targetClass = BuildClass(sessions: existingUpcoming);
        ConfigureContext(targetClass, [existingUpcoming]);

        var localStartTimeUtc = new DateTime(2026, 9, 7, 12, 0, 0, DateTimeKind.Utc);
        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler(localStartTimeUtc).Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.Contains("delivery has already started", exception.Message);
        VerifyNoWrite();
    }

    [Theory]
    [InlineData(UserRole.Coordinator, UserStatus.Active)]
    [InlineData(UserRole.Mentor, UserStatus.Inactive)]
    public async Task Handle_WhenAssignedMentorIsNotActiveMentor_ThrowsConflictException(
        UserRole role,
        UserStatus status)
    {
        var targetClass = BuildClass();
        targetClass.Mentor = new User { Id = 50, Role = role, Status = status };
        ConfigureContext(targetClass);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.Contains("mentor is no longer active", exception.Message);
        VerifyNoWrite();
    }

    [Fact]
    public async Task Handle_WhenMentorHasOverlappingRecurringClassSchedule_ThrowsConflictException()
    {
        var targetClass = BuildClass();
        var otherClass = BuildClass();
        otherClass.Id = 2;
        otherClass.Name = "Other class";
        otherClass.StartDate = new DateOnly(2026, 9, 1);
        otherClass.EndDate = new DateOnly(2026, 9, 30);
        otherClass.ScheduleSlots =
        [
            new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(18, 30), new TimeOnly(20, 0))
        ];
        ConfigureContext(targetClass, otherClasses: [otherClass]);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.Contains("overlapping recurring schedule", exception.Message);
        VerifyNoWrite();
    }

    [Fact]
    public async Task Handle_WhenScheduleRebuildWriteHasConcurrencyConflict_ReturnsConflictAfterTransactionRollback()
    {
        var targetClass = BuildClass();
        ConfigureContext(targetClass);
        _context.SetupSequence(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1)
            .ThrowsAsync(new DbUpdateConcurrencyException("A session changed during rebuild."));

        // The transaction failure reaches the handler after the callback fails.
        // Preserve the cause while returning the public concurrency conflict contract.
        var exception = await Assert.ThrowsAsync<ConflictException>(() => CreateHandler().Handle(
            CreateCommand(targetClass), CancellationToken.None));

        Assert.IsType<DbUpdateConcurrencyException>(exception.InnerException);
        Assert.Equal("A session changed during rebuild.", exception.InnerException.Message);
        _context.Verify(item => item.ExecuteClassScheduleAsync(targetClass.Id,
            It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Once);
        _context.Verify(item => item.Sessions.AddRange(It.IsAny<IEnumerable<Session>>()), Times.Once);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Fact]
    public async Task Handle_WithBlankOptionalMeetingDetails_CreatesSessionsWithoutThoseDetails()
    {
        var targetClass = BuildClass();
        var addedSessions = new List<Session>();
        ConfigureContext(targetClass);
        _context.Setup(item => item.Sessions.AddRange(It.IsAny<IEnumerable<Session>>()))
            .Callback<IEnumerable<Session>>(sessions => addedSessions.AddRange(sessions));
        _context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var command = new RebuildSessionsCommand(
            targetClass.Id,
            targetClass.UpdatedAt,
            "  ",
            "\t ",
            ClassSessionPlan.SessionsVersion(targetClass.Sessions));
        var result = await CreateHandler().Handle(command, CancellationToken.None);

        Assert.Equal(2, result.CreatedSessionsCount);
        Assert.All(addedSessions, session =>
        {
            Assert.Null(session.MeetingLink);
            Assert.Null(session.Notes);
        });
    }

    [Fact]
    public async Task Handle_WithMultipleSlotsOnOneDay_CreatesSessionsInStartTimeOrder()
    {
        var targetClass = BuildClass();
        targetClass.StartDate = new DateOnly(2026, 9, 7);
        targetClass.EndDate = new DateOnly(2026, 9, 7);
        targetClass.ScheduleSlots =
        [
            new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(20, 0)),
            new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(17, 0), new TimeOnly(18, 0))
        ];
        var addedSessions = new List<Session>();
        ConfigureContext(targetClass);
        _context.Setup(item => item.Sessions.AddRange(It.IsAny<IEnumerable<Session>>()))
            .Callback<IEnumerable<Session>>(sessions => addedSessions.AddRange(sessions));
        _context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var result = await CreateHandler().Handle(CreateCommand(targetClass), CancellationToken.None);

        Assert.Equal(2, result.CreatedSessionsCount);
        Assert.Collection(
            addedSessions,
            session => Assert.Equal(new TimeOnly(17, 0), session.StartTime),
            session => Assert.Equal(new TimeOnly(19, 0), session.StartTime));
        Assert.All(addedSessions, session => Assert.Equal(new DateOnly(2026, 9, 7), session.SessionDate));
    }

    private RebuildSessionsCommandHandler CreateHandler()
    {
        AcademicTestData.Prepare(_context);
        return new(_context.Object, AcademicTestData.Clock);
    }

    private RebuildSessionsCommandHandler CreateHandler(DateTime utcNow)
    {
        AcademicTestData.Prepare(_context);
        var clock = Mock.Of<IDateTimeService>(service => service.UtcNow == utcNow);
        return new(_context.Object, clock);
    }

    private static RebuildSessionsCommand CreateCommand(Class targetClass) =>
        new(targetClass.Id, targetClass.UpdatedAt, null, null, ClassSessionPlan.SessionsVersion(targetClass.Sessions));

    private static Class BuildClass(
        DateTimeOffset? updatedAt = null,
        ClassStatus status = ClassStatus.Upcoming,
        params Session[] sessions)
    {
        var targetClass = new Class
        {
            Id = 1,
            Name = "Class 1",
            MentorId = 50,
            Status = status,
            StartDate = new DateOnly(2026, 9, 7),
            EndDate = new DateOnly(2026, 9, 13),
            UpdatedAt = updatedAt ?? new DateTimeOffset(2026, 9, 1, 8, 0, 0, TimeSpan.Zero),
            ScheduleSlots =
            [
                new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 30)),
                new ClassScheduleSlot(DayOfWeek.Wednesday, new TimeOnly(19, 0), new TimeOnly(20, 30))
            ],
            Sessions = sessions.ToList()
        };

        return targetClass;
    }

    private void ConfigureContext(
        Class targetClass,
        IReadOnlyCollection<Session>? sessions = null,
        IReadOnlyCollection<AttendanceRecord>? attendanceRecords = null,
        IReadOnlyCollection<Class>? otherClasses = null)
    {
        var classes = new[] { targetClass }.Concat(otherClasses ?? []).ToList();
        AcademicTestData.ConfigureScheduleLock(_context);
        _context.SetupGet(item => item.Classes)
            .Returns(classes.BuildMockDbSet().Object);
        _context.SetupGet(item => item.Sessions)
            .Returns((sessions ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.SetupGet(item => item.AttendanceRecords)
            .Returns((attendanceRecords ?? []).AsQueryable().BuildMockDbSet().Object);
        ConfigureTransaction();
    }

    private void ConfigureTransaction()
    {
        _context.Setup(item => item.ExecuteInTransactionAsync(
                It.IsAny<Func<CancellationToken, Task>>(),
                It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task>, CancellationToken>(
                (operation, cancellationToken) => operation(cancellationToken));
    }

    private static void AssertReplacement(Session session, DateOnly expectedDate)
    {
        Assert.Equal(1, session.ClassId);
        Assert.Equal(50, session.MentorId);
        Assert.Equal(expectedDate, session.SessionDate);
        Assert.Equal(SessionStatus.Upcoming, session.Status);
        Assert.Equal("https://meet.example.com/class-1", session.MeetingLink);
        Assert.Equal("Rebuilt schedule", session.Notes);
    }

    private void VerifyNoWrite()
    {
        _context.Verify(item => item.Sessions.AddRange(It.IsAny<IEnumerable<Session>>()), Times.Never);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
}
