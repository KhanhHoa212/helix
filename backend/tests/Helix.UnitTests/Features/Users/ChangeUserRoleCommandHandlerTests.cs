using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users.Commands.ChangeUserRole;
using Helix.Application.Features.Users;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Users;

public class ChangeUserRoleCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<ICurrentUserService> _currentUserMock = new();
    private readonly Mock<IAuditScope> _auditScopeMock = new();

    private ChangeUserRoleCommandHandler CreateHandler(string? currentUserId = null)
    {
        _currentUserMock.Setup(c => c.UserId).Returns(currentUserId);
        _auditScopeMock.SetupProperty(s => s.Current, new AuditLog());
        return new ChangeUserRoleCommandHandler(_contextMock.Object, _currentUserMock.Object, _auditScopeMock.Object);
    }

    private void SetupAcademicLinks(
        List<Class>? classes = null,
        List<Session>? sessions = null,
        List<Enrollment>? enrollments = null)
    {
        _contextMock.Setup(c => c.Classes).Returns((classes ?? []).BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Sessions).Returns((sessions ?? []).BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Enrollments).Returns((enrollments ?? []).BuildMockDbSet().Object);
    }

    private void SetupUsers(List<User> users)
    {
        SetupAcademicLinks();
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        // The admin-roster lock runs the guarded save inline in unit tests (no database).
        _contextMock.Setup(c => c.ExecuteWithAdminRosterLockAsync(
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task>, CancellationToken>((operation, token) => operation(token));
    }

    [Fact]
    public async Task Handle_PromotingMentorToCoordinator_Succeeds()
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
            new() { Id = 2, FullName = "Mentor", Email = "m@helix.com", Role = UserRole.Mentor, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "1");

        // Act
        var result = await handler.Handle(new ChangeUserRoleCommand(2, UserRole.Coordinator), CancellationToken.None);

        // Assert
        Assert.Equal(UserRole.Coordinator, result.Role);
    }

    [Fact]
    public async Task Handle_WhenRoleUnchanged_ReturnsDtoWithoutSaving()
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "1");

        // Act — assigning yourself the role you already have is a no-op, not a conflict.
        var result = await handler.Handle(new ChangeUserRoleCommand(1, UserRole.Admin), CancellationToken.None);

        // Assert
        Assert.Equal(UserRole.Admin, result.Role);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_ChangingOwnRole_ThrowsConflictException()
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "1");

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new ChangeUserRoleCommand(1, UserRole.Mentor), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_DemotingLastActiveAdmin_ThrowsConflictException()
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Only Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "2");

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new ChangeUserRoleCommand(1, UserRole.Mentor), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenRoleChanges_RecordsOldToNewRoleInAuditScope()
    {
        // Arrange
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
            new() { Id = 2, FullName = "Mentor", Email = "m@helix.com", Role = UserRole.Mentor, Status = UserStatus.Active }
        });
        var handler = CreateHandler(currentUserId: "1");

        // Act
        await handler.Handle(new ChangeUserRoleCommand(2, UserRole.Coordinator), CancellationToken.None);

        // Assert
        Assert.Equal("Role: Mentor -> Coordinator", _auditScopeMock.Object.Current!.Details);
    }

    private User ArrangeTarget(UserRole role)
    {
        var target = new User { Id = 2, FullName = "Target", Email = "t@helix.com", Role = role, Status = UserStatus.Active };
        SetupUsers(new List<User>
        {
            new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
            target,
        });
        return target;
    }

    [Theory]
    [InlineData(ClassStatus.Upcoming)]
    [InlineData(ClassStatus.InProgress)]
    public async Task Handle_WhenMentorStillAssignedToActiveClass_ThrowsConflictAndKeepsRole(ClassStatus status)
    {
        // Arrange
        var target = ArrangeTarget(UserRole.Mentor);
        SetupAcademicLinks(classes: [new Class { Id = 21, MentorId = 2, Status = status }]);
        var handler = CreateHandler(currentUserId: "1");

        // Act
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new ChangeUserRoleCommand(2, UserRole.Coordinator), CancellationToken.None));

        // Assert
        Assert.Contains("1 active class(es)", ex.Message);
        Assert.Equal(UserConflictCodes.MentorStillTeaching, ex.Code);
        Assert.Equal(UserRole.Mentor, target.Role);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenMentorHasUpcomingSession_ThrowsConflict()
    {
        // Arrange
        ArrangeTarget(UserRole.Mentor);
        SetupAcademicLinks(sessions: [new Session { Id = 5, MentorId = 2, Status = SessionStatus.Upcoming }]);
        var handler = CreateHandler(currentUserId: "1");

        // Act
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new ChangeUserRoleCommand(2, UserRole.Student), CancellationToken.None));

        // Assert
        Assert.Contains("1 upcoming session(s)", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenMentorOnlyHasFinishedWork_ChangesRole()
    {
        // Arrange
        var target = ArrangeTarget(UserRole.Mentor);
        SetupAcademicLinks(
            classes:
            [
                new Class { Id = 21, MentorId = 2, Status = ClassStatus.Completed },
                new Class { Id = 22, MentorId = 2, Status = ClassStatus.Archived },
            ],
            sessions:
            [
                new Session { Id = 5, MentorId = 2, Status = SessionStatus.Done },
                new Session { Id = 6, MentorId = 2, Status = SessionStatus.Cancelled },
            ]);
        var handler = CreateHandler(currentUserId: "1");

        // Act
        await handler.Handle(new ChangeUserRoleCommand(2, UserRole.Coordinator), CancellationToken.None);

        // Assert
        Assert.Equal(UserRole.Coordinator, target.Role);
    }

    [Fact]
    public async Task Handle_WhenStudentHasActiveEnrollment_ThrowsConflictAndKeepsRole()
    {
        // Arrange
        var target = ArrangeTarget(UserRole.Student);
        SetupAcademicLinks(enrollments: [new Enrollment { Id = 7, StudentId = 2, Status = EnrollmentStatus.Active, Class = new Class { Status = ClassStatus.InProgress } }]);
        var handler = CreateHandler(currentUserId: "1");

        // Act
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new ChangeUserRoleCommand(2, UserRole.Mentor), CancellationToken.None));

        // Assert
        Assert.Contains("1 active class enrollment(s)", ex.Message);
        Assert.Equal(UserConflictCodes.StudentStillEnrolled, ex.Code);
        Assert.Equal(UserRole.Student, target.Role);
    }

    [Fact]
    public async Task Handle_WhenStudentEnrollmentsAreClosed_ChangesRole()
    {
        // Arrange
        var target = ArrangeTarget(UserRole.Student);
        SetupAcademicLinks(enrollments:
        [
            new Enrollment { Id = 7, StudentId = 2, Status = EnrollmentStatus.Transferred },
            new Enrollment { Id = 8, StudentId = 2, Status = EnrollmentStatus.Dropped },
            // Still Active, but in a finished class: history, not a seat the student holds.
            new Enrollment { Id = 9, StudentId = 2, Status = EnrollmentStatus.Active, Class = new Class { Status = ClassStatus.Completed } },
        ]);
        var handler = CreateHandler(currentUserId: "1");

        // Act
        await handler.Handle(new ChangeUserRoleCommand(2, UserRole.Mentor), CancellationToken.None);

        // Assert
        Assert.Equal(UserRole.Mentor, target.Role);
    }
}
