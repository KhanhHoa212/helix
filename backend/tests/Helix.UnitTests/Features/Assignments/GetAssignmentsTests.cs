using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Queries.GetAssignments;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class GetAssignmentsTests
{
    private static readonly DateTime Now = new(2026, 9, 13, 0, 0, 0, DateTimeKind.Utc);

    [Fact]
    public async Task Handle_MoreThanOneHundredAssignments_SearchAndPagingReachLastItem()
    {
        var handler = CreateHandler(out var context);
        var group = new Class { Id = 10, Name = "Class A", MentorId = 2 };
        var skill = new SkillArea { Id = 1, Name = "Writing" };
        context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(Enumerable.Range(1, 121)
            .Select(i => CreateAssignment(i, AssignmentStatus.Published, Now.AddDays(1), group, skill)).ToList()).Object);

        var last = await handler.Handle(new(PageNumber: 7, PageSize: 20), CancellationToken.None);
        var searched = await handler.Handle(new(Search: "assignment 121"), CancellationToken.None);

        Assert.Equal(121, last.TotalCount);
        Assert.Equal(121, Assert.Single(last.Items).Id);
        Assert.Equal(121, Assert.Single(searched.Items).Id);
    }

    [Theory]
    [InlineData("pending", 1)]
    [InlineData("submitted", 2)]
    [InlineData("graded", 3)]
    public async Task Handle_StudentStateFilter_UsesLatestOwnAttemptAndUnpagedCounts(string state, int expectedId)
    {
        var student = new User { Id = 3, Role = UserRole.Student, Status = UserStatus.Active };
        var group = new Class { Id = 10, Name = "A", MentorId = 2 };
        group.Enrollments.Add(new Enrollment { StudentId = 3, Status = EnrollmentStatus.Active });
        var skill = new SkillArea { Id = 1, Name = "Writing" };
        var assignments = Enumerable.Range(1, 3).Select(i => CreateAssignment(i, AssignmentStatus.Published, Now.AddDays(1), group, skill)).ToList();
        var submissions = new List<Submission>
        {
            new() { Id = 1, AssignmentId = 1, StudentId = 3, AttemptNumber = 1, Status = SubmissionStatus.Submitted },
            new() { Id = 2, AssignmentId = 1, StudentId = 3, AttemptNumber = 2, Status = SubmissionStatus.NotSubmitted },
            new() { Id = 3, AssignmentId = 2, StudentId = 3, AttemptNumber = 1, Status = SubmissionStatus.Graded },
            new() { Id = 4, AssignmentId = 3, StudentId = 3, AttemptNumber = 1, Status = SubmissionStatus.Returned },
            new() { Id = 5, AssignmentId = 1, StudentId = 4, AttemptNumber = 10, Status = SubmissionStatus.Returned }
        };
        foreach (var submission in submissions)
        {
            submission.Assignment = assignments.Single(a => a.Id == submission.AssignmentId);
            submission.Student = student;
        }
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { student }).Object);
        context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(assignments).Object);
        context.SetupGet(c => c.Submissions).Returns(MockDbSetFactory.Create(submissions).Object);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("3");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(Now);

        var result = await new GetAssignmentsQueryHandler(context.Object, user.Object, clock.Object)
            .Handle(new(SubmissionState: state, PageSize: 1), CancellationToken.None);

        Assert.Equal(expectedId, Assert.Single(result.Items).Id);
        Assert.Equal(new AssignmentCountsDto(3, 1, 1, 1), result.Counts);
        Assert.Equal(1, result.TotalCount);
    }

    [Theory]
    [InlineData("invalid")]
    [InlineData("Returned")]
    public void Validate_UnknownSubmissionFilter_IsRejected(string state) =>
        Assert.False(new GetAssignmentsQueryValidator().Validate(new GetAssignmentsQuery(SubmissionState: state)).IsValid);

    [Fact]
    public async Task Handle_PastDueFilter_ReturnsOnlyExpiredPublishedAssignments()
    {
        var handler = CreateHandler(out _);

        var result = await handler.Handle(
            new GetAssignmentsQuery(Status: AssignmentStatus.PastDue), CancellationToken.None);

        var assignment = Assert.Single(result.Items);
        Assert.Equal(2, assignment.Id);
        Assert.Equal(AssignmentStatus.PastDue, assignment.Status);
        Assert.True(assignment.IsPastDue);
    }

    [Fact]
    public async Task Handle_PublishedFilter_ExcludesEffectivePastDueAssignments()
    {
        var handler = CreateHandler(out _);

        var result = await handler.Handle(
            new GetAssignmentsQuery(Status: AssignmentStatus.Published), CancellationToken.None);

        var assignment = Assert.Single(result.Items);
        Assert.Equal(1, assignment.Id);
        Assert.Equal(AssignmentStatus.Published, assignment.Status);
        Assert.False(assignment.IsPastDue);
    }

    [Fact]
    public async Task Handle_AsStudent_ReturnsLatestOwnSubmissionWithConcurrencyVersion()
    {
        // Arrange
        var student = new User { Id = 3, FullName = "Student", Role = UserRole.Student, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, Name = "Class A", MentorId = 2 };
        classEntity.Enrollments.Add(new Enrollment
        {
            Id = 1,
            ClassId = classEntity.Id,
            StudentId = student.Id,
            Student = student,
            Status = EnrollmentStatus.Active
        });
        var skill = new SkillArea { Id = 1, Name = "Writing" };
        var assignment = CreateAssignment(
            1, AssignmentStatus.Published, Now.AddDays(1), classEntity, skill);
        var older = new Submission
        {
            Id = 11,
            AssignmentId = assignment.Id,
            Assignment = assignment,
            StudentId = student.Id,
            Student = student,
            AttemptNumber = 1,
            Status = SubmissionStatus.NotSubmitted,
            UpdatedAt = new DateTimeOffset(Now.AddHours(-1))
        };
        var latestUpdatedAt = new DateTimeOffset(Now);
        var latest = new Submission
        {
            Id = 12,
            AssignmentId = assignment.Id,
            Assignment = assignment,
            StudentId = student.Id,
            Student = student,
            AttemptNumber = 2,
            Status = SubmissionStatus.Submitted,
            UpdatedAt = latestUpdatedAt
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { student }).Object);
        context.SetupGet(item => item.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { assignment }).Object);
        context.SetupGet(item => item.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> { older, latest }).Object);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(student.Id.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(Now);
        var handler = new GetAssignmentsQueryHandler(context.Object, currentUser.Object, clock.Object);

        // Act
        var result = await handler.Handle(new GetAssignmentsQuery(), CancellationToken.None);

        // Assert
        var returnedAssignment = Assert.Single(result.Items);
        Assert.NotNull(returnedAssignment.CurrentSubmission);
        Assert.Equal(latest.Id, returnedAssignment.CurrentSubmission.Id);
        Assert.Equal(latestUpdatedAt, returnedAssignment.CurrentSubmission.UpdatedAt);
    }

    private static GetAssignmentsQueryHandler CreateHandler(out Mock<IApplicationDbContext> context)
    {
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, Name = "Class A", MentorId = mentor.Id };
        var skill = new SkillArea { Id = 1, Name = "Writing" };
        var assignments = new List<Assignment>
        {
            CreateAssignment(1, AssignmentStatus.Published, Now.AddDays(1), classEntity, skill),
            CreateAssignment(2, AssignmentStatus.Published, Now.AddMinutes(-1), classEntity, skill),
            CreateAssignment(3, AssignmentStatus.Draft, Now.AddDays(-1), classEntity, skill),
            CreateAssignment(4, AssignmentStatus.Closed, Now.AddDays(-1), classEntity, skill)
        };

        context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Submissions).Returns(MockDbSetFactory.Create(new List<Submission>()).Object);
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Assignments).Returns(MockDbSetFactory.Create(assignments).Object);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(Now);

        return new GetAssignmentsQueryHandler(context.Object, currentUser.Object, clock.Object);
    }

    [Fact]
    public void Validate_WhenBothSessionIdAndUnassignedOnlySpecified_IsInvalid()
    {
        var validator = new GetAssignmentsQueryValidator();
        var result = validator.Validate(new GetAssignmentsQuery(SessionId: 5, UnassignedOnly: true));

        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenSessionIdIsZeroOrNegative_IsInvalid()
    {
        var validator = new GetAssignmentsQueryValidator();
        var result = validator.Validate(new GetAssignmentsQuery(SessionId: 0));

        Assert.False(result.IsValid);
    }

    [Fact]
    public async Task Handle_FilterBySessionId_ReturnsOnlyMatchingAssignments()
    {
        var handler = CreateHandlerWithSessions(out _);

        var result = await handler.Handle(new(SessionId: 100), CancellationToken.None);

        Assert.Single(result.Items);
        Assert.Equal(1, result.Items[0].Id);
        Assert.Equal(100, result.Items[0].SessionId);
        Assert.Equal("Session 100", result.Items[0].SessionTitle);
    }

    [Fact]
    public async Task Handle_FilterByUnassignedOnly_ReturnsOnlyAssignmentsWithoutSession()
    {
        var handler = CreateHandlerWithSessions(out _);

        var result = await handler.Handle(new(UnassignedOnly: true), CancellationToken.None);

        Assert.Equal(2, result.Items.Count);
        Assert.All(result.Items, item => Assert.Null(item.SessionId));
    }

    [Theory]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Admin)]
    public async Task Handle_AsCoordinatorOrAdmin_CanListAssignments(UserRole role)
    {
        var coordinator = new User { Id = 99, Role = role, Status = UserStatus.Active };
        var group = new Class { Id = 10, Name = "Class A", MentorId = 2 };
        var skill = new SkillArea { Id = 1, Name = "Writing" };
        var assignments = new List<Assignment>
        {
            CreateAssignment(1, AssignmentStatus.Published, Now.AddDays(1), group, skill),
            CreateAssignment(2, AssignmentStatus.Draft, Now.AddDays(2), group, skill)
        };

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { coordinator }).Object);
        context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(assignments).Object);
        context.SetupGet(c => c.Submissions).Returns(MockDbSetFactory.Create(new List<Submission>()).Object);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns("99");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(Now);

        var handler = new GetAssignmentsQueryHandler(context.Object, currentUser.Object, clock.Object);
        var result = await handler.Handle(new GetAssignmentsQuery(ClassId: 10), CancellationToken.None);

        Assert.Equal(2, result.TotalCount);
        Assert.Equal(2, result.Items.Count);
    }

    private static GetAssignmentsQueryHandler CreateHandlerWithSessions(out Mock<IApplicationDbContext> context)
    {
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, Name = "Class A", MentorId = mentor.Id };
        var skill = new SkillArea { Id = 1, Name = "Writing" };
        var session = new Session { Id = 100, ClassId = classEntity.Id, Title = "Session 100" };
        var assignments = new List<Assignment>
        {
            CreateAssignment(1, AssignmentStatus.Published, Now.AddDays(1), classEntity, skill, 100, session),
            CreateAssignment(2, AssignmentStatus.Published, Now.AddDays(2), classEntity, skill, null, null),
            CreateAssignment(3, AssignmentStatus.Draft, Now.AddDays(3), classEntity, skill, null, null)
        };

        context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Submissions).Returns(MockDbSetFactory.Create(new List<Submission>()).Object);
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Assignments).Returns(MockDbSetFactory.Create(assignments).Object);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(Now);

        return new GetAssignmentsQueryHandler(context.Object, currentUser.Object, clock.Object);
    }

    private static Assignment CreateAssignment(
        long id,
        AssignmentStatus status,
        DateTime deadline,
        Class classEntity,
        SkillArea skill,
        long? sessionId = null,
        Session? session = null) => new()
    {
        Id = id,
        ClassId = classEntity.Id,
        Class = classEntity,
        SkillAreaId = skill.Id,
        SkillArea = skill,
        SessionId = sessionId,
        Session = session,
        Title = $"Assignment {id}",
        Deadline = new DateTimeOffset(deadline),
        MaxScore = 100,
        Status = status
    };
}
