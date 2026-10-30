using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Enrollments.Commands.TransferStudent;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Enrollments;

public class TransferStudentTests
{
    [Theory]
    [InlineData(0, 1, 2)]
    [InlineData(3, 0, 2)]
    [InlineData(3, 1, 0)]
    [InlineData(3, 1, 1)]
    public void Validate_InvalidIds_RejectsRequest(long studentId, long sourceId, long targetId)
    {
        var result = new TransferStudentCommandValidator().Validate(new TransferStudentCommand(studentId, sourceId, targetId));
        Assert.False(result.IsValid);
    }

    [Theory]
    [InlineData(1, -1, true)]
    [InlineData(1, 0, false)]
    [InlineData(1, 1, false)]
    [InlineData(2, -1, true)]
    [InlineData(2, 0, false)]
    [InlineData(2, 1, false)]
    public async Task Transfer_FirstSessionBoundary_UsesVietnamTime(long classId, int secondsAfterStart, bool allowed)
    {
        var fixture = new Fixture();
        fixture.Sessions.Add(new Session
        {
            Id = 8,
            ClassId = classId,
            SessionDate = new DateOnly(2026, 10, 7),
            StartTime = new TimeOnly(10, 0),
            Status = SessionStatus.Upcoming
        });
        fixture.Clock.SetupGet(clock => clock.UtcNow)
            .Returns(new DateTime(2026, 10, 7, 3, 0, 0, DateTimeKind.Utc).AddSeconds(secondsAfterStart));

        if (allowed)
        {
            await fixture.Transfer();
            Assert.Equal(EnrollmentStatus.Transferred, fixture.Enrollments[0].Status);
            Assert.Equal(2, fixture.Enrollments[0].TransferredToClassId);
            Assert.Equal(EnrollmentStatus.Active, fixture.Enrollments[1].Status);
            fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }
        else
        {
            await Assert.ThrowsAsync<ConflictException>(fixture.Transfer);
            fixture.AssertNotSaved();
        }
    }

    [Theory]
    [InlineData(SessionStatus.Cancelled, true)]
    [InlineData(SessionStatus.Done, false)]
    public async Task Transfer_CancelledOrDoneSession_UsesEffectiveFirstSession(SessionStatus status, bool allowed)
    {
        var fixture = new Fixture();
        fixture.Sessions.Add(new Session
        {
            ClassId = 1,
            SessionDate = new DateOnly(2026, 10, 1),
            StartTime = new TimeOnly(9, 0),
            Status = status
        });
        if (allowed) await fixture.Transfer();
        else
        {
            await Assert.ThrowsAsync<ConflictException>(fixture.Transfer);
            fixture.AssertNotSaved();
        }
    }

    [Fact]
    public async Task Transfer_NoSessions_PreservesPreviousEnrollmentPeriods()
    {
        var fixture = new Fixture();
        var historical = new Enrollment { Id = 9, StudentId = 3, ClassId = 2, Status = EnrollmentStatus.Transferred };
        fixture.Enrollments.Add(historical);

        await fixture.Transfer();

        Assert.Equal(3, fixture.Enrollments.Count);
        Assert.Equal(EnrollmentStatus.Transferred, historical.Status);
        Assert.Single(fixture.Enrollments, item => item.ClassId == 2 && item.Status == EnrollmentStatus.Active);
        Assert.NotNull(fixture.Enrollments[0].UnenrolledAt);
    }

    [Theory]
    [InlineData("full")]
    [InlineData("already-enrolled")]
    [InlineData("inactive-source")]
    [InlineData("inactive-student")]
    [InlineData("different-course")]
    [InlineData("completed-source")]
    [InlineData("archived-target")]
    [InlineData("same-class")]
    [InlineData("closed-program")]
    [InlineData("archived-course")]
    [InlineData("in-progress-source")]
    [InlineData("attendance-target")]
    public async Task Transfer_InvalidState_DoesNotMutateEnrollment(string state)
    {
        var fixture = new Fixture();
        switch (state)
        {
            case "full": fixture.Classes[1].Capacity = 0; break;
            case "already-enrolled": fixture.Enrollments.Add(new Enrollment { StudentId = 3, ClassId = 2, Status = EnrollmentStatus.Active }); break;
            case "inactive-source": fixture.Enrollments[0].Status = EnrollmentStatus.Dropped; break;
            case "inactive-student": fixture.Users[1].Status = UserStatus.Inactive; break;
            case "different-course": fixture.Classes[1].CourseId = 99; break;
            case "completed-source": fixture.Classes[0].Status = ClassStatus.Completed; break;
            case "archived-target": fixture.Classes[1].Status = ClassStatus.Archived; break;
            case "closed-program": fixture.Classes[0].Course.Program.Status = ProgramStatus.Completed; break;
            case "archived-course": fixture.Classes[0].Course.Status = CourseStatus.Archived; break;
            case "in-progress-source": fixture.Classes[0].Status = ClassStatus.InProgress; break;
            case "attendance-target": fixture.Sessions.Add(new Session { ClassId = 2, Status = SessionStatus.Cancelled,
                AttendanceRecords = new List<AttendanceRecord> { new() { StudentId = 3 } } }); break;
        }
        var previousStatus = fixture.Enrollments[0].Status;

        await Assert.ThrowsAsync<ConflictException>(() => fixture.Transfer(state == "same-class" ? 1 : 2));

        Assert.Equal(previousStatus, fixture.Enrollments[0].Status);
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Transfer_MentorActor_IsForbiddenBeforeLocking()
    {
        var fixture = new Fixture();
        fixture.Users[0].Role = UserRole.Mentor;
        await Assert.ThrowsAsync<ForbiddenAccessException>(fixture.Transfer);
        fixture.Context.Verify(context => context.ExecuteClassEnrollmentAsync(It.IsAny<long>(), It.IsAny<long>(),
            It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Transfer_ActorChangedWhileWaitingForLock_RechecksAuthorization()
    {
        var fixture = new Fixture();
        fixture.BeforeLock = () => fixture.Users[0].Role = UserRole.Student;
        await Assert.ThrowsAsync<ForbiddenAccessException>(fixture.Transfer);
        fixture.AssertNotSaved();
    }

    [Fact]
    public async Task Transfer_SessionStartsWhileWaitingForLock_RechecksClock()
    {
        var fixture = new Fixture();
        fixture.Sessions.Add(new Session
        {
            ClassId = 2,
            SessionDate = new DateOnly(2026, 10, 7),
            StartTime = new TimeOnly(10, 0)
        });
        fixture.BeforeLock = () => fixture.Clock.SetupGet(clock => clock.UtcNow)
            .Returns(new DateTime(2026, 10, 7, 3, 0, 0, DateTimeKind.Utc));
        await Assert.ThrowsAsync<ConflictException>(fixture.Transfer);
        fixture.AssertNotSaved();
    }

    [Fact]
    public async Task Transfer_MissingClass_ReturnsNotFoundWithoutWriting()
    {
        var fixture = new Fixture();
        fixture.Classes.RemoveAt(1);
        await Assert.ThrowsAsync<NotFoundException>(fixture.Transfer);
        fixture.AssertNotSaved();
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Transfer_TargetFillsOrParentClosesWhileWaiting_DoesNotMoveStudent(bool fills)
    {
        var fixture = new Fixture();
        fixture.BeforeLock = () =>
        {
            if (fills) fixture.Classes[1].Capacity = 0;
            else fixture.Classes[0].Course.Program.Status = ProgramStatus.Completed;
        };
        await Assert.ThrowsAsync<ConflictException>(fixture.Transfer);
        fixture.AssertNotSaved();
    }

    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Context { get; } = new();
        public Mock<IDateTimeService> Clock { get; } = new();
        public List<User> Users { get; } = [
            new() { Id = 10, Role = UserRole.Coordinator }, new() { Id = 3, Role = UserRole.Student }];
        public List<Class> Classes { get; } = [new() { Id = 1, CourseId = 9 }, new() { Id = 2, CourseId = 9 }];
        public List<Session> Sessions { get; } = [];
        public List<Enrollment> Enrollments { get; } = [new() { Id = 1, ClassId = 1, StudentId = 3, Status = EnrollmentStatus.Active }];
        public Action? BeforeLock { get; set; }
        private readonly Mock<ICurrentUserService> _currentUser = new();

        public Fixture()
        {
            var program = new Helix.Domain.Entities.Program { Id = 5, Status = ProgramStatus.Active };
            var course = new Course { Id = 9, Program = program, ProgramId = program.Id, Status = CourseStatus.Active };
            foreach (var item in Classes) item.Course = course;
            _currentUser.SetupGet(user => user.IsAuthenticated).Returns(true);
            _currentUser.SetupGet(user => user.UserId).Returns("10");
            Clock.SetupGet(clock => clock.UtcNow).Returns(new DateTime(2026, 10, 7, 2, 0, 0, DateTimeKind.Utc));
            Context.SetupGet(context => context.Users).Returns(MockDbSetFactory.Create(Users).Object);
            Context.SetupGet(context => context.Classes).Returns(MockDbSetFactory.Create(Classes).Object);
            Context.SetupGet(context => context.Sessions).Returns(MockDbSetFactory.Create(Sessions).Object);
            Context.SetupGet(context => context.Enrollments).Returns(MockDbSetFactory.Create(Enrollments).Object);
            Context.Setup(context => context.ExecuteClassEnrollmentAsync(10, 1, It.IsAny<long>(),
                    It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns(async (long _, long _, long _, Func<CancellationToken, Task> operation, CancellationToken token) =>
                {
                    BeforeLock?.Invoke();
                    await operation(token);
                });
        }

        public Task Transfer() => Transfer(2);
        public Task Transfer(long targetId) => new TransferStudentCommandHandler(Context.Object, _currentUser.Object, Clock.Object)
            .Handle(new TransferStudentCommand(3, 1, targetId), CancellationToken.None);

        public void AssertNotSaved()
        {
            Assert.Equal(EnrollmentStatus.Active, Enrollments[0].Status);
            Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }
    }
}
