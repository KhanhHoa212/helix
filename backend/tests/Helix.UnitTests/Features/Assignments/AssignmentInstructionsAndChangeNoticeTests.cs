using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.CreateAssignment;
using Helix.Application.Features.Assignments.Commands.UpdateAssignment;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class AssignmentInstructionsAndChangeNoticeTests
{
    private static readonly DateTimeOffset Version = new(2026, 9, 12, 0, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Deadline = new(2026, 10, 1, 0, 0, 0, TimeSpan.Zero);

    private static CreateAssignmentCommand Create(string? instructions) =>
        new(10, "Reading task", instructions, 3, Deadline, 10, false, 0, false, 0, 2, SessionId: 100);

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Create_WithBlankInstructions_IsInvalid(string instructions)
    {
        var result = new CreateAssignmentCommandValidator().Validate(Create(instructions));

        Assert.Contains(result.Errors, error => error.PropertyName == nameof(CreateAssignmentCommand.Instructions));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("Read the passage and answer the questions")]
    public void Create_WithInstructionsOrNone_IsValid(string? instructions)
    {
        Assert.True(new CreateAssignmentCommandValidator().Validate(Create(instructions)).IsValid);
    }

    [Theory]
    [InlineData(AssignmentStatus.Published, "Corrected reading task", 1)]
    [InlineData(AssignmentStatus.Published, "Reading task", 0)]
    [InlineData(AssignmentStatus.Draft, "Corrected reading task", 0)]
    public async Task Update_NotifiesEnrolledStudentsOnlyWhenPublishedContentChanges(
        AssignmentStatus status, string title, int expectedNotices)
    {
        var (handler, publisher) = Build(status);

        await handler.Handle(new UpdateAssignmentCommand(
            20, title, "Read the passage", 3, Deadline, 10, false, 0, false, 0, 2, Version), CancellationToken.None);

        publisher.Verify(p => p.EnqueueMany(
                It.Is<IEnumerable<long>>(ids => ids.SequenceEqual(new long[] { 30, 31 })),
                NotificationType.NewAssignment, It.IsAny<string>(), title, "/student/assignments/20"),
            Times.Exactly(expectedNotices));
    }

    private static (UpdateAssignmentCommandHandler, Mock<IAppNotificationPublisher>) Build(AssignmentStatus status)
    {
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, Name = "Class A", MentorId = 2, Status = ClassStatus.InProgress };
        var skill = new SkillArea { Id = 3, Name = "Reading" };
        var assignment = new Assignment
        {
            Id = 20, ClassId = 10, Class = classEntity, SkillAreaId = 3, SkillArea = skill, Title = "Reading task",
            Instructions = "Read the passage", Deadline = Deadline, MaxScore = 10, MaxSubmissionFiles = 2,
            ShowScoreImmediately = true, ShowFeedbackImmediately = true, Status = status, UpdatedAt = Version
        };
        var enrollments = new List<Enrollment>
        {
            new() { ClassId = 10, StudentId = 30, Status = EnrollmentStatus.Active },
            new() { ClassId = 10, StudentId = 31, Status = EnrollmentStatus.Active },
            new() { ClassId = 10, StudentId = 32, Status = EnrollmentStatus.Dropped },
            new() { ClassId = 11, StudentId = 33, Status = EnrollmentStatus.Active },
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { assignment }).Object);
        context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea> { skill }).Object);
        context.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create(new List<Session>()).Object);
        context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(enrollments).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("2");
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 9, 12, 0, 0, 0, DateTimeKind.Utc));
        var publisher = new Mock<IAppNotificationPublisher>();
        return (new UpdateAssignmentCommandHandler(context.Object, user.Object, clock.Object, publisher.Object), publisher);
    }
}
