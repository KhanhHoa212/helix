using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Commands.AssignMentor;
using Helix.Application.Features.Classes.Commands.GenerateSessions;
using Helix.Application.Features.Classes.Commands.RebuildSessions;
using Helix.Application.Features.Classes.Commands.UpdateClass;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Application.Features.Classes.Queries.GetClassDetail;
using Helix.Application.Features.Programs.Commands.UpdateProgram;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

using Program = Helix.Domain.Entities.Program;

public class AcademicDeliveryGuardTests
{
    private static readonly DateTime Now = new(2026, 10, 6, 12, 0, 0, DateTimeKind.Utc); // Tuesday 19:00 Vietnam
    private readonly IDateTimeService _clock = Mock.Of<IDateTimeService>(c => c.UtcNow == Now);

    private static Class CreateClass(ProgramStatus status = ProgramStatus.Active) => new()
    {
        Id = 1,
        Name = "Class",
        Status = ClassStatus.Upcoming,
        Capacity = 30,
        Course = new Course { Id = 2, Program = new Program { Id = 3, Status = status } },
        MentorId = 4,
        Mentor = new User { Id = 4, Role = UserRole.Mentor, Status = UserStatus.Active },
        StartDate = new(2026, 10, 1),
        EndDate = new(2026, 12, 31),
        ScheduleSlots = [new(DayOfWeek.Tuesday, new(19, 0), new(20, 0))]
    };

    private static Session FirstSession(int minute, SessionStatus status = SessionStatus.Upcoming) => new()
    {
        Id = 10,
        ClassId = 1,
        MentorId = 4,
        SessionDate = new(2026, 10, 6),
        StartTime = new(19, minute),
        EndTime = new(20, 30),
        Status = status
    };

    private static Mock<IApplicationDbContext> Context(Class target)
    {
        var mock = new Mock<IApplicationDbContext>();
        mock.SetupGet(c => c.Classes).Returns(new List<Class> { target }.BuildMockDbSet().Object);
        mock.SetupGet(c => c.Sessions).Returns(target.Sessions.ToList().BuildMockDbSet().Object);
        mock.SetupGet(c => c.AttendanceRecords).Returns(new List<AttendanceRecord>().BuildMockDbSet().Object);
        mock.SetupGet(c => c.Enrollments).Returns(new List<Enrollment>().BuildMockDbSet().Object);
        AcademicTestData.ConfigureScheduleLock(mock);
        return mock;
    }

    [Theory]
    [InlineData(0, SessionStatus.Upcoming, true)]
    [InlineData(1, SessionStatus.Upcoming, false)]
    [InlineData(0, SessionStatus.Cancelled, false)]
    [InlineData(1, SessionStatus.Done, true)]
    public void HasDeliveryStarted_UsesFirstNonCancelledStartInVietnam(int minute, SessionStatus status, bool expected)
    {
        var target = CreateClass();
        target.Sessions.Add(FirstSession(minute, status));
        Assert.Equal(expected, AcademicDeliveryPolicy.HasDeliveryStarted(target, Now));
    }

    [Theory]
    [InlineData("generate")]
    [InlineData("rebuild")]
    [InlineData("update-mentor")]
    public async Task Handle_AtFirstSessionStart_RejectsBulkDeliveryChanges(string operation)
    {
        var target = CreateClass();
        target.Sessions.Add(FirstSession(0));
        var mock = Context(target);
        Func<Task> act = operation switch
        {
            "generate" => async () => { await new GenerateSessionsCommandHandler(mock.Object, _clock).Handle(new(1, target.StartDate!.Value, target.EndDate!.Value, [], Slots: [new ClassScheduleSlotDto(DayOfWeek.Tuesday, new(19, 0), new(20, 0))]), default); }
            ,
            "rebuild" => async () => { await new RebuildSessionsCommandHandler(mock.Object, _clock).Handle(new(1, target.UpdatedAt, null, null), default); }
            ,
            _ => async () => { await new UpdateClassCommandHandler(mock.Object, _clock).Handle(new(1, target.Name, 30, target.Status, target.StartDate, target.EndDate, null, 5), default); }
        };
        var exception = await Assert.ThrowsAsync<ConflictException>(act);
        Assert.Contains("delivery has already started", exception.Message);
        Assert.Equal(4, target.MentorId);
        Assert.Equal(SessionStatus.Upcoming, target.Sessions.Single().Status);
        mock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(ClassStatus.Upcoming, false, false)]
    [InlineData(ClassStatus.Upcoming, true, true)]
    [InlineData(ClassStatus.InProgress, false, true)]
    [InlineData(ClassStatus.Completed, false, true)]
    public void HasDeliveryStarted_StatusAndAttendancePreserveHistory(ClassStatus status, bool attendance, bool expected)
    {
        var target = CreateClass();
        target.Status = status;
        var session = FirstSession(1, SessionStatus.Cancelled);
        if (attendance) session.AttendanceRecords.Add(new AttendanceRecord());
        target.Sessions.Add(session);
        Assert.Equal(expected, AcademicDeliveryPolicy.HasDeliveryStarted(target, Now));
    }

    [Theory]
    [InlineData(ProgramStatus.Active, 1, true)]
    [InlineData(ProgramStatus.Draft, 1, true)]
    [InlineData(ProgramStatus.Completed, 1, false)]
    [InlineData(ProgramStatus.Archived, 1, false)]
    [InlineData(ProgramStatus.Active, 0, false)]
    public async Task GetClassDetail_ProjectsAuthoritativeDeliveryPermissions(ProgramStatus status, int minute, bool canConfigure)
    {
        var target = CreateClass(status);
        target.Sessions.Add(FirstSession(minute));
        var mock = Context(target);
        var result = await new GetClassDetailQueryHandler(mock.Object, _clock, Helix.UnitTests.TestSupport.ClassReadTestActor.Configure(mock)).Handle(new(1), default);
        Assert.Equal(status, result.ProgramStatus);
        // Reassigning the mentor stays open after delivery starts; only a closed program blocks it.
        Assert.Equal(status is ProgramStatus.Active or ProgramStatus.Draft, result.CanReassignMentor);
        Assert.False(result.CanGenerateSessions); // Existing timetable must use replacement, not append generation.
        Assert.Equal(canConfigure, result.CanRebuildSessions);
        Assert.Equal(minute == 0, result.HasDeliveryStarted);
    }

    [Theory]
    [InlineData(ProgramStatus.Draft, false)]
    [InlineData(ProgramStatus.Active, true)]
    [InlineData(ProgramStatus.Completed, false)]
    [InlineData(ProgramStatus.Archived, false)]
    public void MentorReservation_OnlyActiveProgramReservesRecurringSlots(ProgramStatus otherStatus, bool conflicts)
    {
        var target = CreateClass();
        var other = CreateClass(otherStatus);
        other.Id = 20;
        var reason = MentorScheduleConflictChecker.FindReason(target, [other], []);
        Assert.Equal(conflicts, reason is not null);
    }

    [Fact]
    public void MentorReservation_DraftDatedSessionStillConflictsWithActiveReservation()
    {
        var target = CreateClass(ProgramStatus.Draft);
        target.Sessions.Add(FirstSession(0));
        Assert.NotNull(MentorScheduleConflictChecker.FindReason(target, [CreateClass()], []));
    }

    [Fact]
    public void MentorReservation_DraftRecurringConfigurationDoesNotBlockButDatedSessionDoes()
    {
        var target = CreateClass(ProgramStatus.Draft);
        Assert.Null(MentorScheduleConflictChecker.FindReason(target, [CreateClass()], []));
        target.Sessions.Add(FirstSession(0));
        Assert.NotNull(MentorScheduleConflictChecker.FindReason(target, [], [FirstSession(0)]));
    }

    [Fact]
    public async Task GenerateSessions_DraftProgram_RespectsActiveRecurringReservation()
    {
        var target = CreateClass(ProgramStatus.Draft);
        var other = CreateClass();
        other.Id = 20;
        other.ScheduleSlots = [new(DayOfWeek.Thursday, new(19, 0), new(20, 0))];
        var mock = Context(target);
        mock.SetupGet(c => c.Classes).Returns(new List<Class> { target, other }.BuildMockDbSet().Object);
        target.StartDate = new(2026, 10, 7);
        target.EndDate = new(2026, 10, 8);
        target.ScheduleSlots = [new(DayOfWeek.Thursday, new(19, 0), new(20, 0))];
        var command = new GenerateSessionsCommand(1, new(2026, 10, 7), new(2026, 10, 8), [],
            Slots: [new ClassScheduleSlotDto(DayOfWeek.Thursday, new(19, 0), new(20, 0))], ExpectedClassUpdatedAt: target.UpdatedAt);
        var error = await Assert.ThrowsAsync<ConflictException>(() => new GenerateSessionsCommandHandler(mock.Object, _clock).Handle(command, default));
        Assert.Contains("recurring schedule", error.Message);
        mock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task ActivateProgram_WithConflictingPreparedClasses_RejectsWithoutChangingStatus()
    {
        var first = CreateClass(ProgramStatus.Draft);
        var second = CreateClass(ProgramStatus.Draft);
        second.Id = 20;
        var program = first.Course.Program;
        first.Course.Classes = [first, second];
        program.Courses = [first.Course];
        var mock = Context(first);
        mock.SetupGet(c => c.Programs).Returns(new List<Program> { program }.BuildMockDbSet().Object);
        await Assert.ThrowsAsync<ConflictException>(() => new UpdateProgramCommandHandler(mock.Object, _clock)
            .Handle(new(program.Id, "Program", null, ProgramStatus.Active, null, null, null), default));
        Assert.Equal(ProgramStatus.Draft, program.Status);
        mock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task AssignMentor_AfterDeliveryStarted_MovesOnlyUpcomingSessionsToNewMentor()
    {
        // Arrange: one delivered session and one future session, class already running.
        var target = CreateClass();
        target.Status = ClassStatus.InProgress;
        var delivered = FirstSession(0, SessionStatus.Done);
        var future = FirstSession(0);
        future.Id = 11;
        future.SessionDate = new(2026, 10, 13);
        target.Sessions.Add(delivered);
        target.Sessions.Add(future);
        var mock = Context(target);
        mock.SetupGet(c => c.Users).Returns(new List<User>
        {
            new() { Id = 5, FullName = "New mentor", Role = UserRole.Mentor, Status = UserStatus.Active },
        }.BuildMockDbSet().Object);
        var handler = new AssignMentorToClassCommandHandler(mock.Object, Mock.Of<IAppNotificationPublisher>(), _clock);

        // Act
        await handler.Handle(new(1, 5), default);

        // Assert
        Assert.Equal(5, target.MentorId);
        Assert.Equal(4, delivered.MentorId);
        Assert.Equal(5, future.MentorId);
        mock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task AssignMentor_WhenClassCompleted_ThrowsConflict()
    {
        var target = CreateClass();
        target.Status = ClassStatus.Completed;
        var mock = Context(target);
        var handler = new AssignMentorToClassCommandHandler(mock.Object, Mock.Of<IAppNotificationPublisher>(), _clock);

        var exception = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(new(1, 5), default));

        Assert.Contains("completed class", exception.Message);
        Assert.Equal(4, target.MentorId);
    }
}
