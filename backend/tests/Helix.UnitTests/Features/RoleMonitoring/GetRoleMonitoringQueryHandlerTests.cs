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

    private void Returns(params RoleMonitoringCounts[] rows) =>
        _db.Setup(d => d.ReadRoleMonitoringAsync(It.IsAny<RoleMonitoringScope>(), It.IsAny<long>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(rows);

    [Theory]
    [InlineData(UserRole.Coordinator, RoleMonitoringScope.Coordinator, "coordinator")]
    [InlineData(UserRole.Mentor, RoleMonitoringScope.Mentor, "mentor")]
    [InlineData(UserRole.Student, RoleMonitoringScope.Student, "student")]
    [InlineData(UserRole.HopeSchoolRepresentative, RoleMonitoringScope.HopeSchool, "hopeSchool")]
    public async Task Handle_ReadsOnlyTheSignedInAccountsOwnScope(UserRole role, RoleMonitoringScope scope, string name)
    {
        Returns();

        var result = await Handler(role).Handle(new GetRoleMonitoringQuery(), CancellationToken.None);

        _db.Verify(d => d.ReadRoleMonitoringAsync(scope, 42, It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()));
        Assert.Equal(name, result.Role);
        Assert.Equal(RoleMonitoringPolicy.Keys(scope), result.Items.Select(i => i.Key));
    }

    [Fact]
    public async Task Handle_AnAdministrator_IsSentToTheSystemPage()
    {
        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            Handler(UserRole.Admin).Handle(new GetRoleMonitoringQuery(), CancellationToken.None));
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
    [InlineData(RoleMonitoringScope.Student)]
    [InlineData(RoleMonitoringScope.HopeSchool)]
    public void Sql_HasOneBlockForEveryFunctionOfTheRole(RoleMonitoringScope scope)
    {
        var sql = ApplicationDbContext.RoleMonitoringSql(scope);

        foreach (var key in RoleMonitoringPolicy.Keys(scope))
            Assert.Contains($"SELECT '{key}',", sql);
        Assert.Equal(RoleMonitoringPolicy.Keys(scope).Count - 1, sql.Split("UNION ALL").Length - 1);
    }

    [Fact]
    public void Sql_MentorAndStudentNumbersStayInsideTheirOwnData()
    {
        var mentor = ApplicationDbContext.RoleMonitoringSql(RoleMonitoringScope.Mentor);
        var student = ApplicationDbContext.RoleMonitoringSql(RoleMonitoringScope.Student);

        Assert.Contains("s.mentor_id = $4", mentor);
        Assert.Contains("c.mentor_id = $4", mentor);
        Assert.DoesNotContain("TRUE", mentor);
        Assert.Contains("e.student_id = $4", student);
        Assert.Contains("s.student_id = $4", student);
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
    public void Controller_IsForTheFourNonAdminRoles()
    {
        var attribute = typeof(RoleMonitoringController).GetCustomAttribute<AuthorizeAttribute>();

        Assert.NotNull(attribute);
        Assert.Equal(
            [Roles.Coordinator, Roles.Mentor, Roles.Student, Roles.HopeSchoolRepresentative],
            attribute.Roles!.Split(','));
    }
}
