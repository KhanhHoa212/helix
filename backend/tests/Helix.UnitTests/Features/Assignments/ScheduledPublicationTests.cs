using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.ScheduleAssignment;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class ScheduledPublicationTests
{
    [Fact]
    public async Task DueSchedule_PublishesOnceAndDispatchesOnlyAfterSave()
    {
        var f = new Fixture();
        await f.Schedule().Handle(new(10, f.Now.AddMinutes(5), f.Version), default);
        Assert.Equal(AssignmentStatus.Draft, f.Assignment.Status);
        f.Now = f.Now.AddMinutes(5);
        Assert.True(await f.Process().Handle(new(10), default));
        Assert.Equal(AssignmentStatus.Published, f.Assignment.Status);
        Assert.Null(f.Assignment.ScheduledPublishAt);
        Assert.False(await f.Process().Handle(new(10), default));
        f.Publisher.Verify(p => p.EnqueueMany(It.IsAny<IEnumerable<long>>(), NotificationType.NewAssignment,
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string?>()), Times.Once);
        f.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData("RevisionChanged")]
    [InlineData("MentorChanged")]
    [InlineData("DeadlineExpired")]
    [InlineData("SessionCancelled")]
    public async Task ChangedPrecondition_StopsScheduleAndKeepsDraft(string reason)
    {
        var f = new Fixture();
        f.Assignment.SessionId = 20;
        await f.Schedule().Handle(new(10, f.Now.AddMinutes(5), f.Version), default);
        f.Now = f.Now.AddMinutes(5);
        switch (reason)
        {
            case "RevisionChanged": f.Assignment.Instructions = "Edited after scheduling"; break;
            case "MentorChanged": f.Users[0].Status = UserStatus.Inactive; break;
            case "DeadlineExpired": f.Now = f.Assignment.Deadline; break;
            case "SessionCancelled": f.Sessions[0].Status = SessionStatus.Cancelled; break;
        }
        Assert.True(await f.Process().Handle(new(10), default));
        Assert.Equal(AssignmentStatus.Draft, f.Assignment.Status);
        Assert.Equal(reason, f.Assignment.ScheduleFailure);
        Assert.Null(f.Assignment.ScheduledPublishAt);
        f.Publisher.Verify(p => p.EnqueueMany(It.IsAny<IEnumerable<long>>(), NotificationType.NewAssignment,
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string?>()), Times.Never);
        // Typed so the stopped schedule shows under the mentor's "assignments" filter.
        f.Publisher.Verify(p => p.Enqueue(It.IsAny<long>(), NotificationType.AssignmentScheduleFailed,
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string?>()), Times.Once);
    }

    [Fact]
    public async Task NotDueOrCancelled_DoesNotPublish()
    {
        var f = new Fixture();
        await f.Schedule().Handle(new(10, f.Now.AddMinutes(5), f.Version), default);
        Assert.False(await f.Process().Handle(new(10), default));
        await f.Schedule().Handle(new(10, null, f.Version), default);
        f.Now = f.Now.AddHours(1);
        Assert.False(await f.Process().Handle(new(10), default));
        Assert.Null(f.Assignment.ScheduledContentHash);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(0)]
    [InlineData(60)]
    public async Task InvalidPublicationTime_DoesNotSave(int minutes)
    {
        var f = new Fixture();
        await Assert.ThrowsAsync<ConflictException>(() => f.Schedule().Handle(new(10, f.Now.AddMinutes(minutes), f.Version), default));
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task UnauthorizedOrStaleSchedule_Rejects()
    {
        var f = new Fixture();
        await Assert.ThrowsAsync<ConflictException>(() => f.Schedule().Handle(new(10, f.Now.AddMinutes(5), f.Version.AddSeconds(-1)), default));
        f.Assignment.Class.MentorId = 99;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Schedule().Handle(new(10, f.Now.AddMinutes(5), f.Version), default));
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task SaveFailure_DoesNotDispatchRealtime()
    {
        var f = new Fixture();
        await f.Schedule().Handle(new(10, f.Now.AddMinutes(5), f.Version), default);
        f.Now = f.Now.AddMinutes(5);
        f.Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateException());
        await Assert.ThrowsAsync<DbUpdateException>(() => f.Process().Handle(new(10), default));
        f.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task ScheduleCancelledSession_RejectsBeforeSaving()
    {
        var f = new Fixture(); f.Assignment.SessionId = 20; f.Sessions[0].Status = SessionStatus.Cancelled;
        await Assert.ThrowsAsync<ConflictException>(() => f.Schedule().Handle(new(10, f.Now.AddMinutes(5), f.Version), default));
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private sealed class Fixture
    {
        public DateTimeOffset Now = new(2026, 11, 2, 5, 0, 0, TimeSpan.Zero);
        public DateTimeOffset Version => new(2026, 11, 2, 1, 0, 0, TimeSpan.Zero);
        public Mock<IApplicationDbContext> Db { get; } = new();
        public Mock<IAppNotificationPublisher> Publisher { get; } = new();
        public List<User> Users { get; } = [new() { Id = 1, Role = UserRole.Mentor, Status = UserStatus.Active }];
        public List<Session> Sessions { get; } = [new() { Id = 20 }];
        public Assignment Assignment { get; }
        private readonly ICurrentUserService _user = Mock.Of<ICurrentUserService>(u => u.IsAuthenticated == true && u.UserId == "1");
        private readonly Mock<IDateTimeService> _clock = new();
        public Fixture()
        {
            _clock.SetupGet(c => c.UtcNow).Returns(() => Now.UtcDateTime);
            Assignment = new() { Id = 10, Title = "Listening", MaxScore = 10, Deadline = Now.AddHours(1), UpdatedAt = Version,
                ClassId = 5, Class = new() { Id = 5, MentorId = 1, Name = "B1" }, SkillArea = new() { Name = "Listening" } };
            Db.SetupGet(d => d.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { Assignment }).Object);
            Db.SetupGet(d => d.Users).Returns(MockDbSetFactory.Create(Users).Object);
            Db.SetupGet(d => d.Sessions).Returns(MockDbSetFactory.Create(Sessions).Object);
            Db.SetupGet(d => d.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment> { new() { ClassId = 5, StudentId = 2 } }).Object);
            Db.Setup(d => d.ExecuteAssignmentRevisionAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> work, CancellationToken token) => work(token));
            Db.Setup(d => d.ExecuteScheduledPublicationAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> work, CancellationToken token) => work(token));
            Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }
        public ScheduleAssignmentCommandHandler Schedule() => new(Db.Object, _user, _clock.Object);
        public ProcessScheduledAssignmentCommandHandler Process() => new(Db.Object, _clock.Object, Publisher.Object);
    }
}
