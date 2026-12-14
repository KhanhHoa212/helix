using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Maintenance;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Caching.Memory;
using Moq;

namespace Helix.UnitTests.Features.Maintenance;

public class MaintenanceScheduleTests
{
    private static readonly DateTime Now = new(2026, 12, 13, 10, 0, 0, DateTimeKind.Utc);

    private static SaveMaintenanceScheduleCommand Valid(Action<Dictionary<string, object?>>? tweak = null)
    {
        var values = new Dictionary<string, object?>
        {
            ["starts"] = new DateTimeOffset(Now.AddDays(1)),
            ["ends"] = new DateTimeOffset(Now.AddDays(1).AddHours(2)),
            ["message"] = "Database upgrade",
        };
        tweak?.Invoke(values);
        return new(null, (DateTimeOffset)values["starts"]!, (DateTimeOffset)values["ends"]!, (string?)values["message"]);
    }

    private static SaveMaintenanceScheduleValidator NewValidator() =>
        new(Mock.Of<IDateTimeService>(d => d.UtcNow == Now));

    private static bool Fails(SaveMaintenanceScheduleCommand command, string message) =>
        NewValidator().Validate(command).Errors.Any(e => e.ErrorMessage == message);

    [Fact]
    public void SaveValidator_EndBeforeStart_Fails() =>
        Assert.True(Fails(Valid(v => v["ends"] = (DateTimeOffset)v["starts"]! - TimeSpan.FromHours(1)),
            "The end time must be after the start time."));

    [Fact]
    public void SaveValidator_EndInPast_Fails() =>
        Assert.True(Fails(Valid(v =>
        {
            v["starts"] = new DateTimeOffset(Now.AddHours(-5));
            v["ends"] = new DateTimeOffset(Now.AddHours(-1));
        }), "The end time must be in the future."));

    [Fact]
    public void SaveValidator_StartMoreThan90DaysAhead_Fails() =>
        Assert.True(Fails(Valid(v =>
        {
            v["starts"] = new DateTimeOffset(Now.AddDays(91));
            v["ends"] = new DateTimeOffset(Now.AddDays(91).AddHours(1));
        }), "Schedule maintenance at most 90 days ahead."));

    [Fact]
    public void SaveValidator_LongerThanSevenDays_Fails() =>
        Assert.True(Fails(Valid(v => v["ends"] = (DateTimeOffset)v["starts"]! + TimeSpan.FromDays(7) + TimeSpan.FromMinutes(1)),
            "A maintenance window can last at most 7 days."));

    [Fact]
    public void SaveValidator_SecondsNotZero_Fails() =>
        Assert.True(Fails(Valid(v => v["starts"] = new DateTimeOffset(Now.AddDays(1).AddSeconds(30))),
            "Use whole minutes."));

    [Fact]
    public void SaveValidator_MessageOver500AfterTrim_Fails()
    {
        Assert.True(Fails(Valid(v => v["message"] = new string('a', 501)),
            "The message can be at most 500 characters."));
        Assert.True(NewValidator().Validate(Valid(v => v["message"] = "  " + new string('a', 500) + "  ")).IsValid);
    }

    [Fact]
    public void SaveValidator_StartInPastEndInFuture_Passes() =>
        Assert.True(NewValidator().Validate(Valid(v =>
        {
            v["starts"] = new DateTimeOffset(Now.AddHours(-1));
            v["ends"] = new DateTimeOffset(Now.AddHours(1));
        })).IsValid);

    [Fact]
    public async Task Save_NonAdmin_ThrowsForbidden()
    {
        var fixture = new Fixture(UserRole.Coordinator);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => fixture.SaveHandler().Handle(Valid(), default));
        Assert.Empty(fixture.Rows);
    }

    [Fact]
    public async Task Save_NoRow_CreatesRowWithNewVersion()
    {
        var fixture = new Fixture();
        var result = await fixture.SaveHandler().Handle(Valid(), default);
        var row = Assert.Single(fixture.Rows);
        Assert.Equal(1, row.Id);
        Assert.NotNull(result.Version);
        Assert.Equal(row.Version, result.Version);
        Assert.Equal(Now.AddDays(1), result.StartsAt);
        Assert.Equal(DateTimeKind.Utc, row.StartsAt!.Value.Kind);
        Assert.Equal(7, row.UpdatedByUserId);
        Assert.Equal(Now, row.UpdatedAt);
        fixture.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Save_VersionMismatch_ThrowsConflict()
    {
        var fixture = new Fixture();
        var first = await fixture.SaveHandler().Handle(Valid(), default);
        var stale = Valid() with { ExpectedVersion = Guid.NewGuid() };
        var ex = await Assert.ThrowsAsync<ConflictException>(() => fixture.SaveHandler().Handle(stale, default));
        Assert.Equal("The maintenance schedule changed. Reload it before saving again.", ex.Message);
        Assert.Equal(first.Version, fixture.Rows[0].Version);
        await Assert.ThrowsAsync<ConflictException>(() => fixture.SaveHandler().Handle(Valid(), default));
    }

    [Fact]
    public async Task Save_WhitespaceMessage_StoresNull()
    {
        var fixture = new Fixture();
        var result = await fixture.SaveHandler().Handle(Valid(v => v["message"] = "   "), default);
        Assert.Null(result.Message);
        Assert.Null(fixture.Rows[0].Message);
    }

    [Fact]
    public async Task Save_RemovesUpcomingCacheEntry()
    {
        var fixture = new Fixture();
        fixture.Cache.Set(MaintenanceScheduleCache.Key, "stale");
        await fixture.SaveHandler().Handle(Valid(), default);
        Assert.False(fixture.Cache.TryGetValue(MaintenanceScheduleCache.Key, out _));
    }

    [Fact]
    public async Task Cancel_ExistingWindow_ClearsTimesAndMessage()
    {
        var fixture = new Fixture();
        var saved = await fixture.SaveHandler().Handle(Valid(), default);
        fixture.Cache.Set(MaintenanceScheduleCache.Key, "stale");
        var result = await fixture.CancelHandler().Handle(new CancelMaintenanceScheduleCommand(saved.Version), default);
        Assert.Null(result.StartsAt);
        Assert.Null(result.EndsAt);
        Assert.Null(result.Message);
        Assert.NotEqual(saved.Version, result.Version);
        Assert.Null(fixture.Rows[0].StartsAt);
        Assert.False(fixture.Cache.TryGetValue(MaintenanceScheduleCache.Key, out _));
    }

    [Fact]
    public async Task Cancel_NoRowNullVersion_ReturnsEmptyDto()
    {
        var fixture = new Fixture();
        var result = await fixture.CancelHandler().Handle(new CancelMaintenanceScheduleCommand(null), default);
        Assert.Equal(new MaintenanceScheduleDto(null, null, null, null), result);
        Assert.Empty(fixture.Rows);
        fixture.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Get_NonAdmin_ThrowsForbidden()
    {
        var fixture = new Fixture(UserRole.Mentor);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            new GetMaintenanceScheduleHandler(fixture.Db.Object, fixture.Current).Handle(new(), default));
    }

    [Fact]
    public async Task Upcoming_NoWindow_ReturnsNullSchedule()
    {
        var fixture = new Fixture();
        var result = await fixture.UpcomingHandler().Handle(new(), default);
        Assert.Null(result.Schedule);
    }

    [Fact]
    public async Task Upcoming_WithinSixHoursAfterEnd_ReturnsWindow()
    {
        var fixture = new Fixture();
        fixture.Rows.Add(new() { StartsAt = Now.AddHours(-8), EndsAt = Now.AddHours(-5), Message = "Upgrade" });
        var result = await fixture.UpcomingHandler().Handle(new(), default);
        Assert.NotNull(result.Schedule);
        Assert.Equal(Now.AddHours(-5), result.Schedule!.EndsAt);
        Assert.Equal("Upgrade", result.Schedule.Message);
    }

    [Fact]
    public async Task Upcoming_EndedMoreThanSixHoursAgo_ReturnsNull()
    {
        var fixture = new Fixture();
        fixture.Rows.Add(new() { StartsAt = Now.AddHours(-9), EndsAt = Now.AddHours(-6).AddMinutes(-1) });
        var result = await fixture.UpcomingHandler().Handle(new(), default);
        Assert.Null(result.Schedule);
    }

    [Fact]
    public void AuditActions_AreExact()
    {
        var save = Valid(v => v["message"] = "secret-text") as IAuditableCommand;
        var cancel = new CancelMaintenanceScheduleCommand(null) as IAuditableCommand;
        Assert.Equal("Maintenance.ScheduleSaved", save.AuditAction);
        Assert.Equal("Maintenance.ScheduleCancelled", cancel.AuditAction);
        Assert.Equal("MaintenanceSchedule", save.AuditEntityType);
        Assert.DoesNotContain("secret-text", save.AuditDetails);
        Assert.Contains("messageLength=11", save.AuditDetails);
        Assert.Contains("startsAt=", save.AuditDetails);
    }

    private sealed class Fixture
    {
        public readonly Mock<IApplicationDbContext> Db = new();
        public readonly List<MaintenanceSchedule> Rows = [];
        public readonly MemoryCache Cache = new(new MemoryCacheOptions());
        public readonly ICurrentUserService Current = Mock.Of<ICurrentUserService>(c => c.IsAuthenticated && c.UserId == "7");
        private readonly IDateTimeService _clock = Mock.Of<IDateTimeService>(d => d.UtcNow == Now);

        public Fixture(UserRole role = UserRole.Admin)
        {
            Db.SetupGet(c => c.MaintenanceSchedules).Returns(MockDbSetFactory.Create(Rows).Object);
            Db.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create<User>(
                [new() { Id = 7, Role = role, Status = UserStatus.Active }]).Object);
            Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }

        public SaveMaintenanceScheduleHandler SaveHandler() => new(Db.Object, Current, _clock, Cache);
        public CancelMaintenanceScheduleHandler CancelHandler() => new(Db.Object, Current, _clock, Cache);
        public GetUpcomingMaintenanceHandler UpcomingHandler() => new(Db.Object, _clock, Cache);
    }
}
