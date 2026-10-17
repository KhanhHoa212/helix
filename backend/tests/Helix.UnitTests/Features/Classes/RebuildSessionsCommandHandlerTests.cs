using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Commands.RebuildSessions;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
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

    private RebuildSessionsCommandHandler CreateHandler()
    {
        AcademicTestData.Prepare(_context);
        return new(_context.Object, AcademicTestData.Clock);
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
        IReadOnlyCollection<AttendanceRecord>? attendanceRecords = null)
    {
        AcademicTestData.ConfigureScheduleLock(_context);
        _context.SetupGet(item => item.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);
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
