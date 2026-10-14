using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.Commands.SetCourseAttendancePolicy;
using Helix.Application.Features.Attendance.Queries.GetCourseAttendancePolicy;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Attendance;

public class CourseAttendancePolicyTests
{
    [Theory]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.HopeSchoolRepresentative)]
    public async Task Set_NonManager_CannotChangeSharedCoursePolicy(UserRole role)
    {
        var fixture = new Fixture(role);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => fixture.Set(3));
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(UserRole.Coordinator, 3)]
    [InlineData(UserRole.Admin, 0)]
    [InlineData(UserRole.Coordinator, null)]
    public async Task Set_Manager_CreatesOneCourseWidePolicy(UserRole role, int? limit)
    {
        var fixture = new Fixture(role);
        var result = await fixture.Set(limit);
        var policy = Assert.Single(fixture.Policies);
        Assert.Equal(10, policy.CourseId);
        Assert.Equal(7, policy.UpdatedBy);
        Assert.Equal(limit, result.MaxAbsences);
        Assert.Equal(Fixture.Version, result.UpdatedAt);
        Assert.Equal(2, fixture.Classes.Count);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("2026-10-07T03:00:00Z")]
    public async Task Set_MissingOrStaleVersion_DoesNotOverwrite(string? version)
    {
        var fixture = new Fixture();
        fixture.Policies.Add(new() { CourseId = 10, MaxAbsences = 2, UpdatedAt = Fixture.Version });
        await Assert.ThrowsAsync<ConflictException>(() => fixture.Set(9, version is null ? null : DateTimeOffset.Parse(version)));
        Assert.Equal(2, fixture.Policies[0].MaxAbsences);
    }

    [Fact]
    public async Task Set_CurrentVersion_CanClearLimitWithoutDeletingPolicy()
    {
        var fixture = new Fixture();
        fixture.Policies.Add(new() { CourseId = 10, MaxAbsences = 2, UpdatedAt = Fixture.Version });
        var result = await fixture.Set(null, Fixture.Version);
        Assert.Null(result.MaxAbsences);
        Assert.Single(fixture.Policies);
    }

    [Fact]
    public async Task Set_VersionForMissingPolicy_IsConflict()
    {
        var fixture = new Fixture();
        await Assert.ThrowsAsync<ConflictException>(() => fixture.Set(2, Fixture.Version));
        Assert.Empty(fixture.Policies);
    }

    [Fact]
    public async Task Set_ConcurrentDatabaseUpdate_IsConflict()
    {
        var fixture = new Fixture();
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException());
        await Assert.ThrowsAsync<ConflictException>(() => fixture.Set(2));
    }

    [Fact]
    public async Task Set_ArchivedCourse_IsConflict()
    {
        var fixture = new Fixture();
        fixture.Courses[0].Status = CourseStatus.Archived;
        await Assert.ThrowsAsync<ConflictException>(() => fixture.Set(2));
    }

    [Fact]
    public async Task Get_UnconfiguredCourse_ReturnsNullLimitAndVersion()
    {
        var fixture = new Fixture();
        var result = await fixture.Get();
        Assert.Null(result.MaxAbsences);
        Assert.Null(result.UpdatedAt);
    }

    [Fact]
    public async Task Get_AssignedMentor_CanReadSharedPolicyButNotChangeIt()
    {
        var fixture = new Fixture(UserRole.Mentor);
        fixture.Policies.Add(new() { CourseId = 10, MaxAbsences = 4 });
        Assert.Equal(4, (await fixture.Get()).MaxAbsences);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => fixture.Set(7));
    }

    [Fact]
    public async Task Get_UnassignedMentor_IsForbidden()
    {
        var fixture = new Fixture(UserRole.Mentor);
        fixture.Classes[0].MentorId = 99;
        await Assert.ThrowsAsync<ForbiddenAccessException>(fixture.Get);
    }

    [Fact]
    public async Task Set_InactiveActor_IsForbidden()
    {
        var fixture = new Fixture();
        fixture.Actor.Status = UserStatus.Inactive;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => fixture.Set(3));
    }

    [Fact]
    public async Task Set_MissingCourse_IsNotFound()
    {
        var fixture = new Fixture();
        fixture.Courses.Clear();
        await Assert.ThrowsAsync<NotFoundException>(() => fixture.Set(2));
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData(0, true)]
    [InlineData(8, true)]
    [InlineData(-1, false)]
    public async Task Validate_AbsenceLimit_OnlyAllowsNonNegativeIntegers(int? limit, bool valid)
    {
        var result = await new SetCourseAttendancePolicyCommandValidator().ValidateAsync(new SetCourseAttendancePolicyCommand(10, limit, null));
        Assert.Equal(valid, result.IsValid);
    }

    [Fact]
    public void Set_Command_UsesExistingAuditTrailWithoutSensitivePayload()
    {
        IAuditableCommand command = new SetCourseAttendancePolicyCommand(10, 3, null);
        Assert.Equal("Course.AttendanceLimitChanged", command.AuditAction);
        Assert.Equal("10", command.AuditEntityId);
        Assert.Equal("MaxAbsences=3", command.AuditDetails);
    }

    private sealed class Fixture
    {
        public static readonly DateTimeOffset Version = new(2026, 10, 7, 4, 0, 0, TimeSpan.Zero);
        public Mock<IApplicationDbContext> Context { get; } = new();
        private readonly Mock<ICurrentUserService> _currentUser = new();
        public User Actor { get; }
        public List<Course> Courses { get; } = [new() { Id = 10, Name = "English" }];
        public List<Class> Classes { get; } = [new() { Id = 1, CourseId = 10, MentorId = 7 }, new() { Id = 2, CourseId = 10, MentorId = 8 }];
        public List<CourseAttendancePolicy> Policies { get; } = [];

        public Fixture(UserRole role = UserRole.Coordinator)
        {
            Actor = new() { Id = 7, Role = role, Status = UserStatus.Active };
            Context.SetupGet(context => context.Users).Returns(MockDbSetFactory.Create<User>([Actor]).Object);
            Context.SetupGet(context => context.Courses).Returns(MockDbSetFactory.Create(Courses).Object);
            Context.SetupGet(context => context.Classes).Returns(MockDbSetFactory.Create(Classes).Object);
            var policies = MockDbSetFactory.Create(Policies);
            policies.Setup(set => set.Add(It.IsAny<CourseAttendancePolicy>())).Callback<CourseAttendancePolicy>(policy => Policies.Add(policy));
            Context.SetupGet(context => context.CourseAttendancePolicies).Returns(policies.Object);
            Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() =>
            {
                Policies.ForEach(policy => policy.UpdatedAt = Version);
                return 1;
            });
            _currentUser.SetupGet(user => user.IsAuthenticated).Returns(true);
            _currentUser.SetupGet(user => user.UserId).Returns("7");
        }

        public Task<Helix.Application.Features.Attendance.DTOs.CourseAttendancePolicyDto> Set(int? limit, DateTimeOffset? expected = null) =>
            new SetCourseAttendancePolicyCommandHandler(Context.Object, _currentUser.Object).Handle(new(10, limit, expected), CancellationToken.None);
        public Task<Helix.Application.Features.Attendance.DTOs.CourseAttendancePolicyDto> Get() =>
            new GetCourseAttendancePolicyQueryHandler(Context.Object, _currentUser.Object).Handle(new(10), CancellationToken.None);
    }
}
