using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.Queries.GetSessions;
using Helix.Application.Features.Sessions.Queries.GetSessionById;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Sessions;

public class GetSessionsQueryHandlerTests
{
    [Theory]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Admin)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    public async Task ClassSessionNumber_UsesWholeClassHistoryAcrossWeekStatusMentorAndPageFilters(UserRole role)
    {
        var actor = new User { Id = 99, Role = role, Status = UserStatus.Active };
        var currentMentor = new User { Id = 99, FullName = "Current mentor" };
        var formerMentor = new User { Id = 66, FullName = "Former mentor" };
        var group = CreateClass(10, "Class A", 99);
        group.Enrollments.Add(new Enrollment { ClassId = group.Id, StudentId = 99, Status = EnrollmentStatus.Active });
        var sessions = Enumerable.Range(1, 12).Select(index =>
        {
            var session = CreateSession(index, group, index < 8 ? formerMentor : currentMentor,
                new DateOnly(2026, 10, index));
            session.Status = index < 8 ? SessionStatus.Done : SessionStatus.Upcoming;
            return session;
        }).ToList();
        var cancelled = CreateSession(100, group, currentMentor, new DateOnly(2026, 9, 1));
        cancelled.Status = SessionStatus.Cancelled;
        sessions.Add(cancelled);
        sessions.Add(CreateSession(200, CreateClass(20, "Other class", 99), currentMentor, new DateOnly(2026, 9, 1)));
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create<User>([actor]).Object);
        context.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create(sessions).Object);
        context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(group.Enrollments.ToList()).Object);
        var current = Mock.Of<ICurrentUserService>(c => c.IsAuthenticated && c.UserId == "99");
        var clock = Mock.Of<IDateTimeService>();
        var handler = new GetSessionsQueryHandler(context.Object, current, clock);
        var filter = new GetSessionsQuery(ClassId: 10, FromDate: new(2026, 10, 8), ToDate: new(2026, 10, 10),
            Status: SessionStatus.Upcoming, ExcludeCancelled: true);
        var week = await handler.Handle(filter, default);
        var secondPage = await handler.Handle(filter with { PageSize = 1, PageNumber = 2 }, default);
        var detailHandler = new GetSessionByIdQueryHandler(context.Object, current, clock);
        var detail = await detailHandler.Handle(new(10), default);
        var cancelledDetail = await detailHandler.Handle(new(100), default);
        Assert.Equal(new int?[] { 8, 9, 10 }, week.Items.Select(s => s.ClassSessionNumber));
        Assert.Equal(9, Assert.Single(secondPage.Items).ClassSessionNumber);
        Assert.Equal(10, detail.ClassSessionNumber);
        Assert.Null(cancelledDetail.ClassSessionNumber);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    public async Task Handle_ExcludeCancelled_FiltersBeforePagingAndPreservesHistory(UserRole role)
    {
        var actor = new User { Id = 99, Role = role, Status = UserStatus.Active };
        var mentor = new User { Id = 99, FullName = "Mentor" };
        var group = CreateClass(10, "Class A", 99);
        group.Enrollments.Add(new Enrollment { StudentId = 99, Status = EnrollmentStatus.Active });
        var sessions = Enumerable.Range(1, 24).Select(index =>
        {
            var session = CreateSession(index, group, mentor, new DateOnly(2026, 10, 1).AddDays(index));
            session.Status = index <= 12 ? SessionStatus.Cancelled
                : index == 24 ? SessionStatus.Done : SessionStatus.Upcoming;
            return session;
        }).ToList();
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create<User>([actor]).Object);
        context.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create(sessions).Object);
        var current = new Mock<ICurrentUserService>();
        current.SetupGet(c => c.IsAuthenticated).Returns(true);
        current.SetupGet(c => c.UserId).Returns("99");
        var handler = new GetSessionsQueryHandler(context.Object, current.Object, Mock.Of<IDateTimeService>());

        var first = await handler.Handle(new(ClassId: 10, PageSize: 10, ExcludeCancelled: true), default);
        var second = await handler.Handle(new(ClassId: 10, PageNumber: 2, PageSize: 10, ExcludeCancelled: true), default);
        var history = await handler.Handle(new(ClassId: 10, Status: SessionStatus.Cancelled), default);
        var contradictory = await handler.Handle(new(ClassId: 10, Status: SessionStatus.Cancelled, ExcludeCancelled: true), default);

        Assert.Equal(12, first.TotalCount);
        Assert.Equal(2, first.TotalPages);
        Assert.Equal(Enumerable.Range(13, 10).Select(id => (long)id), first.Items.Select(s => s.Id));
        Assert.Equal(new long[] { 23, 24 }, second.Items.Select(s => s.Id));
        Assert.Equal(SessionStatus.Done, second.Items.Last().Status);
        Assert.Equal(12, history.TotalCount);
        Assert.All(history.Items, s => Assert.Equal(SessionStatus.Cancelled, s.Status));
        Assert.Empty(contradictory.Items);
        Assert.Equal(0, contradictory.TotalCount);
        Assert.Equal(12, sessions.Count(s => s.Status == SessionStatus.Cancelled));
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(UserRole.Coordinator, 3)]
    [InlineData(UserRole.Student, 2)]
    public async Task AcademicCounts_ListAndDetail_RespectAssignmentVisibility(UserRole role, int expected)
    {
        var actor = new User { Id = 99, Role = role, Status = UserStatus.Active };
        var classEntity = CreateClass(10, "Class A", 1);
        var session = CreateSession(100, classEntity, new User { Id = 2, FullName = "Mentor" }, new DateOnly(2026, 9, 15));
        classEntity.Enrollments.Add(new Enrollment { StudentId = 99, ClassId = 10, Status = EnrollmentStatus.Active });
        session.Assignments.Add(new Assignment { Id = 1, Status = AssignmentStatus.Draft });
        session.Assignments.Add(new Assignment { Id = 2, Status = AssignmentStatus.Published });
        session.Assignments.Add(new Assignment { Id = 3, Status = AssignmentStatus.Closed });
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(x => x.Users).Returns(MockDbSetFactory.Create<User>([actor]).Object);
        context.SetupGet(x => x.Sessions).Returns(MockDbSetFactory.Create<Session>([session]).Object);
        context.SetupGet(x => x.Enrollments).Returns(MockDbSetFactory.Create(classEntity.Enrollments.ToList()).Object);
        var current = new Mock<ICurrentUserService>();
        current.SetupGet(x => x.IsAuthenticated).Returns(true);
        current.SetupGet(x => x.UserId).Returns("99");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(x => x.UtcNow).Returns(new DateTime(2026, 9, 15, 8, 0, 0, DateTimeKind.Utc));

        var list = await new GetSessionsQueryHandler(context.Object, current.Object, clock.Object).Handle(new(), default);
        var detail = await new GetSessionByIdQueryHandler(context.Object, current.Object, clock.Object).Handle(new(100), default);

        Assert.Equal(expected, Assert.Single(list.Items).AssignmentsCount);
        Assert.Equal(expected, detail.AssignmentsCount);
    }

    [Fact]
    public async Task GetSessions_WhenCoordinatorDidNotCreatePrograms_ReturnsAllSessions()
    {
        // Arrange
        var coordinator = new User
        {
            Id = 99,
            Role = UserRole.Coordinator,
            Status = UserStatus.Active
        };
        var mentor = new User
        {
            Id = 2,
            FullName = "Mentor A",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };
        var firstClass = CreateClass(10, "Class A", programCoordinatorId: 1);
        var secondClass = CreateClass(20, "Class B", programCoordinatorId: 2);
        var sessions = new List<Session>
        {
            CreateSession(100, firstClass, mentor, new DateOnly(2026, 9, 15)),
            CreateSession(200, secondClass, mentor, new DateOnly(2026, 9, 16))
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users)
            .Returns(MockDbSetFactory.Create(new List<User> { coordinator }).Object);
        context.SetupGet(item => item.Sessions)
            .Returns(MockDbSetFactory.Create(sessions).Object);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(coordinator.Id.ToString());
        var clock = new Mock<IDateTimeService>();
        var handler = new GetSessionsQueryHandler(
            context.Object,
            currentUser.Object,
            clock.Object);

        // Act
        var result = await handler.Handle(new GetSessionsQuery(), CancellationToken.None);

        // Assert
        Assert.Equal(2, result.TotalCount);
        Assert.Collection(
            result.Items,
            item => Assert.Equal(firstClass.Id, item.ClassId),
            item => Assert.Equal(secondClass.Id, item.ClassId));
    }

    [Fact]
    public async Task GetSessions_WhenActorIsAdmin_ReturnsAllSessions()
    {
        // Arrange
        var admin = new User
        {
            Id = 88,
            Role = UserRole.Admin,
            Status = UserStatus.Active
        };
        var mentor = new User
        {
            Id = 2,
            FullName = "Mentor A",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };
        var firstClass = CreateClass(10, "Class A", programCoordinatorId: 1);
        var secondClass = CreateClass(20, "Class B", programCoordinatorId: 2);
        var sessions = new List<Session>
        {
            CreateSession(100, firstClass, mentor, new DateOnly(2026, 9, 15)),
            CreateSession(200, secondClass, mentor, new DateOnly(2026, 9, 16))
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users)
            .Returns(MockDbSetFactory.Create(new List<User> { admin }).Object);
        context.SetupGet(item => item.Sessions)
            .Returns(MockDbSetFactory.Create(sessions).Object);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(admin.Id.ToString());
        var clock = new Mock<IDateTimeService>();
        var handler = new GetSessionsQueryHandler(
            context.Object,
            currentUser.Object,
            clock.Object);

        // Act
        var result = await handler.Handle(new GetSessionsQuery(), CancellationToken.None);

        // Assert
        Assert.Equal(2, result.TotalCount);
        Assert.Collection(
            result.Items,
            item => Assert.Equal(firstClass.Id, item.ClassId),
            item => Assert.Equal(secondClass.Id, item.ClassId));
    }

    [Fact]
    public async Task GetSessions_WithAcademicAndMentorFilters_ReturnsMatchingSessions()
    {
        // Arrange
        var coordinator = new User { Id = 99, Role = UserRole.Coordinator, Status = UserStatus.Active };
        var firstMentor = new User { Id = 2, FullName = "Mentor A" };
        var secondMentor = new User { Id = 3, FullName = "Mentor B" };
        var firstClass = CreateClass(10, "Class A", programCoordinatorId: 1);
        var secondClass = CreateClass(20, "Class B", programCoordinatorId: 2);
        var sessions = new List<Session>
        {
            CreateSession(100, firstClass, firstMentor, new DateOnly(2026, 9, 15)),
            CreateSession(200, secondClass, secondMentor, new DateOnly(2026, 9, 16))
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users)
            .Returns(MockDbSetFactory.Create(new List<User> { coordinator }).Object);
        context.SetupGet(item => item.Sessions)
            .Returns(MockDbSetFactory.Create(sessions).Object);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(coordinator.Id.ToString());
        var handler = new GetSessionsQueryHandler(
            context.Object,
            currentUser.Object,
            Mock.Of<IDateTimeService>());

        // Act
        var result = await handler.Handle(
            new GetSessionsQuery(
                CourseId: secondClass.CourseId,
                ProgramId: secondClass.Course.ProgramId,
                MentorId: secondMentor.Id),
            CancellationToken.None);

        // Assert
        var item = Assert.Single(result.Items);
        Assert.Equal(secondClass.Id, item.ClassId);
        Assert.Equal(secondMentor.Id, item.MentorId);
    }

    [Fact]
    public async Task GetSessions_NotEndedOnly_IncludesLiveAndFutureExcludesEndedAndRetainsHistory()
    {
        var actor = new User { Id = 99, Role = UserRole.Coordinator, Status = UserStatus.Active };
        var mentor = new User { Id = 2, FullName = "Mentor" };
        var group = CreateClass(10, "Class A", 1);
        var day = new DateOnly(2026, 9, 15);
        var live = CreateSession(1, group, mentor, day); // 19:00–20:00 VN
        var ended = CreateSession(2, group, mentor, day);
        ended.StartTime = new TimeOnly(18, 0);
        ended.EndTime = new TimeOnly(19, 30); // exact end boundary
        var stale = CreateSession(3, group, mentor, day.AddDays(-1));
        var future = CreateSession(4, group, mentor, day.AddDays(1));
        var cancelled = CreateSession(5, group, mentor, day.AddDays(1));
        cancelled.Status = SessionStatus.Cancelled;
        var done = CreateSession(6, group, mentor, day.AddDays(1));
        done.Status = SessionStatus.Done;
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create<User>([actor]).Object);
        context.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create<Session>([future, done, ended, stale, live, cancelled]).Object);
        var current = new Mock<ICurrentUserService>();
        current.SetupGet(c => c.IsAuthenticated).Returns(true);
        current.SetupGet(c => c.UserId).Returns("99");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 9, 15, 12, 30, 0, DateTimeKind.Utc));
        var handler = new GetSessionsQueryHandler(context.Object, current.Object, clock.Object);

        var first = await handler.Handle(new(ClassId: 10, Status: SessionStatus.Upcoming, PageSize: 1, NotEndedOnly: true), default);
        var second = await handler.Handle(new(ClassId: 10, Status: SessionStatus.Upcoming, PageNumber: 2, PageSize: 1, NotEndedOnly: true), default);
        var history = await handler.Handle(new(ClassId: 10), default);
        var notStarted = await handler.Handle(new(ClassId: 10, Status: SessionStatus.Upcoming, NotStartedOnly: true), default);

        Assert.Equal(2, first.TotalCount);
        Assert.Equal(live.Id, Assert.Single(first.Items).Id);
        Assert.Equal(future.Id, Assert.Single(second.Items).Id);
        Assert.Equal(6, history.TotalCount);
        Assert.Equal(future.Id, Assert.Single(notStarted.Items).Id);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task GetSessions_WhenStudentViewsFutureOnlineSession_ReturnsMeetingLinkImmediatelyAndHidesCancelledLink()
    {
        var student = new User { Id = 3, Role = UserRole.Student, Status = UserStatus.Active };
        var mentor = new User { Id = 2, FullName = "Mentor A" };
        var group = CreateClass(10, "Class A", programCoordinatorId: 1);
        group.Enrollments.Add(new Enrollment { ClassId = group.Id, StudentId = student.Id, Status = EnrollmentStatus.Active });
        var onlineFuture = CreateSession(1, group, mentor, new DateOnly(2026, 9, 15));
        onlineFuture.MeetingLink = "https://meet.google.com/abc-defg-hij";
        var offlineFuture = CreateSession(2, group, mentor, new DateOnly(2026, 9, 16));
        var cancelledWithLink = CreateSession(3, group, mentor, new DateOnly(2026, 9, 17));
        cancelledWithLink.Status = SessionStatus.Cancelled;
        cancelledWithLink.MeetingLink = "https://meet.google.com/old-room-xyz";

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create<User>([student]).Object);
        context.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create<Session>([onlineFuture, offlineFuture, cancelledWithLink]).Object);
        var current = new Mock<ICurrentUserService>();
        current.SetupGet(c => c.IsAuthenticated).Returns(true);
        current.SetupGet(c => c.UserId).Returns("3");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 9, 10, 8, 0, 0, DateTimeKind.Utc));

        var handler = new GetSessionsQueryHandler(context.Object, current.Object, clock.Object);
        var result = await handler.Handle(new(ClassId: 10), default);
        Assert.Equal("https://meet.google.com/abc-defg-hij", result.Items.Single(x => x.Id == 1).MeetingLink);
        Assert.True(result.Items.Single(x => x.Id == 1).HasMeetingLink);
        Assert.Null(result.Items.Single(x => x.Id == 2).MeetingLink);
        Assert.False(result.Items.Single(x => x.Id == 2).HasMeetingLink);
        Assert.Null(result.Items.Single(x => x.Id == 3).MeetingLink);
        Assert.False(result.Items.Single(x => x.Id == 3).HasMeetingLink);
    }

    private static Class CreateClass(long id, string name, long programCoordinatorId)
    {
        var program = new Helix.Domain.Entities.Program
        {
            Id = id,
            CoordinatorId = programCoordinatorId
        };
        var course = new Course
        {
            Id = id,
            ProgramId = program.Id,
            Program = program
        };
        return new Class
        {
            Id = id,
            Name = name,
            CourseId = course.Id,
            Course = course
        };
    }

    private static Session CreateSession(
        long id,
        Class classEntity,
        User mentor,
        DateOnly date) => new()
        {
            Id = id,
            ClassId = classEntity.Id,
            Class = classEntity,
            MentorId = mentor.Id,
            Mentor = mentor,
            SessionDate = date,
            StartTime = new TimeOnly(19, 0),
            EndTime = new TimeOnly(20, 0),
            Status = SessionStatus.Upcoming
        };
}
