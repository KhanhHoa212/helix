using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.Commands.UpdateSessionSchedule;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Sessions;

public class SessionScheduleReportCoverageTests
{
    [Theory]
    [InlineData("missing-session")]
    [InlineData("wrong-role")]
    [InlineData("done-session")]
    [InlineData("cancelled-session")]
    [InlineData("stale-version")]
    [InlineData("before-period")]
    [InlineData("after-period")]
    [InlineData("archived-class")]
    [InlineData("archived-course")]
    [InlineData("completed-program")]
    [InlineData("inactive-mentor")]
    [InlineData("class-overlap")]
    [InlineData("mentor-overlap")]
    [InlineData("recurring-overlap")]
    public async Task UpdateSchedule_InvalidState_RejectsWithoutMutatingSession(string state)
    {
        var f = new Fixture();
        var command = f.Command();
        switch (state)
        {
            case "missing-session": f.Sessions.Clear(); break;
            case "wrong-role": f.Actor.Role = UserRole.Mentor; break;
            case "done-session": f.Session.Status = SessionStatus.Done; break;
            case "cancelled-session": f.Session.Status = SessionStatus.Cancelled; break;
            case "stale-version": command = command with { ExpectedUpdatedAt = Fixture.Version.AddMinutes(-1) }; break;
            case "before-period": command = command with { SessionDate = new(2026, 9, 30) }; break;
            case "after-period": command = command with { SessionDate = new(2027, 1, 1) }; break;
            case "archived-class": f.Class.Status = ClassStatus.Archived; break;
            case "archived-course": f.Class.Course.Status = CourseStatus.Archived; break;
            case "completed-program": f.Class.Course.Program.Status = ProgramStatus.Completed; break;
            case "inactive-mentor": f.Mentor.Status = UserStatus.Inactive; break;
            case "class-overlap": f.AddOtherSession(classId: 5, mentorId: 99); break;
            case "mentor-overlap": f.AddOtherSession(classId: 99, mentorId: 2); break;
            case "recurring-overlap":
                f.Classes.Add(new Class
                {
                    Id = 99, MentorId = 2, Status = ClassStatus.Upcoming,
                    Course = new Course { Status = CourseStatus.Active, Program = new Helix.Domain.Entities.Program { Status = ProgramStatus.Active } },
                    StartDate = new(2026, 10, 1), EndDate = new(2026, 12, 31),
                    ScheduleSlots = [new(DayOfWeek.Wednesday, new(19, 0), new(20, 0))]
                });
                break;
        }

        var error = await Record.ExceptionAsync(() => f.Handle(command));

        if (state == "missing-session") Assert.IsType<NotFoundException>(error);
        else if (state == "wrong-role") Assert.IsType<ForbiddenAccessException>(error);
        else Assert.IsType<ConflictException>(error);
        Assert.Equal(new DateOnly(2026, 10, 6), f.Session.SessionDate);
        Assert.Equal(new TimeOnly(18, 0), f.Session.StartTime);
        Assert.Equal("https://old.example.com", f.Session.MeetingLink);
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(10, 1)]
    [InlineData(12, 31)]
    public async Task UpdateSchedule_ClassDateBoundary_AcceptsInclusiveEndpoint(int month, int day)
    {
        var f = new Fixture();
        var command = f.Command() with { SessionDate = new(2026, month, day) };
        var result = await f.Handle(command);
        Assert.Equal(command.SessionDate, result.SessionDate);
        Assert.Equal(command.StartTime, f.Session.StartTime);
        f.SavedOnce();
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task UpdateSchedule_AdjacentOrCancelledSession_DoesNotConflict(bool cancelled)
    {
        var f = new Fixture();
        f.AddOtherSession(5, 2, cancelled ? SessionStatus.Cancelled : SessionStatus.Upcoming,
            cancelled ? new TimeOnly(19, 0) : new TimeOnly(20, 0));
        var result = await f.Handle(f.Command());
        Assert.Equal(new TimeOnly(19, 0), result.StartTime);
        f.SavedOnce();
    }

    [Fact]
    public async Task UpdateSchedule_SubstituteMentorAndBlankLink_UpdatesAndClearsLink()
    {
        var f = new Fixture();
        f.Users.Add(new User { Id = 7, Role = UserRole.Mentor, Status = UserStatus.Active, FullName = "Substitute" });
        var result = await f.Handle(f.Command() with { MentorId = 7, MeetingLink = " " });
        Assert.Equal(7, f.Session.MentorId);
        Assert.Equal("Substitute", result.MentorName);
        Assert.Null(f.Session.MeetingLink);
        Assert.Null(result.MeetingLink);
        f.SavedOnce();
    }

    [Fact]
    public async Task UpdateSchedule_ConcurrentSave_MapsToConflictException()
    {
        var f = new Fixture();
        var failure = new DbUpdateConcurrencyException("Injected concurrent write");
        f.Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(failure);
        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handle(f.Command()));
        Assert.Same(failure, error.InnerException);
    }

    [Theory]
    [InlineData("valid", true)]
    [InlineData("session-id", false)]
    [InlineData("mentor-id", false)]
    [InlineData("date", false)]
    [InlineData("zero-duration", false)]
    [InlineData("version", false)]
    [InlineData("http-link", true)]
    [InlineData("ftp-link", false)]
    [InlineData("link-500", true)]
    [InlineData("link-501", false)]
    public void Validate_ScheduleInput_ReturnsExpectedValidity(string state, bool expected)
    {
        var command = new Fixture().Command();
        command = state switch
        {
            "session-id" => command with { SessionId = 0 },
            "mentor-id" => command with { MentorId = 0 },
            "date" => command with { SessionDate = default },
            "zero-duration" => command with { EndTime = command.StartTime },
            "version" => command with { ExpectedUpdatedAt = default },
            "http-link" => command with { MeetingLink = "http://meet.example.com" },
            "ftp-link" => command with { MeetingLink = "ftp://meet.example.com" },
            "link-500" => command with { MeetingLink = "https://example.com/" + new string('a', 480) },
            "link-501" => command with { MeetingLink = "https://example.com/" + new string('a', 481) },
            _ => command
        };
        var result = new UpdateSessionScheduleCommandValidator().Validate(command);
        Assert.Equal(expected, result.IsValid);
    }

    [Theory]
    [InlineData(-1, true)]
    [InlineData(0, false)]
    [InlineData(1, false)]
    public async Task UpdateSchedule_OriginalSessionStartBoundary_CannotMoveStartedSessionIntoFuture(int seconds, bool allowed)
    {
        var f = new Fixture();
        var now = new DateTime(2026, 10, 6, 11, 0, 0, DateTimeKind.Utc).AddSeconds(seconds);
        if (allowed)
        {
            f.Session.Title = "Prepared lesson";
            f.Session.Assignments.Add(new Assignment { Id = 8, SessionId = 6 });
            await f.Handle(f.Command(), now);
            Assert.Equal("Prepared lesson", f.Session.Title);
            Assert.Equal(8, Assert.Single(f.Session.Assignments).Id);
            Assert.Equal(6, f.Session.Id);
        }
        else
        {
            await Assert.ThrowsAsync<ConflictException>(() => f.Handle(f.Command(), now));
            f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }
    }

    [Fact]
    public async Task UpdateSchedule_FutureSessionWithAttendance_RejectsWithoutLosingEvidence()
    {
        var f = new Fixture();
        f.Db.SetupGet(d => d.AttendanceRecords).Returns(MockDbSetFactory.Create<AttendanceRecord>([new() { SessionId = 6 }]).Object);
        await Assert.ThrowsAsync<ConflictException>(() => f.Handle(f.Command()));
        Assert.Equal(new DateOnly(2026, 10, 6), f.Session.SessionDate);
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task UpdateSchedule_BackdatedTarget_RejectsWhilePreservingOriginalSession()
    {
        var f = new Fixture();
        await Assert.ThrowsAsync<ConflictException>(() => f.Handle(f.Command() with { SessionDate = new(2026, 10, 1) },
            new DateTime(2026, 10, 5, 0, 0, 0, DateTimeKind.Utc)));
        Assert.Equal(new DateOnly(2026, 10, 6), f.Session.SessionDate);
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private sealed class Fixture
    {
        public static readonly DateTimeOffset Version = new(2026, 10, 1, 0, 0, 0, TimeSpan.Zero);
        public Mock<IApplicationDbContext> Db { get; } = Helix.UnitTests.TestSupport.MockDbSetFactory.CreateContext();
        public User Actor { get; } = new() { Id = 1, Role = UserRole.Coordinator, Status = UserStatus.Active };
        public User Mentor { get; } = new() { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active, FullName = "Mentor" };
        public List<User> Users { get; } = [];
        public List<Class> Classes { get; } = [];
        public List<Session> Sessions { get; } = [];
        public Class Class { get; } = new()
        {
            Id = 5, Name = "Class A", Status = ClassStatus.Upcoming,
            StartDate = new(2026, 10, 1), EndDate = new(2026, 12, 31),
            Course = new Course { Status = CourseStatus.Active, Program = new Helix.Domain.Entities.Program { Status = ProgramStatus.Active } }
        };
        public Session Session { get; }
        private readonly Mock<ICurrentUserService> _current = new();

        public Fixture()
        {
            Users.AddRange([Actor, Mentor]);
            Classes.Add(Class);
            Session = new Session
            {
                Id = 6, ClassId = 5, Class = Class, MentorId = 2, Mentor = Mentor,
                Status = SessionStatus.Upcoming, SessionDate = new(2026, 10, 6),
                StartTime = new(18, 0), EndTime = new(19, 0), MeetingLink = "https://old.example.com", UpdatedAt = Version
            };
            Sessions.Add(Session);
            Db.SetupGet(d => d.Users).Returns(MockDbSetFactory.Create(Users).Object);
            Db.SetupGet(d => d.Classes).Returns(MockDbSetFactory.Create(Classes).Object);
            Db.SetupGet(d => d.Sessions).Returns(MockDbSetFactory.Create(Sessions).Object);
            Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            _current.SetupGet(c => c.IsAuthenticated).Returns(true);
            _current.SetupGet(c => c.UserId).Returns("1");
        }

        public UpdateSessionScheduleCommand Command() => new(6, 2, new(2026, 10, 7), new(19, 0), new(20, 0), "https://meet.example.com", Version);
        public Task<Helix.Application.Features.Sessions.DTOs.SessionDto> Handle(UpdateSessionScheduleCommand command, DateTime? now = null)
        {
            Helix.UnitTests.Features.Classes.AcademicTestData.Prepare(Db);
            var clock = now.HasValue ? Mock.Of<IDateTimeService>(c => c.UtcNow == now.Value) : Helix.UnitTests.Features.Classes.AcademicTestData.Clock;
            return new UpdateSessionScheduleCommandHandler(Db.Object, _current.Object, clock, Mock.Of<IAppNotificationPublisher>()).Handle(command, CancellationToken.None);
        }
        public void SavedOnce() => Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        public void AddOtherSession(long classId, long mentorId, SessionStatus status = SessionStatus.Upcoming, TimeOnly? start = null)
            => Sessions.Add(new Session { Id = 20, ClassId = classId, MentorId = mentorId, Status = status,
                SessionDate = new(2026, 10, 7), StartTime = start ?? new(19, 30), EndTime = new(21, 0) });
    }
}
