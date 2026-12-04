using System.Reflection;
using Helix.API.Controllers;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.RoleMonitoring;
using Helix.Application.Features.RoleMonitoring.Queries.GetRoleMonitoring;
using Helix.Application.Features.SystemMonitoring;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Helix.Shared.Constants;
using Helix.UnitTests.Common;
using Helix.UnitTests.Features.SystemMonitoring;
using Microsoft.AspNetCore.Authorization;
using Moq;

namespace Helix.UnitTests.Features.RoleMonitoring;

public class GetRoleMonitoringQueryHandlerTests
{
    private readonly Mock<IApplicationDbContext> _db = new();
    private readonly Mock<ICurrentUserService> _user = new();
    private readonly FrozenClock _clock = new();

    private GetRoleMonitoringQueryHandler Handler(UserRole role, bool jobs = true)
    {
        _user.SetupGet(u => u.IsAuthenticated).Returns(true);
        _user.SetupGet(u => u.UserId).Returns("42");
        _user.SetupGet(u => u.ValidatedActor).Returns(new AuthenticatedActor(42, role, UserStatus.Active, "Lan"));
        return new GetRoleMonitoringQueryHandler(_db.Object, _user.Object, new FakeWorkers(jobs: jobs), _clock);
    }

    private void Returns(params RoleMonitoringCounts[] rows)
    {
        _db.Setup(d => d.ReadRoleMonitoringAsync(It.IsAny<RoleMonitoringScope>(), It.IsAny<long>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(rows);
        TrendReturns();
    }

    private void TrendReturns(params RoleMonitoringTrendCounts[] rows) =>
        _db.Setup(d => d.ReadRoleMonitoringTrendAsync(It.IsAny<RoleMonitoringScope>(), It.IsAny<long>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<int>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(rows);

    [Theory]
    [InlineData(UserRole.Coordinator, RoleMonitoringScope.Coordinator, "coordinator")]
    [InlineData(UserRole.Mentor, RoleMonitoringScope.Mentor, "mentor")]
    [InlineData(UserRole.HopeSchoolRepresentative, RoleMonitoringScope.HopeSchool, "hopeSchool")]
    public async Task Handle_ReadsOnlyTheSignedInAccountsOwnScope(UserRole role, RoleMonitoringScope scope, string name)
    {
        Returns();

        var result = await Handler(role).Handle(new GetRoleMonitoringQuery(), CancellationToken.None);

        _db.Verify(d => d.ReadRoleMonitoringAsync(scope, 42, It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()));
        Assert.Equal(name, result.Role);
        Assert.Equal(RoleMonitoringPolicy.Keys(scope), result.Items.Select(i => i.Key));
    }

    [Theory]
    [InlineData(UserRole.Admin)]
    [InlineData(UserRole.Student)]
    public async Task Handle_AnAdministratorOrAStudent_IsRefused(UserRole role)
    {
        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            Handler(role).Handle(new GetRoleMonitoringQuery(), CancellationToken.None));
        _db.Verify(d => d.ReadRoleMonitoringAsync(It.IsAny<RoleMonitoringScope>(), It.IsAny<long>(),
            It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_AMissingRowReadsAsZero_AndTheWorstItemSetsTheOverall()
    {
        Returns(
            new RoleMonitoringCounts("attendance", 1, 2, 0, 3, 0, null),
            new RoleMonitoringCounts("scheduledAssignments", 0, 1, 0, 0, 0, null));

        var result = await Handler(UserRole.Mentor).Handle(new GetRoleMonitoringQuery(), CancellationToken.None);

        var grading = result.Items.Single(i => i.Key == "grading");
        Assert.Equal((0, MonitoringStatus.Healthy), (grading.Waiting, grading.Status));
        Assert.Equal(MonitoringStatus.Warning, result.Items.Single(i => i.Key == "attendance").Status);
        Assert.Equal(MonitoringStatus.Critical, result.Overall);
        Assert.Equal(new DateTimeOffset(_clock.UtcNow), result.CheckedAt);
    }

    [Fact]
    public async Task Handle_WithoutWorkers_TheirFunctionsReadOff_AndDoNotRaiseThePage()
    {
        Returns(new RoleMonitoringCounts("scheduledAssignments", 0, 4, 1, 0, 0, null));

        var result = await Handler(UserRole.Mentor, jobs: false).Handle(new GetRoleMonitoringQuery(), CancellationToken.None);

        Assert.False(result.WorkersEnabled);
        Assert.Equal(MonitoringStatus.Off, result.Items.Single(i => i.Key == "scheduledAssignments").Status);
        Assert.Equal(MonitoringStatus.Healthy, result.Overall);
    }

    [Theory]
    [InlineData(RoleMonitoringScope.Coordinator)]
    [InlineData(RoleMonitoringScope.Mentor)]
    [InlineData(RoleMonitoringScope.HopeSchool)]
    public void Sql_HasOneBlockForEveryFunctionOfTheRole(RoleMonitoringScope scope)
    {
        var sql = ApplicationDbContext.RoleMonitoringSql(scope);

        foreach (var key in RoleMonitoringPolicy.Keys(scope))
            Assert.Contains($"SELECT '{key}',", sql);
        Assert.Equal(RoleMonitoringPolicy.Keys(scope).Count - 1, sql.Split("UNION ALL").Length - 1);
    }

    [Fact]
    public void Sql_MentorNumbersStayInsideTheirOwnClasses()
    {
        var mentor = ApplicationDbContext.RoleMonitoringSql(RoleMonitoringScope.Mentor);

        Assert.Contains("s.mentor_id = $4", mentor);
        Assert.Contains("c.mentor_id = $4", mentor);
        Assert.DoesNotContain("TRUE", mentor);
    }

    [Fact]
    public void Sql_NeverSelectsSecretsOrFreeText()
    {
        foreach (var scope in Enum.GetValues<RoleMonitoringScope>())
        {
            var sql = ApplicationDbContext.RoleMonitoringSql(scope);
            Assert.DoesNotContain("SELECT protected_refresh_token", sql);
            Assert.DoesNotContain("last_error,", sql);
            Assert.DoesNotContain("failure_reason", sql);
            Assert.DoesNotContain("text_response", sql);
            Assert.DoesNotContain("overall_feedback", sql);
        }
    }

    [Fact]
    public async Task Handle_TheTrendHasEveryDayOfTheWindow_OldestFirst_AndMissingDaysReadZero()
    {
        Returns();
        var today = DateOnly.FromDateTime(_clock.UtcNow.AddHours(7));
        TrendReturns(
            new RoleMonitoringTrendCounts("grading", today, 5, 3),
            new RoleMonitoringTrendCounts("attendance", today.AddDays(-2), 2, 1));

        var result = await Handler(UserRole.Mentor).Handle(new GetRoleMonitoringQuery(), CancellationToken.None);

        _db.Verify(d => d.ReadRoleMonitoringTrendAsync(RoleMonitoringScope.Mentor, 42, It.IsAny<DateTimeOffset>(),
            RoleMonitoringPolicy.TrendDays, It.IsAny<CancellationToken>()));
        Assert.Equal(["grading", "attendance"], result.Trend.Select(f => f.Key));
        var grading = result.Trend[0].Days;
        Assert.Equal(RoleMonitoringPolicy.TrendDays, grading.Count);
        Assert.Equal(today.AddDays(1 - RoleMonitoringPolicy.TrendDays), grading[0].Day);
        Assert.Equal(new RoleMonitoringDayDto(today, 5, 3), grading[^1]);
        Assert.Equal(new RoleMonitoringDayDto(today.AddDays(-2), 2, 1), result.Trend[1].Days[^3]);
        Assert.Equal(0, result.Trend[1].Days[^1].First);
    }

    [Theory]
    [InlineData(RoleMonitoringScope.Coordinator)]
    [InlineData(RoleMonitoringScope.Mentor)]
    [InlineData(RoleMonitoringScope.HopeSchool)]
    public void TrendSql_HasOneBlockForEveryFlowOfTheRole(RoleMonitoringScope scope)
    {
        var sql = ApplicationDbContext.RoleMonitoringTrendSql(scope)!;

        foreach (var flow in RoleMonitoringPolicy.Flows(scope))
            Assert.Contains($"SELECT '{flow}',", sql);
        Assert.Equal(RoleMonitoringPolicy.Flows(scope).Count - 1, sql.Split("UNION ALL").Length - 1);
    }

    [Fact]
    public void TrendSql_AMentorsTrendStaysInsideTheirOwnClasses_AndSelectsNoFreeText()
    {
        var mentor = ApplicationDbContext.RoleMonitoringTrendSql(RoleMonitoringScope.Mentor)!;

        Assert.Contains("c.mentor_id = $3", mentor);
        Assert.Contains("s.mentor_id = $3", mentor);
        Assert.DoesNotContain("TRUE", mentor);
        foreach (var scope in new[] { RoleMonitoringScope.Coordinator, RoleMonitoringScope.Mentor, RoleMonitoringScope.HopeSchool })
        {
            var sql = ApplicationDbContext.RoleMonitoringTrendSql(scope)!;
            Assert.DoesNotContain("text_response", sql);
            Assert.DoesNotContain("feedback", sql);
            Assert.DoesNotContain("note", sql);
        }
    }

    [Fact]
    public void Controller_IsForCoordinatorsMentorsAndHopeSchool_NotStudents()
    {
        var attribute = typeof(RoleMonitoringController).GetCustomAttribute<AuthorizeAttribute>();

        Assert.NotNull(attribute);
        Assert.Equal(
            [Roles.Coordinator, Roles.Mentor, Roles.HopeSchoolRepresentative],
            attribute.Roles!.Split(','));
    }

    [Fact]
    public void TrendSql_HonorsRequestedWindowDays_AndBreaksGradingTimestampTies()
    {
        var sql = ApplicationDbContext.RoleMonitoringTrendSql(RoleMonitoringScope.Coordinator, days: 7)!;

        Assert.Contains("generate_series(0, 6)", sql);
        Assert.Contains("$5 - 6 AND $5", sql);
        Assert.Contains("earlier.grade_id < g.grade_id", sql);
    }

    [Fact]
    public void HopeSchoolSql_StaysInsideVisibleClassesAndPrograms()
    {
        var summary = ApplicationDbContext.RoleMonitoringSql(RoleMonitoringScope.HopeSchool);
        var trend = ApplicationDbContext.RoleMonitoringTrendSql(RoleMonitoringScope.HopeSchool)!;

        Assert.Contains("c.status <> 'archived' AND pr.status IN ('active', 'completed')", summary);
        Assert.Contains("c.status <> 'archived' AND pr.status IN ('active', 'completed')", trend);
    }

    [Fact]
    public async Task Handle_WhenDbImplementsBatchReader_ReadsCountsAndTrendInOneCall()
    {
        var today = DateOnly.FromDateTime(_clock.UtcNow.AddHours(7));
        var batch = _db.As<IRoleMonitoringBatchReader>();
        batch.Setup(b => b.ReadRoleMonitoringWithTrendAsync(
                RoleMonitoringScope.Coordinator, 42, It.IsAny<DateTimeOffset>(), RoleMonitoringPolicy.TrendDays, It.IsAny<CancellationToken>()))
            .ReturnsAsync((
                new[] { new RoleMonitoringCounts("grading", 2, 0, 0, 4, 0, null) },
                new[] { new RoleMonitoringTrendCounts("grading", today, 3, 2) }));

        var result = await Handler(UserRole.Coordinator).Handle(new GetRoleMonitoringQuery(), CancellationToken.None);

        batch.Verify(b => b.ReadRoleMonitoringWithTrendAsync(
            RoleMonitoringScope.Coordinator, 42, It.IsAny<DateTimeOffset>(), RoleMonitoringPolicy.TrendDays, It.IsAny<CancellationToken>()), Times.Once);
        _db.Verify(d => d.ReadRoleMonitoringAsync(It.IsAny<RoleMonitoringScope>(), It.IsAny<long>(),
            It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
        _db.Verify(d => d.ReadRoleMonitoringTrendAsync(It.IsAny<RoleMonitoringScope>(), It.IsAny<long>(),
            It.IsAny<DateTimeOffset>(), It.IsAny<int>(), It.IsAny<CancellationToken>()), Times.Never);
        Assert.Equal(2, result.Items.Single(i => i.Key == "grading").Waiting);
        Assert.Equal(new RoleMonitoringDayDto(today, 3, 2), result.Trend.Single(t => t.Key == "grading").Days[^1]);
    }
}
