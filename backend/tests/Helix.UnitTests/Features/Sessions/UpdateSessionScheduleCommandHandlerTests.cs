using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.Commands.UpdateSessionSchedule;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Sessions;

public class UpdateSessionScheduleCommandHandlerTests
{
    [Theory]
    [InlineData(ClassStatus.Upcoming, false)]
    [InlineData(ClassStatus.InProgress, false)]
    [InlineData(ClassStatus.InProgress, true)]
    public async Task UpdateSchedule_OpenClass_AllowsIndividualSessionChanges(ClassStatus classStatus, bool changeMentor)
    {
        // Arrange
        var updatedAt = new DateTimeOffset(2026, 9, 14, 10, 0, 0, TimeSpan.Zero);
        var coordinator = new User
        {
            Id = 1,
            FullName = "Coordinator",
            Role = UserRole.Coordinator,
            Status = UserStatus.Active
        };
        var mentor = new User
        {
            Id = 2,
            FullName = "Mentor",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };
        var program = new Helix.Domain.Entities.Program
        {
            Id = 3,
            CoordinatorId = 999
        };
        var course = new Course
        {
            Id = 4,
            ProgramId = program.Id,
            Program = program
        };
        var classEntity = new Class
        {
            Id = 5,
            Status = classStatus,
            Name = "Practice Class",
            CourseId = course.Id,
            Course = course,
            StartDate = new DateOnly(2026, 9, 1),
            EndDate = new DateOnly(2026, 12, 31)
        };
        var session = new Session
        {
            Id = 6,
            ClassId = classEntity.Id,
            Class = classEntity,
            MentorId = mentor.Id,
            Mentor = mentor,
            SessionDate = new DateOnly(2026, 9, 14),
            StartTime = new TimeOnly(19, 0),
            EndTime = new TimeOnly(20, 0),
            Status = SessionStatus.Upcoming,
            UpdatedAt = updatedAt
        };
        var substitute = new User { Id = 7, FullName = "Substitute", Role = UserRole.Mentor, Status = UserStatus.Active };
        var selectedMentor = changeMentor ? substitute : mentor;
        var users = new List<User> { coordinator, mentor, substitute };
        var sessions = new List<Session> { session };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(users).Object);
        context.SetupGet(item => item.Sessions).Returns(MockDbSetFactory.Create(sessions).Object);
        context.SetupGet(item => item.Classes).Returns(MockDbSetFactory.Create(new List<Class> { classEntity }).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(coordinator.Id.ToString());
        Classes.AcademicTestData.Prepare(context);
        var handler = new UpdateSessionScheduleCommandHandler(context.Object, currentUser.Object, Classes.AcademicTestData.Clock);
        var command = new UpdateSessionScheduleCommand(
            session.Id,
            selectedMentor.Id,
            session.SessionDate,
            session.StartTime,
            session.EndTime,
            "https://meet.google.com/example-room",
            updatedAt);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal("https://meet.google.com/example-room", session.MeetingLink);
        Assert.Equal(session.MeetingLink, result.MeetingLink);
        Assert.Same(selectedMentor, session.Mentor);
        Assert.Equal(selectedMentor.Id, result.MentorId);
        context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }
}
