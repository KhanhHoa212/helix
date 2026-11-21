using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Queries.GetClassDetail;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;
using Helix.UnitTests.Common;

namespace Helix.UnitTests.Features.Classes;

using Program = Helix.Domain.Entities.Program;

public class GetClassDetailQueryHandlerTests
{
    [Fact]
    public async Task Handle_WithManySessions_ReturnsCountsAndBoundedUpcomingPreview()
    {
        // Arrange
        var program = new Program { Id = 1, Name = "Hope English" };
        var course = new Course
        {
            Id = 10,
            ProgramId = program.Id,
            Program = program,
            Name = "Elementary English"
        };
        var targetClass = new Class
        {
            Id = 100,
            CourseId = course.Id,
            Course = course,
            Name = "ELE-01",
            Capacity = 30,
            Enrollments = new List<Enrollment>
            {
                new() { Id = 1, Status = EnrollmentStatus.Active },
                new() { Id = 2, Status = EnrollmentStatus.Dropped }
            },
            ScheduleSlots = new List<ClassScheduleSlot>
            {
                new(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(20, 30)),
                new(DayOfWeek.Wednesday, new TimeOnly(19, 0), new TimeOnly(20, 30))
            },
            Sessions = new List<Session>
            {
                CreateSession(1, new DateOnly(2026, 9, 24), SessionStatus.Upcoming),
                CreateSession(2, new DateOnly(2026, 9, 21), SessionStatus.Upcoming),
                CreateSession(3, new DateOnly(2026, 9, 23), SessionStatus.Upcoming),
                CreateSession(4, new DateOnly(2026, 9, 22), SessionStatus.Upcoming),
                CreateSession(5, new DateOnly(2026, 9, 10), SessionStatus.Done),
                CreateSession(6, new DateOnly(2026, 9, 12), SessionStatus.Cancelled)
            }
        };

        targetClass.Mentor = new User { Id = 7, FullName = "Default mentor" };
        targetClass.MentorId = 7;
        var nextSession = targetClass.Sessions.Single(s => s.Id == 2);
        nextSession.MentorId = 8;
        nextSession.Mentor = new User { Id = 8, FullName = "Covering mentor" };
        nextSession.Title = "Reading strategies";

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);
        context.SetupGet(item => item.Enrollments)
            .Returns(new List<Enrollment>().BuildMockDbSet().Object);
        context.SetupGet(item => item.Sessions).Returns(targetClass.Sessions.BuildMockDbSet().Object);
        context.SetupGet(item => item.Materials).Returns(new List<Material>().BuildMockDbSet().Object);
        var handler = new GetClassDetailQueryHandler(context.Object, new FrozenClock(), Helix.UnitTests.TestSupport.ClassReadTestActor.Configure(context));

        // Act
        var result = await handler.Handle(new GetClassDetailQuery(targetClass.Id), CancellationToken.None);

        // Assert
        Assert.Equal(1, result.ActiveEnrollmentsCount);
        Assert.Equal(6, result.SessionsCount);
        Assert.Equal(4, result.UpcomingSessionsCount);
        Assert.Equal(1, result.CompletedSessionsCount);
        Assert.Equal(1, result.CancelledSessionsCount);
        Assert.Equal(5, result.NonCancelledSessionsCount);
        Assert.Equal(new long[] { 2, 4, 3 }, result.UpcomingSessions.Select(session => session.Id));
        Assert.Equal("Default mentor", result.Mentor!.FullName);
        Assert.Equal(8, result.UpcomingSessions[0].MentorId);
        Assert.Equal("Covering mentor", result.UpcomingSessions[0].MentorName);
        Assert.Equal("Reading strategies", result.UpcomingSessions[0].Title);
        Assert.NotNull(result.ScheduleSlots);
        Assert.Equal(2, result.ScheduleSlots!.Count);
        Assert.Equal(DayOfWeek.Monday, result.ScheduleSlots[0].DayOfWeek);
        Assert.False(result.CanDeletePermanently);
    }

    [Theory]
    [InlineData(UserRole.Admin, true)]
    [InlineData(UserRole.Coordinator, false)] // Coordinators archive; hard delete is Admin-only.
    public async Task Handle_WhenUpcomingClassHasNoHistory_OffersPermanentDeleteOnlyToAdmin(UserRole role, bool expected)
    {
        var program = new Program { Id = 1, Name = "Hope English" };
        var course = new Course
        {
            Id = 10,
            ProgramId = program.Id,
            Program = program,
            Name = "Elementary English"
        };
        var targetClass = new Class
        {
            Id = 100,
            CourseId = course.Id,
            Course = course,
            Name = "Draft delivery class",
            Status = ClassStatus.Upcoming,
            MentorId = 7,
            StartDate = new DateOnly(2026, 10, 1),
            EndDate = new DateOnly(2026, 12, 1),
            SchedulePattern = "T2 (18:00 - 19:30)",
            ScheduleSlots =
            [
                new ClassScheduleSlot(
                    DayOfWeek.Monday,
                    new TimeOnly(18, 0),
                    new TimeOnly(19, 30))
            ]
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);
        context.SetupGet(item => item.Enrollments)
            .Returns(new List<Enrollment>().BuildMockDbSet().Object);
        context.SetupGet(item => item.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        context.SetupGet(item => item.Materials).Returns(new List<Material>().BuildMockDbSet().Object);
        var handler = new GetClassDetailQueryHandler(context.Object, new FrozenClock(), Helix.UnitTests.TestSupport.ClassReadTestActor.Configure(context, role));

        var result = await handler.Handle(new GetClassDetailQuery(targetClass.Id), CancellationToken.None);

        Assert.Equal(expected, result.CanDeletePermanently);
    }

    private static Session CreateSession(long id, DateOnly date, SessionStatus status) => new()
    {
        Id = id,
        ClassId = 100,
        SessionDate = date,
        StartTime = new TimeOnly(19, 0),
        EndTime = new TimeOnly(20, 30),
        Status = status
    };
}
