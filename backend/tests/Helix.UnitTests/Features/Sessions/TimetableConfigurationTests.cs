using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.Timetable;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Sessions;

public class TimetableConfigurationTests
{
    private static List<TimetableSlot> Slots() => [new(1, new(7, 0), new(9, 0)), new(2, new(14, 0), new(15, 30))];

    [Theory]
    [InlineData("duplicate-start")]
    [InlineData("out-of-order")]
    [InlineData("number")]
    [InlineData("reverse")]
    [InlineData("empty")]
    [InlineData("seconds")]
    public void Validate_InvalidSlots_Rejects(string kind)
    {
        var slots = Slots();
        if (kind == "duplicate-start") slots[1] = new(2, new(7, 0), new(10, 0));
        if (kind == "out-of-order") slots[1] = new(2, new(6, 0), new(10, 0));
        if (kind == "number") slots[1] = slots[1] with { Number = 3 };
        if (kind == "reverse") slots[0] = new(1, new(9, 0), new(7, 0));
        if (kind == "empty") slots.Clear();
        if (kind == "seconds") slots[0] = slots[0] with { StartTime = new(7, 0, 1) };
        Assert.False(new SaveTimetableConfigurationValidator().Validate(new SaveTimetableConfigurationCommand(null, slots)).IsValid);
    }

    [Fact]
    public async Task Save_ValidSlots_PersistsAllDurationsAndAdvancesVersion()
    {
        var fixture = new Fixture();
        var result = await fixture.Handler().Handle(new(null, Slots()), default);
        Assert.Single(fixture.Configurations);
        Assert.Equal(Slots(), result.Slots);
        Assert.NotNull(result.Version);
        Assert.Equal(TimeSpan.FromMinutes(90), result.Slots[1].EndTime - result.Slots[1].StartTime);
        fixture.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    public async Task Read_DefaultsUseSchoolSchedulesAndMergeDuplicateStartTimes(UserRole role)
    {
        var fixture = new Fixture(role);
        fixture.Sessions.AddRange([
            new() { StartTime = new(19, 0), EndTime = new(20, 0), Status = SessionStatus.Upcoming },
            new() { StartTime = new(19, 0), EndTime = new(20, 30), Status = SessionStatus.Done },
            new() { StartTime = new(12, 0), EndTime = new(13, 0), Status = SessionStatus.Cancelled }
        ]);
        fixture.Classes.Add(new() { Status = ClassStatus.Upcoming,
            ScheduleSlots = [new(DayOfWeek.Monday, new(7, 0), new(9, 0)), new(DayOfWeek.Friday, new(18, 0), new(19, 30))] });
        var result = await new GetTimetableConfigurationHandler(fixture.Db.Object, fixture.Current).Handle(new(), default);
        Assert.Equal(new[] { 1, 2, 3 }, result.Slots.Select(s => s.Number));
        Assert.Equal(new TimeOnly(19, 0), result.Slots[2].StartTime);
        Assert.Equal(new TimeOnly(20, 30), result.Slots[2].EndTime);
        Assert.True(result.IsDefault);
        Assert.Empty(fixture.Configurations);
        Assert.True(new SaveTimetableConfigurationValidator().Validate(new SaveTimetableConfigurationCommand(null, result.Slots.ToList())).IsValid);
        fixture.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Admin)]
    public async Task Save_NonCoordinator_RejectsWithoutWrites(UserRole role)
    {
        var fixture = new Fixture(role);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => fixture.Handler().Handle(new(null, Slots()), default));
        Assert.Empty(fixture.Configurations);
        fixture.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Save_StaleVersion_PreservesCurrentConfiguration()
    {
        var fixture = new Fixture();
        var first = await fixture.Handler().Handle(new(null, Slots()), default);
        await Assert.ThrowsAsync<ConflictException>(() => fixture.Handler().Handle(new(null, [Slots()[0]]), default));
        Assert.Equal(first.Version, fixture.Configurations[0].Version);
        Assert.Equal(2, fixture.Configurations[0].Slots.Count);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Save_RemovingTimeDefinition_UpdatesCatalogAndPreservesAssignedTimes(bool usePlan)
    {
        var fixture = new Fixture();
        var configuration = new TimetableConfiguration { Slots = Slots() };
        fixture.Configurations.Add(configuration);
        if (usePlan) fixture.Classes.Add(new Class { Status = ClassStatus.Upcoming,
            ScheduleSlots = [new(DayOfWeek.Monday, new(14, 0), new(15, 30))] });
        else fixture.Sessions.Add(new Session { Status = SessionStatus.Upcoming, SessionDate = new(2030, 1, 1), StartTime = new(14, 0), EndTime = new(15, 30) });
        var originalVersion = configuration.Version;
        await fixture.Handler().Handle(new(configuration.Version, [Slots()[0]]), default);
        Assert.Single(configuration.Slots);
        Assert.NotEqual(originalVersion, configuration.Version);
        if (usePlan) Assert.Equal(new TimeOnly(14, 0), fixture.Classes[0].ScheduleSlots![0].StartTime);
        else Assert.Equal(new TimeOnly(14, 0), fixture.Sessions[0].StartTime);
        fixture.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task SlotPolicy_ExactEndTimeRequired_RejectsNearestOrShortenedSlot()
    {
        var fixture = new Fixture();
        fixture.Configurations.Add(new() { Slots = Slots() });
        await TimetableSlotPolicy.RequireAsync(fixture.Db.Object, [(new TimeOnly(7, 0), new TimeOnly(9, 0))], default);
        await Assert.ThrowsAsync<ConflictException>(() => TimetableSlotPolicy.RequireAsync(fixture.Db.Object,
            [(new TimeOnly(7, 0), new TimeOnly(8, 0))], default));
        await Assert.ThrowsAsync<ConflictException>(() => TimetableSlotPolicy.RequireAsync(fixture.Db.Object,
            [(new TimeOnly(7, 1), new TimeOnly(9, 0))], default));
    }

    [Fact]
    public async Task Read_FreshSchool_ReturnsEditableDefaultsWithoutWriting()
    {
        var fixture = new Fixture(UserRole.Mentor);
        var result = await new GetTimetableConfigurationHandler(fixture.Db.Object, fixture.Current).Handle(new(), default);
        Assert.Equal(8, result.Slots.Count);
        Assert.Equal(new TimeOnly(7, 0), result.Slots[0].StartTime);
        Assert.Equal(new TimeOnly(9, 0), result.Slots[0].EndTime);
        Assert.True(result.IsDefault);
        Assert.Null(result.Version);
        fixture.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Save_ConcurrentDatabaseChange_ReturnsConflictInsteadOfServerError()
    {
        var fixture = new Fixture();
        fixture.Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new Microsoft.EntityFrameworkCore.DbUpdateConcurrencyException());
        await Assert.ThrowsAsync<ConflictException>(() => fixture.Handler().Handle(new(null, Slots()), default));
    }

    private sealed class Fixture
    {
        public readonly Mock<Helix.Application.Contracts.Persistence.IApplicationDbContext> Db = MockDbSetFactory.CreateContext();
        public readonly List<TimetableConfiguration> Configurations = [];
        public readonly List<Session> Sessions = [];
        public readonly List<Class> Classes = [];
        public readonly ICurrentUserService Current = Mock.Of<ICurrentUserService>(c => c.IsAuthenticated && c.UserId == "7");
        public Fixture(UserRole role = UserRole.Coordinator)
        {
            Db.SetupGet(c => c.TimetableConfigurations).Returns(MockDbSetFactory.Create(Configurations).Object);
            Db.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create<User>([new() { Id = 7, Role = role, Status = UserStatus.Active }]).Object);
            Db.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create(Sessions).Object);
            Db.SetupGet(c => c.Classes).Returns(MockDbSetFactory.Create(Classes).Object);
            Db.Setup(c => c.ExecuteTimetableConfigurationAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns<Func<CancellationToken, Task>, CancellationToken>((operation, token) => operation(token));
            Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }
        public SaveTimetableConfigurationHandler Handler() => new(Db.Object, Current);
    }
}
