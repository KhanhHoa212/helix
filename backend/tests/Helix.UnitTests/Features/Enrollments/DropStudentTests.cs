using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Enrollments.Commands.DropStudent;
using Helix.Application.Features.Enrollments.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Enrollments;

public class DropStudentTests
{
    [Theory]
    [InlineData(0, 1)]
    [InlineData(3, 0)]
    public void Validate_InvalidIds_RejectsRequest(long studentId, long classId)
    {
        var result = new DropStudentCommandValidator().Validate(new DropStudentCommand(studentId, classId));
        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_ReasonTooLong_RejectsRequest()
    {
        var reason = new string('x', DropStudentCommandValidator.MaxReasonLength + 1);
        var result = new DropStudentCommandValidator().Validate(new DropStudentCommand(3, 1, reason));
        Assert.False(result.IsValid);
    }

    [Theory]
    [InlineData(ClassStatus.Upcoming)]
    [InlineData(ClassStatus.InProgress)]
    public async Task Handle_ActiveEnrollmentInOpenClass_MarksDroppedAndKeepsRecord(ClassStatus status)
    {
        // Arrange
        var fixture = new Fixture(status);

        // Act
        await fixture.Drop();

        // Assert
        var enrollment = fixture.Enrollments.Single();
        Assert.Equal(EnrollmentStatus.Dropped, enrollment.Status);
        Assert.Equal(new DateTimeOffset(2026, 10, 7, 2, 0, 0, TimeSpan.Zero), enrollment.UnenrolledAt);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(ClassStatus.Completed)]
    [InlineData(ClassStatus.Archived)]
    public async Task Handle_FinishedClass_ThrowsConflictAndKeepsEnrollment(ClassStatus status)
    {
        var fixture = new Fixture(status);

        var ex = await Assert.ThrowsAsync<ConflictException>(fixture.Drop);

        Assert.Equal(EnrollmentConflictCodes.ClassClosed, ex.Code);
        fixture.AssertNotSaved();
    }

    [Fact]
    public async Task Handle_StudentNotActivelyEnrolled_ThrowsConflict()
    {
        var fixture = new Fixture(ClassStatus.InProgress);
        fixture.Enrollments.Single().Status = EnrollmentStatus.Transferred;

        var ex = await Assert.ThrowsAsync<ConflictException>(fixture.Drop);

        Assert.Equal(EnrollmentConflictCodes.NotEnrolled, ex.Code);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_ClassMissing_ThrowsNotFound()
    {
        var fixture = new Fixture(ClassStatus.InProgress);
        fixture.Classes.Clear();

        await Assert.ThrowsAsync<NotFoundException>(fixture.Drop);
        fixture.AssertNotSaved();
    }

    [Fact]
    public async Task Handle_MentorActor_IsForbiddenBeforeAnyLock()
    {
        var fixture = new Fixture(ClassStatus.InProgress);
        fixture.Users[0].Role = UserRole.Mentor;

        await Assert.ThrowsAsync<ForbiddenAccessException>(fixture.Drop);
        fixture.Context.Verify(c => c.ExecuteClassEnrollmentAsync(
            It.IsAny<long>(), It.IsAny<long>(), It.IsAny<long>(),
            It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Never);
        fixture.AssertNotSaved();
    }

    [Fact]
    public void AuditDetails_IncludeTrimmedReason()
    {
        var command = new DropStudentCommand(3, 1, "  Left the school  ");

        Assert.Equal("Enrollment.Dropped", command.AuditAction);
        Assert.Equal("1", command.AuditEntityId);
        Assert.EndsWith("Reason: Left the school", command.AuditDetails);
    }

    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Context { get; } = new();
        public List<User> Users { get; } = [new() { Id = 10, Role = UserRole.Coordinator }];
        public List<Class> Classes { get; }
        public List<Enrollment> Enrollments { get; } =
            [new() { Id = 1, ClassId = 1, StudentId = 3, Status = EnrollmentStatus.Active }];
        private readonly Mock<ICurrentUserService> _currentUser = new();
        private readonly Mock<IDateTimeService> _clock = new();

        public Fixture(ClassStatus classStatus)
        {
            Classes = [new() { Id = 1, CourseId = 9, Status = classStatus }];
            _currentUser.SetupGet(user => user.IsAuthenticated).Returns(true);
            _currentUser.SetupGet(user => user.UserId).Returns("10");
            _clock.SetupGet(clock => clock.UtcNow).Returns(new DateTime(2026, 10, 7, 2, 0, 0, DateTimeKind.Utc));
            Context.SetupGet(c => c.Users).Returns(() => MockDbSetFactory.Create(Users).Object);
            Context.SetupGet(c => c.Classes).Returns(() => MockDbSetFactory.Create(Classes).Object);
            Context.SetupGet(c => c.Enrollments).Returns(() => MockDbSetFactory.Create(Enrollments).Object);
            Context.Setup(c => c.ExecuteClassEnrollmentAsync(10, 1, 1,
                    It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, long _, long _, Func<CancellationToken, Task> operation, CancellationToken token) =>
                    operation(token));
        }

        public Task Drop() => new DropStudentCommandHandler(Context.Object, _currentUser.Object, _clock.Object)
            .Handle(new DropStudentCommand(3, 1), CancellationToken.None);

        public void AssertNotSaved()
        {
            Assert.Equal(EnrollmentStatus.Active, Enrollments.Single().Status);
            Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }
    }
}
