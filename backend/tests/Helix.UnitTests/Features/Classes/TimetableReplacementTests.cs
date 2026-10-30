using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Commands.GenerateSessions;
using Helix.Application.Features.Classes.Commands.RebuildSessions;
using Helix.Application.Features.Classes.Commands.UpdateClass;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Application.Features.Classes.Queries.GetClassSchedulePreview;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

public class TimetableReplacementTests
{
    [Fact]
    public async Task Rebuild_NewPeriodAndPattern_ReplacesCleanSessionsAndKeepsCancelledHistory()
    {
        var f = new Fixture();
        var old = f.AddSession();
        var cancelled = f.AddSession(SessionStatus.Cancelled);
        f.Assignments.Add(new Assignment { SessionId = cancelled.Id, Status = AssignmentStatus.Draft });
        var schedule = new ClassScheduleConfigurationDto(new(2027, 1, 4), new(2027, 1, 10),
            [new(DayOfWeek.Tuesday, new(19, 0), new(20, 0))]);

        var result = await f.Rebuild(schedule);

        Assert.Equal(1, result.DeletedSessionsCount);
        Assert.Equal(1, result.CreatedSessionsCount);
        Assert.Same(old, Assert.Single(f.Deleted));
        Assert.DoesNotContain(cancelled, f.Deleted);
        Assert.Equal(new DateOnly(2027, 1, 5), Assert.Single(f.Added).SessionDate);
        Assert.Equal(schedule.StartDate, f.Item.StartDate);
        Assert.Equal(schedule.EndDate, f.Item.EndDate);
        Assert.Equal(DayOfWeek.Tuesday, Assert.Single(f.Item.ScheduleSlots!).DayOfWeek);
        Assert.Contains("deleted=1", f.Audit.Current!.Details);
        Assert.Single(f.Assignments);
        f.Db.Verify(c => c.ExecuteClassScheduleAsync(1, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData("title")]
    [InlineData("notes")]
    [InlineData("recording")]
    [InlineData("instructor")]
    [InlineData("material")]
    [InlineData("draft-assignment")]
    [InlineData("attendance")]
    public async Task Rebuild_ProtectedSession_RejectsWithoutDeletingOrSaving(string kind)
    {
        var f = new Fixture();
        var session = f.AddSession();
        switch (kind)
        {
            case "title": session.Title = "Prepared lesson"; break;
            case "notes": session.Notes = "Mentor preparation"; break;
            case "recording": session.RecordingLink = "https://recording.example.test"; break;
            case "instructor": session.MentorId = 99; break;
            case "material": f.Materials.Add(new SessionMaterial { SessionId = session.Id }); break;
            case "draft-assignment": f.Assignments.Add(new Assignment { SessionId = session.Id, Status = AssignmentStatus.Draft }); break;
            case "attendance": f.Attendance.Add(new AttendanceRecord { SessionId = session.Id }); break;
        }

        await Assert.ThrowsAsync<ConflictException>(() => f.Rebuild());

        Assert.Empty(f.Deleted);
        Assert.Empty(f.Added);
        Assert.Equal(SessionStatus.Upcoming, session.Status);
        f.NoSave();
    }

    [Fact]
    public async Task Rebuild_IdenticalPlan_PreservesIdsWithoutWrites()
    {
        var f = new Fixture();
        f.AddMatchingTimetable();
        var ids = f.Sessions.Select(s => s.Id).ToList();

        var result = await f.Rebuild();

        Assert.Equal(new RebuildSessionsResult(0, 0), result);
        Assert.Equal(ids, f.Sessions.Select(s => s.Id));
        Assert.Empty(f.Deleted);
        Assert.Empty(f.Added);
        f.NoSave();
        var preview = await f.Preview();
        Assert.False(preview.HasChanges);
        Assert.False(preview.CanRebuild);
    }

    [Fact]
    public async Task Rebuild_PeriodChangesWithoutOccurrenceChanges_PreservesSessionIds()
    {
        var f = new Fixture();
        f.AddMatchingTimetable();
        var schedule = new ClassScheduleConfigurationDto(f.Item.StartDate!.Value,
            f.Item.EndDate!.Value.AddDays(-1), [new(DayOfWeek.Monday, new(18, 0), new(19, 0))]);

        var result = await f.Rebuild(schedule);

        Assert.Equal(new RebuildSessionsResult(0, 0), result);
        Assert.Empty(f.Deleted);
        Assert.Equal(schedule.EndDate, f.Item.EndDate);
        f.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Rebuild_StaleSessionVersion_DoesNotMutateConfiguration()
    {
        var f = new Fixture(); f.AddSession();
        var start = f.Item.StartDate;
        var command = f.Command() with { ExpectedSessionsVersion = new string('0', 64) };
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(command, default));
        Assert.Equal(start, f.Item.StartDate);
        Assert.Empty(f.Deleted);
        f.NoSave();
    }

    [Fact]
    public async Task Preview_ProtectedNotes_ExplainsBlockingSessionWithoutWrites()
    {
        var f = new Fixture(); f.AddSession().Notes = "Prepared lesson";
        var preview = await f.Preview();
        Assert.False(preview.CanRebuild);
        Assert.Contains("08/12/2026", preview.BlockedReason);
        Assert.Empty(f.Deleted);
        f.NoSave();
    }

    [Fact]
    public async Task Generate_ExistingNonOverlappingTimetable_RequiresReplacementInsteadOfAppending()
    {
        var f = new Fixture(); f.AddSession();
        var error = await Assert.ThrowsAsync<ConflictException>(() =>
            new GenerateSessionsCommandHandler(f.Db.Object, f.Clock).Handle(new(1, ExpectedClassUpdatedAt: f.Item.UpdatedAt), default));
        Assert.Contains("timetable already exists", error.Message);
        f.NoSave();
    }

    [Fact]
    public async Task UpdateClass_ExistingTimetable_RequiresAtomicReplacementForConfigurationChanges()
    {
        var f = new Fixture(); f.AddSession();
        await Assert.ThrowsAsync<ConflictException>(() => new UpdateClassCommandHandler(f.Db.Object, f.Clock)
            .Handle(new(1, "Class", 30, ClassStatus.Upcoming, new(2027, 1, 1), new(2027, 1, 31), null, 50), default));
        Assert.Equal(new DateOnly(2026, 12, 7), f.Item.StartDate);
        f.NoSave();
    }

    [Fact]
    public async Task UpdateClass_AfterStarting_AllowsEndDateExtensionButLocksTemplateAndStart()
    {
        var f = new Fixture(); f.Item.Status = ClassStatus.InProgress;
        var command = new UpdateClassCommand(1, "Class", 30, ClassStatus.InProgress,
            f.Item.StartDate, new(2027, 1, 31), null, 50);
        await new UpdateClassCommandHandler(f.Db.Object, f.Clock).Handle(command, default);
        Assert.Equal(new DateOnly(2027, 1, 31), f.Item.EndDate);
        await Assert.ThrowsAsync<ConflictException>(() => new UpdateClassCommandHandler(f.Db.Object, f.Clock)
            .Handle(command with { StartDate = new(2026, 12, 1) }, default));
        await Assert.ThrowsAsync<ConflictException>(() => new UpdateClassCommandHandler(f.Db.Object, f.Clock)
            .Handle(command with { ScheduleSlots = [new(DayOfWeek.Tuesday, new(18, 0), new(19, 0))] }, default));
        await Assert.ThrowsAsync<ConflictException>(() => new UpdateClassCommandHandler(f.Db.Object, f.Clock)
            .Handle(command with { Status = ClassStatus.Upcoming }, default));
    }

    [Fact]
    public void Validate_InvalidProposedPeriodAndSlots_ReturnsErrors()
    {
        var f = new Fixture();
        var invalid = new ClassScheduleConfigurationDto(new(2027, 1, 10), new(2027, 1, 1),
            [new((DayOfWeek)99, new(20, 0), new(19, 0))]);
        Assert.False(new RebuildSessionsCommandValidator().Validate(f.Command() with { Schedule = invalid }).IsValid);
        Assert.False(new GetClassSchedulePreviewQueryValidator().Validate(new GetClassSchedulePreviewQuery(1, invalid)).IsValid);
    }

    [Theory]
    [InlineData("preview")]
    [InlineData("rebuild")]
    [InlineData("generate")]
    [InlineData("create")]
    [InlineData("update")]
    public void Validate_NullScheduleSlot_ReturnsValidationErrorInsteadOfHandlerFailure(string operation)
    {
        List<ClassScheduleSlotDto> slots = [null!];
        var schedule = new ClassScheduleConfigurationDto(new(2027, 1, 1), new(2027, 1, 31), slots);
        var f = new Fixture();
        var valid = operation switch
        {
            "preview" => new GetClassSchedulePreviewQueryValidator().Validate(new GetClassSchedulePreviewQuery(1, schedule)).IsValid,
            "rebuild" => new RebuildSessionsCommandValidator().Validate(f.Command() with { Schedule = schedule }).IsValid,
            "generate" => new GenerateSessionsCommandValidator().Validate(new GenerateSessionsCommand(1, Slots: slots, ExpectedClassUpdatedAt: f.Item.UpdatedAt)).IsValid,
            "create" => new Helix.Application.Features.Classes.Commands.CreateClass.CreateClassCommandValidator()
                .Validate(new Helix.Application.Features.Classes.Commands.CreateClass.CreateClassCommand(1, "Class", ScheduleSlots: slots)).IsValid,
            _ => new UpdateClassCommandValidator().Validate(new UpdateClassCommand(1, "Class", 30, ClassStatus.Upcoming, schedule.StartDate, schedule.EndDate, null, 50, slots)).IsValid
        };
        Assert.False(valid);
    }

    [Fact]
    public void Validate_GeneratedScheduleSummaryExceedsDatabaseColumn_RejectsBeforeSaving()
    {
        var slots = Enumerable.Range(0, 15).Select(hour => new ClassScheduleSlotDto(DayOfWeek.Monday,
            new TimeOnly(hour, 0), new TimeOnly(hour, 30))).ToList();
        var schedule = new ClassScheduleConfigurationDto(new(2027, 1, 1), new(2027, 1, 31), slots);
        Assert.False(new ClassScheduleConfigurationValidator().Validate(schedule).IsValid);
        Assert.False(new UpdateClassCommandValidator().Validate(new UpdateClassCommand(1, "Class", 30,
            ClassStatus.Upcoming, schedule.StartDate, schedule.EndDate, null, 50, slots)).IsValid);
        Assert.False(new Helix.Application.Features.Classes.Commands.CreateClass.CreateClassCommandValidator()
            .Validate(new Helix.Application.Features.Classes.Commands.CreateClass.CreateClassCommand(1, "Class", ScheduleSlots: slots)).IsValid);
    }

    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Db { get; } = new();
        public List<Session> Sessions { get; } = [];
        public List<Session> Added { get; } = [];
        public List<Session> Deleted { get; } = [];
        public List<Assignment> Assignments { get; } = [];
        public List<SessionMaterial> Materials { get; } = [];
        public List<AttendanceRecord> Attendance { get; } = [];
        public IDateTimeService Clock { get; } = Mock.Of<IDateTimeService>(c => c.UtcNow == new DateTime(2026, 10, 1, 0, 0, 0, DateTimeKind.Utc));
        public AuditScope Audit { get; } = new() { Current = new AuditLog() };
        public Class Item { get; } = new()
        {
            Id = 1, Name = "Class", MentorId = 50, Status = ClassStatus.Upcoming, Capacity = 30,
            Mentor = new User { Id = 50, Role = UserRole.Mentor, Status = UserStatus.Active },
            Course = new Course { Status = CourseStatus.Active, Program = new Helix.Domain.Entities.Program { Status = ProgramStatus.Draft } },
            StartDate = new(2026, 12, 7), EndDate = new(2026, 12, 13),
            ScheduleSlots = [new(DayOfWeek.Monday, new(18, 0), new(19, 0))],
            UpdatedAt = new(2026, 10, 1, 0, 0, 0, TimeSpan.Zero)
        };
        private readonly ICurrentUserService _current = Mock.Of<ICurrentUserService>(c => c.IsAuthenticated && c.UserId == "7");
        public Fixture()
        {
            Db.SetupGet(c => c.Classes).Returns(new List<Class> { Item }.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Sessions).Returns(Sessions.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Assignments).Returns(Assignments.BuildMockDbSet().Object);
            Db.SetupGet(c => c.SessionMaterials).Returns(Materials.BuildMockDbSet().Object);
            Db.SetupGet(c => c.AttendanceRecords).Returns(Attendance.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Users).Returns(new List<User> { new() { Id = 7, Role = UserRole.Coordinator, Status = UserStatus.Active } }.BuildMockDbSet().Object);
            AcademicTestData.ConfigureScheduleLock(Db);
            Db.Setup(c => c.Sessions.RemoveRange(It.IsAny<IEnumerable<Session>>())).Callback<IEnumerable<Session>>(rows => Deleted.AddRange(rows));
            Db.Setup(c => c.Sessions.AddRange(It.IsAny<IEnumerable<Session>>())).Callback<IEnumerable<Session>>(rows => Added.AddRange(rows));
            Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }
        public Session AddSession(SessionStatus status = SessionStatus.Upcoming)
        {
            var session = new Session { Id = 10 + Sessions.Count, ClassId = 1, Class = Item, MentorId = 50,
                Status = status, SessionDate = new(2026, 12, 8), StartTime = new(18, 0), EndTime = new(19, 0) };
            Sessions.Add(session); Item.Sessions.Add(session); return session;
        }
        public void AddMatchingTimetable()
        {
            var session = AddSession(); session.SessionDate = new(2026, 12, 7);
        }
        public RebuildSessionsCommand Command() => new(1, Item.UpdatedAt, null, null, ClassSessionPlan.SessionsVersion(Item.Sessions));
        public RebuildSessionsCommandHandler Handler() => new(Db.Object, Clock, Audit);
        public Task<RebuildSessionsResult> Rebuild(ClassScheduleConfigurationDto? schedule = null) => Handler().Handle(Command() with { Schedule = schedule }, default);
        public Task<ClassSchedulePreviewDto> Preview() => new GetClassSchedulePreviewQueryHandler(Db.Object, Clock, _current).Handle(new(1), default);
        public void NoSave() => Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
}
