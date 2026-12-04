using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Commands.GenerateSessions;
using Helix.Application.Features.Classes.Commands.RebuildSessions;
using Helix.Application.Features.Classes.Queries.GetClassSchedulePreview;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Classes;

public class GenerateSessionsCommandHandlerTests
{
    [Fact]
    public async Task GenerateEndpoint_SavedPlanBody_DoesNotInventLegacyScheduleFields()
    {
        var mediator = new Mock<MediatR.IMediator>();
        mediator.Setup(m => m.Send(It.IsAny<GenerateSessionsCommand>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((IReadOnlyList<Helix.Application.Features.Classes.DTOs.SessionSummaryDto>)[]);
        var stamp = DateTimeOffset.UtcNow;
        await new Helix.API.Controllers.ClassesController(mediator.Object).GenerateSessions(1,
            new Helix.API.Controllers.GenerateSessionsRequest(ExpectedClassUpdatedAt: stamp), default);
        mediator.Verify(m => m.Send(It.Is<GenerateSessionsCommand>(c => c.DaysOfWeek == null
            && c.Slots == null && c.StartDate == null && c.EndDate == null && c.ExpectedClassUpdatedAt == stamp),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_SavedSchedule_CreatesExpectedDatesAndPreservesTemplate()
    {
        var f = new Fixture();
        var slots = f.Item.ScheduleSlots!.ToList();
        var version = f.Item.UpdatedAt;
        var result = await f.Generate(f.Command() with { MeetingLink = " https://example.test/room ", Notes = " Lesson " });

        Assert.Equal(4, result.Count);
        Assert.Equal(new DateOnly(2026, 12, 7), result[0].SessionDate);
        Assert.Equal(new DateOnly(2026, 12, 10), result[1].SessionDate);
        Assert.Equal(new TimeOnly(18, 0), result[0].StartTime);
        Assert.Equal(new TimeOnly(19, 30), result[1].StartTime);
        Assert.All(f.Created, s => { Assert.Equal(50, s.MentorId); Assert.Equal("https://example.test/room", s.MeetingLink); Assert.Equal("Lesson", s.Notes); });
        Assert.Equal(slots, f.Item.ScheduleSlots);
        Assert.True(f.Item.UpdatedAt > version);
        f.Db.Verify(x => x.ExecuteClassScheduleAsync(1, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData("dates")]
    [InlineData("slots")]
    [InlineData("legacy-time")]
    public async Task Handle_ScheduleOverride_RejectsInsteadOfDivergingFromSavedPlan(string change)
    {
        var f = new Fixture();
        var command = f.Command();
        command = change switch
        {
            "dates" => command with { StartDate = f.Item.StartDate!.Value.AddDays(1) },
            "slots" => command with { Slots = [new(DayOfWeek.Tuesday, new(18, 0), new(19, 0))] },
            _ => command with { DaysOfWeek = [DayOfWeek.Monday], StartTime = new(18, 0), EndTime = new(19, 0) }
        };
        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Generate(command));
        Assert.Contains("saved delivery period", error.Message);
        f.NoWrite();
    }

    [Fact]
    public async Task Handle_WhenTimetableSlotInvalidAndLegacyInputMismatched_ReportsTimetableFirst()
    {
        var f = new Fixture();
        // The school published a catalog that does not contain the class's saved slots...
        f.Db.SetupGet(c => c.TimetableConfigurations).Returns(MockDbSetFactory.Create(new List<TimetableConfiguration>
        {
            new() { Slots = [new TimetableSlot(1, new TimeOnly(7, 0), new TimeOnly(9, 0))] }
        }).Object);
        // ...and an old caller also sends a period that differs from the saved one.
        var command = f.Command() with { StartDate = f.Item.StartDate!.Value.AddDays(1) };

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Generate(command));

        // The timetable check has always run before the legacy-input check.
        Assert.Contains("school-wide configuration", error.Message);
        Assert.DoesNotContain("saved delivery period", error.Message);
        f.NoWrite();
    }

    [Fact]
    public async Task Handle_MatchingLegacySlots_StillUsesTheSavedSchedule()
    {
        var f = new Fixture();
        var result = await f.Generate(f.Command() with { StartDate = f.Item.StartDate, EndDate = f.Item.EndDate,
            Slots = f.Item.ScheduleSlots!.Select(s => new Helix.Application.Features.Classes.DTOs.ClassScheduleSlotDto(s.DayOfWeek, s.StartTime, s.EndTime)).ToList() });
        Assert.Equal(4, result.Count);
    }

    [Theory]
    [InlineData("missing-dates")]
    [InlineData("missing-slots")]
    [InlineData("no-occurrence")]
    [InlineData("stale")]
    [InlineData("no-mentor")]
    [InlineData("inactive-mentor")]
    [InlineData("past-plan")]
    [InlineData("closed-program")]
    [InlineData("archived-course")]
    public async Task Handle_InvalidSavedPlan_RejectsWithoutWriting(string change)
    {
        var f = new Fixture();
        var command = f.Command();
        switch (change)
        {
            case "missing-dates": f.Item.StartDate = null; break;
            case "missing-slots": f.Item.ScheduleSlots = []; break;
            case "no-occurrence": f.Item.StartDate = new(2026, 12, 8); f.Item.EndDate = new(2026, 12, 8); break;
            case "stale": command = command with { ExpectedClassUpdatedAt = command.ExpectedClassUpdatedAt.AddMinutes(-1) }; break;
            case "no-mentor": f.Item.MentorId = null; break;
            case "inactive-mentor": f.Item.Mentor!.Status = UserStatus.Inactive; break;
            case "past-plan": f.Item.StartDate = new(2026, 1, 1); f.Item.EndDate = new(2026, 1, 5); break;
            case "closed-program": f.Item.Course.Program.Status = ProgramStatus.Completed; break;
            case "archived-course": f.Item.Course.Status = CourseStatus.Archived; break;
        }
        await Assert.ThrowsAsync<ConflictException>(() => f.Generate(command));
        f.NoWrite();
    }

    [Fact]
    public async Task Handle_MissingClass_IsNotFound()
    {
        var f = new Fixture(); f.Classes.Clear();
        await Assert.ThrowsAsync<NotFoundException>(() => f.Generate(f.Command()));
        f.NoWrite();
    }

    [Fact]
    public async Task Handle_ConflictingMentorSession_IsRejected()
    {
        var f = new Fixture();
        f.Sessions.Add(new Session { Id = 91, ClassId = 2, Class = f.Item, MentorId = 50,
            SessionDate = new(2026, 12, 7), StartTime = new(18, 30), EndTime = new(20, 0) });
        await Assert.ThrowsAsync<ConflictException>(() => f.Generate(f.Command()));
        f.NoWrite();
    }

    [Fact]
    public async Task Handle_DuplicateRequest_UsesAdvancedVersionAndDoesNotGenerateTwice()
    {
        var f = new Fixture(); var command = f.Command();
        await f.Generate(command);
        await Assert.ThrowsAsync<ConflictException>(() => f.Generate(command));
        Assert.Equal(4, f.Created.Count);
        f.Db.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData("version")]
    [InlineData("started")]
    [InlineData("mentor")]
    public async Task Handle_ChangedWhileWaitingForScheduleLock_RechecksLatestState(string change)
    {
        var f = new Fixture(); var command = f.Command();
        f.OnLocked = () =>
        {
            if (change == "version") f.Item.UpdatedAt = f.Item.UpdatedAt.AddMinutes(1);
            if (change == "started") f.Item.Status = ClassStatus.InProgress;
            if (change == "mentor") f.Item.Mentor!.Status = UserStatus.Inactive;
        };
        await Assert.ThrowsAsync<ConflictException>(() => f.Generate(command));
        f.NoWrite();
    }

    [Theory]
    [InlineData("material")]
    [InlineData("draft-assignment")]
    public async Task Rebuild_ContentAppearsAfterPreview_BlocksWithoutCancellingAnything(string kind)
    {
        var f = new Fixture(); f.AddExisting();
        var preview = await f.Preview();
        Assert.True(preview.CanRebuild);
        f.OnLocked = () =>
        {
            if (kind == "material") f.Materials.Add(new SessionMaterial { SessionId = 10, MaterialId = 7 });
            else f.Assignments.Add(new Assignment { SessionId = 10, ClassId = 1, Status = AssignmentStatus.Draft });
        };
        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Rebuild(preview.ExpectedClassUpdatedAt));
        Assert.Contains("Rebuild is blocked", error.Message);
        Assert.Equal(SessionStatus.Upcoming, f.Item.Sessions.Single().Status);
        f.NoWrite();
    }

    [Fact]
    public async Task Rebuild_ContentOnAlreadyCancelledSessions_DoesNotBlockUnrelatedReplacement()
    {
        var f = new Fixture(); f.AddExisting();
        f.Item.Sessions.First().Status = SessionStatus.Cancelled;
        f.Assignments.Add(new Assignment { SessionId = 10, ClassId = 1 });
        var result = await f.Rebuild(f.Item.UpdatedAt);
        Assert.Equal(0, result.DeletedSessionsCount);
        Assert.Equal(4, result.CreatedSessionsCount);
    }

    [Fact]
    public async Task Preview_LinkedContent_ReturnsCountsAndBlockedReasonWithoutWriting()
    {
        var f = new Fixture(); f.AddExisting();
        f.Materials.Add(new SessionMaterial { SessionId = 10 });
        f.Assignments.Add(new Assignment { SessionId = 10, ClassId = 1 });
        var preview = await f.Preview();
        Assert.False(preview.CanRebuild);
        Assert.Equal(1, preview.ReplacedSessionsCount);
        Assert.Equal(4, preview.PlannedSessionsCount);
        Assert.Equal(1, preview.LinkedMaterialsCount);
        Assert.Equal(1, preview.LinkedAssignmentsCount);
        Assert.NotNull(preview.BlockedReason);
        f.NoWrite();
    }

    [Fact]
    public async Task Preview_MentorCannotReadBulkPlan()
    {
        var f = new Fixture(); f.Actor.Role = UserRole.Mentor;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Preview());
    }

    [Fact]
    public async Task Rebuild_SessionAddedAfterPreview_RejectsBeforeCancellingOldSessions()
    {
        var f = new Fixture(); f.AddExisting();
        var preview = await f.Preview();
        f.AddExisting();
        var error = await Assert.ThrowsAsync<ConflictException>(() => new RebuildSessionsCommandHandler(f.Db.Object,
            Mock.Of<IDateTimeService>(c => c.UtcNow == Fixture.Now)).Handle(
                new(1, preview.ExpectedClassUpdatedAt, null, null, preview.ExpectedSessionsVersion), default));
        Assert.Contains("Sessions changed", error.Message);
        Assert.All(f.Item.Sessions, s => Assert.Equal(SessionStatus.Upcoming, s.Status));
        f.NoWrite();
    }

    private sealed class Fixture
    {
        public static readonly DateTime Now = new(2026, 10, 17, 3, 0, 0, DateTimeKind.Utc);
        public Mock<IApplicationDbContext> Db { get; } = Helix.UnitTests.TestSupport.MockDbSetFactory.CreateContext();
        public List<Class> Classes { get; } = [];
        public List<Session> Sessions { get; } = [];
        public List<Session> Created { get; } = [];
        public List<SessionMaterial> Materials { get; } = [];
        public List<Assignment> Assignments { get; } = [];
        public User Actor { get; } = new() { Id = 99, Role = UserRole.Coordinator, Status = UserStatus.Active };
        public Class Item { get; } = new() { Id = 1, MentorId = 50, Status = ClassStatus.Upcoming,
            Mentor = new User { Id = 50, Role = UserRole.Mentor, Status = UserStatus.Active },
            Course = new Course { Status = CourseStatus.Active, Program = new Helix.Domain.Entities.Program { Status = ProgramStatus.Draft } },
            StartDate = new(2026, 12, 7), EndDate = new(2026, 12, 20), UpdatedAt = new(2026, 10, 1, 0, 0, 0, TimeSpan.Zero),
            ScheduleSlots = [new(DayOfWeek.Monday, new(18, 0), new(19, 30)), new(DayOfWeek.Thursday, new(19, 30), new(21, 0))] };
        public Action? OnLocked { get; set; }
        private readonly IDateTimeService _clock = Mock.Of<IDateTimeService>(c => c.UtcNow == Now);
        private readonly Mock<ICurrentUserService> _current = new();
        public Fixture()
        {
            Item.Course.Program.StartDate = new(2026, 1, 1);
            Item.Course.Program.EndDate = new(2027, 12, 31);
            Classes.Add(Item);
            Db.SetupGet(c => c.Classes).Returns(MockDbSetFactory.Create(Classes).Object);
            Db.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create(Sessions).Object);
            Db.SetupGet(c => c.SessionMaterials).Returns(MockDbSetFactory.Create(Materials).Object);
            Db.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(Assignments).Object);
            Db.SetupGet(c => c.AttendanceRecords).Returns(MockDbSetFactory.Create(new List<AttendanceRecord>()).Object);
            Db.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create<User>([Actor]).Object);
            Db.Setup(c => c.ExecuteClassScheduleAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns<long, Func<CancellationToken, Task>, CancellationToken>((id, operation, token) => { OnLocked?.Invoke(); return operation(token); });
            Db.Setup(c => c.Sessions.AddRange(It.IsAny<IEnumerable<Session>>())).Callback<IEnumerable<Session>>(sessions =>
            { var rows = sessions.ToList(); Created.AddRange(rows); Sessions.AddRange(rows); foreach (var s in rows) Item.Sessions.Add(s); });
            Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            _current.SetupGet(c => c.IsAuthenticated).Returns(true);
            _current.SetupGet(c => c.UserId).Returns("99");
        }
        public void AddExisting()
        {
            var s = new Session { Id = 10 + Sessions.Count, ClassId = 1, Class = Item, MentorId = 50,
                SessionDate = new(2026, 12, 8), StartTime = new(18, 0), EndTime = new(19, 0), Status = SessionStatus.Upcoming };
            Item.Sessions.Add(s); Sessions.Add(s);
        }
        public GenerateSessionsCommand Command() => new(1, ExpectedClassUpdatedAt: Item.UpdatedAt);
        public Task<IReadOnlyList<Helix.Application.Features.Classes.DTOs.SessionSummaryDto>> Generate(GenerateSessionsCommand command) =>
            new GenerateSessionsCommandHandler(Db.Object, _clock).Handle(command, default);
        public Task<Helix.Application.Features.Classes.DTOs.RebuildSessionsResult> Rebuild(DateTimeOffset version) =>
            new RebuildSessionsCommandHandler(Db.Object, _clock).Handle(new(1, version, null, null, ClassSessionPlan.SessionsVersion(Item.Sessions)), default);
        public Task<Helix.Application.Features.Classes.DTOs.ClassSchedulePreviewDto> Preview() =>
            new GetClassSchedulePreviewQueryHandler(Db.Object, _clock, _current.Object).Handle(new(1), default);
        public void NoWrite() => Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
}
