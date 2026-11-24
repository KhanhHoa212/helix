using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Queries.GetClassDetail;
using Helix.Application.Features.Classes.Queries.GetClasses;
using Helix.Application.Features.Courses.Queries.GetCourseById;
using Helix.Application.Features.Courses.Queries.GetCourses;
using Helix.Application.Features.Programs.Queries.GetProgramById;
using Helix.Application.Features.Sessions.Queries.GetSessions;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Common;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

public class NextActivityProjectionTests
{
    [Theory]
    [InlineData(0, 3)]
    [InlineData(1, 4)]
    public async Task Handle_AtVietnamMidnight_ExcludesPastPendingAndCancelledSessions(int secondsAfterBoundary, long expectedNextId)
    {
        // 17:30 UTC = 00:30 the next day in Vietnam; the boundary is inclusive.
        var clock = new FrozenClock { UtcNow = new DateTime(2026, 9, 20, 17, 30, 0, DateTimeKind.Utc).AddSeconds(secondsAfterBoundary) };
        var program = new Helix.Domain.Entities.Program { Id = 1, Name = "Hope English" };
        var course = new Course { Id = 2, ProgramId = 1, Program = program, Name = "English" };
        var mentor = new User { Id = 9, FullName = "Mentor" };
        var target = new Class { Id = 10, CourseId = 2, Course = course, Name = "ELE-01", MentorId = 9, Mentor = mentor };
        program.Courses.Add(course);
        course.Classes.Add(target);
        var today = new DateOnly(2026, 9, 21);
        var sessions = new List<Session>
        {
            Session(1, today.AddDays(-1), new TimeOnly(19, 0), SessionStatus.Upcoming),
            Session(2, today, new TimeOnly(0, 10), SessionStatus.Upcoming),
            Session(3, today, new TimeOnly(0, 30), SessionStatus.Upcoming),
            Session(4, today, new TimeOnly(1, 0), SessionStatus.Upcoming),
            Session(5, today, new TimeOnly(0, 40), SessionStatus.Cancelled)
        };
        foreach (var session in sessions) { session.Class = target; session.Mentor = mentor; target.Sessions.Add(session); }
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Classes).Returns(new List<Class> { target }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Courses).Returns(new List<Course> { course }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Programs).Returns(new List<Helix.Domain.Entities.Program> { program }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Enrollments).Returns(new List<Enrollment>().BuildMockDbSet().Object);
        context.SetupGet(c => c.Sessions).Returns(sessions.BuildMockDbSet().Object);

        var detail = await new GetClassDetailQueryHandler(context.Object, clock, Helix.UnitTests.TestSupport.ClassReadTestActor.Configure(context)).Handle(new(10), CancellationToken.None);
        var directory = await new GetClassesQueryHandler(context.Object, clock, Helix.UnitTests.TestSupport.ClassReadTestActor.Configure(context)).Handle(new(), CancellationToken.None);
        var courseDetail = await new GetCourseByIdQueryHandler(context.Object, clock, TestActors.CurrentUser(UserRole.Coordinator).Object).Handle(new(2), CancellationToken.None);
        var courseDirectory = await new GetCoursesQueryHandler(context.Object, clock, TestActors.CurrentUser(UserRole.Coordinator).Object).Handle(new(), CancellationToken.None);
        var programDetail = await new GetProgramByIdQueryHandler(context.Object, clock, TestActors.CurrentUser(UserRole.Coordinator).Object).Handle(new(1), CancellationToken.None);

        var expected = sessions.Single(s => s.Id == expectedNextId);
        Assert.Equal(expectedNextId, detail.UpcomingSessions.First().Id);
        Assert.Equal(4, detail.UpcomingSessionsCount); // Status counts retain past pending records.
        Assert.Equal(expected.SessionDate, directory.Items.Single().NextSessionDate);
        Assert.Equal(expected.StartTime, directory.Items.Single().NextSessionStartTime);
        Assert.Equal(expected.StartTime, courseDetail.Classes.Single().NextSessionStartTime);
        Assert.Equal(expected.StartTime, courseDirectory.Items.Single().NextSessionStartTime);
        Assert.Equal(expected.StartTime, programDetail.NextSessionStartTime);
        Assert.All(sessions.Where(s => s.Id <= 4), s => Assert.Equal(SessionStatus.Upcoming, s.Status));

        var actor = new User { Id = 7, Role = UserRole.Coordinator, Status = UserStatus.Active };
        context.SetupGet(c => c.Users).Returns(new List<User> { actor }.BuildMockDbSet().Object);
        var current = new Mock<ICurrentUserService>();
        current.SetupGet(c => c.IsAuthenticated).Returns(true);
        current.SetupGet(c => c.UserId).Returns("7");
        var activity = await new GetSessionsQueryHandler(context.Object, current.Object, clock)
            .Handle(new(Status: SessionStatus.Upcoming, NotStartedOnly: true), CancellationToken.None);
        Assert.Equal(expectedNextId, activity.Items.First().Id);
        Assert.Equal(secondsAfterBoundary == 0 ? 2 : 1, activity.TotalCount);
    }

    private static Session Session(long id, DateOnly date, TimeOnly start, SessionStatus status) => new()
    {
        Id = id, ClassId = 10, MentorId = 9, SessionDate = date,
        StartTime = start, EndTime = start.AddHours(1), Status = status
    };
}
