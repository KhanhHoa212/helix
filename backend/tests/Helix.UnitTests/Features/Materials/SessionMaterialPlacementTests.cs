using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.Commands.ManageMaterial;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Materials;

public class SessionMaterialPlacementTests
{
    [Fact]
    public async Task Placement_AssignedMentor_CanMoveBetweenBeforeAndAfterLesson()
    {
        var f = new Fixture();
        await f.Handler.Handle(new(10, 20, true, false), default);
        Assert.True(f.Link.IsPostSession);
        await f.Handler.Handle(new(10, 20, false, true), default);
        Assert.False(f.Link.IsPostSession);
    }
    [Fact]
    public async Task Placement_StaleSelection_IsRejected()
    {
        var f = new Fixture(); f.Link.IsPostSession = true;
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(10, 20, false, false), default));
        Assert.True(f.Link.IsPostSession);
        f.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
    [Fact]
    public async Task Placement_SessionCancelledWhileWaitingForLock_IsRejected()
    {
        var f = new Fixture();
        f.Db.Setup(c => c.ExecuteClassScheduleAsync(30, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((long _, Func<CancellationToken, Task> work, CancellationToken token) => { f.Session.Status = SessionStatus.Cancelled; return work(token); });
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(10, 20, true, false), default));
        Assert.False(f.Link.IsPostSession);
    }
    [Fact]
    public async Task Placement_AnotherSessionsMentor_IsRejected()
    {
        var f = new Fixture(); f.Session.MentorId = 99;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Handler.Handle(new(10, 20, true, false), default));
        Assert.False(f.Link.IsPostSession);
    }
    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Db { get; } = new();
        public Session Session { get; } = new() { Id = 10, ClassId = 30, MentorId = 1 };
        public SessionMaterial Link { get; } = new() { SessionId = 10, MaterialId = 20 };
        public SetSessionMaterialPlacementCommandHandler Handler { get; }
        public Fixture()
        {
            Db.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { new() { Id = 1, Role = UserRole.Mentor, Status = UserStatus.Active } }).Object);
            Db.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create(new List<Session> { Session }).Object);
            Db.SetupGet(c => c.SessionMaterials).Returns(MockDbSetFactory.Create(new List<SessionMaterial> { Link }).Object);
            Db.Setup(c => c.ExecuteClassScheduleAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> work, CancellationToken token) => work(token));
            Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            Handler = new(Db.Object, Mock.Of<ICurrentUserService>(u => u.IsAuthenticated == true && u.UserId == "1"));
        }
    }
}
