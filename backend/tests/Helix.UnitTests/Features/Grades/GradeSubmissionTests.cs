using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Notifications;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Grades.Commands.GradeSubmission;
using Helix.Application.Features.Grades.Commands.ReturnGrade;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Microsoft.EntityFrameworkCore;

namespace Helix.UnitTests.Features.Grades;

public class GradeSubmissionTests
{
    [Theory]
    [InlineData(SubmissionStatus.Returned, 1)]
    [InlineData(SubmissionStatus.Graded, 0)]
    public async Task Correction_NotifiesStudentOnlyWhenTheGradeWasAlreadyReturned(SubmissionStatus status, int expected)
    {
        var f = CreateFixture(withCurrentGrade: true, status: status);
        await f.CreateGradeHandler().Handle(new(1, 90, "Corrected feedback", "Correction", f.Submission.UpdatedAt), default);
        Assert.Equal(expected, f.Notifications.Count);
        if (expected > 0) Assert.Equal(f.Submission.StudentId, Assert.Single(f.Notifications).UserId);
    }

    [Theory]
    [InlineData(SubmissionStatus.Graded)]
    [InlineData(SubmissionStatus.Returned)]
    public async Task Regrade_UnchangedSubmissionStatus_AdvancesConcurrencyVersion(SubmissionStatus status)
    {
        var fixture = CreateFixture(withCurrentGrade: true, status: status);
        var originalVersion = fixture.Submission.UpdatedAt;

        await fixture.CreateGradeHandler().Handle(new GradeSubmissionCommand(
            1, 90, "Corrected score", "Marking correction", originalVersion), CancellationToken.None);

        Assert.Equal(status, fixture.Submission.Status);
        Assert.NotEqual(originalVersion, fixture.Submission.UpdatedAt);
        await Assert.ThrowsAsync<ConflictException>(() => fixture.CreateGradeHandler().Handle(
            new GradeSubmissionCommand(1, 70, "Stale edit", "Another correction", originalVersion), CancellationToken.None));
    }

    [Fact]
    public async Task Grade_DatabaseFailure_IsNotMisreportedAsConflict()
    {
        var fixture = CreateFixture();
        fixture.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateException("database failure"));

        await Assert.ThrowsAsync<DbUpdateException>(() => fixture.CreateGradeHandler().Handle(
            new GradeSubmissionCommand(1, 80, "Reviewed", null, fixture.Submission.UpdatedAt), CancellationToken.None));
    }

    [Fact]
    public async Task Grade_ConcurrentSave_IsReportedAsConflict()
    {
        var fixture = CreateFixture();
        fixture.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException());

        await Assert.ThrowsAsync<ConflictException>(() => fixture.CreateGradeHandler().Handle(
            new GradeSubmissionCommand(1, 80, "Reviewed", null, fixture.Submission.UpdatedAt), CancellationToken.None));
    }
    [Fact]
    public void Validate_WhenFeedbackIsEmpty_IsInvalid()
    {
        // Arrange
        var validator = new GradeSubmissionCommandValidator();
        var command = new GradeSubmissionCommand(1, 80, string.Empty, null, DateTimeOffset.UtcNow);

        // Act
        var result = validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
    }

    [Fact]
    public async Task Grade_WithValidMentor_CreatesCurrentGradeAndMarksGraded()
    {
        // Arrange
        var fixture = CreateFixture();
        var handler = fixture.CreateGradeHandler();

        // Act
        var result = await handler.Handle(new GradeSubmissionCommand(
            1, 85, "Good work", null, fixture.Submission.UpdatedAt), CancellationToken.None);

        // Assert
        Assert.True(result.IsCurrent);
        Assert.Equal(SubmissionStatus.Graded, fixture.Submission.Status);
        Assert.Single(fixture.Grades);
    }

    [Fact]
    public async Task Regrade_WithoutChangeReason_ThrowsConflict()
    {
        // Arrange
        var fixture = CreateFixture(withCurrentGrade: true);
        var handler = fixture.CreateGradeHandler();

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(new GradeSubmissionCommand(
            1, 90, "Updated", null, fixture.Submission.UpdatedAt), CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
        Assert.True(fixture.Grades[0].IsCurrent);
    }

    [Fact]
    public async Task Regrade_WithReason_PreservesOldGradeAsHistory()
    {
        // Arrange
        var fixture = CreateFixture(withCurrentGrade: true);
        var oldGrade = fixture.Grades[0];
        var handler = fixture.CreateGradeHandler();

        // Act
        var result = await handler.Handle(new GradeSubmissionCommand(
            1, 90, "Updated", "Calculation corrected", fixture.Submission.UpdatedAt), CancellationToken.None);

        // Assert
        Assert.False(oldGrade.IsCurrent);
        Assert.True(result.IsCurrent);
        Assert.Equal(2, fixture.Grades.Count);
    }

    [Fact]
    public async Task Grade_WhenScoreExceedsMaximum_ThrowsConflict()
    {
        // Arrange
        var fixture = CreateFixture();
        var handler = fixture.CreateGradeHandler();

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(new GradeSubmissionCommand(
            1, 101, "Too high", null, fixture.Submission.UpdatedAt), CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
        Assert.Empty(fixture.Grades);
    }

    [Fact]
    public async Task Grade_SubmittedBeforeDeadline_CreatesGrade()
    {
        var fixture = CreateFixture(deadline: new DateTimeOffset(2026, 9, 13, 0, 0, 0, TimeSpan.Zero));

        var grade = await fixture.CreateGradeHandler().Handle(
            new GradeSubmissionCommand(1, 80, "Good", null, fixture.Submission.UpdatedAt), CancellationToken.None);

        Assert.Equal(80, grade.Score);
        Assert.Equal(SubmissionStatus.Graded, fixture.Submission.Status);
        Assert.Single(fixture.Grades);
    }

    [Fact]
    public async Task Return_WhenCurrentGradeExists_MarksSubmissionReturned()
    {
        // Arrange
        var fixture = CreateFixture(withCurrentGrade: true, status: SubmissionStatus.Graded);
        var handler = fixture.CreateReturnHandler();

        // Act
        var result = await handler.Handle(
            new ReturnGradeCommand(1, fixture.Submission.UpdatedAt), CancellationToken.None);

        // Assert
        Assert.True(result.IsCurrent);
        Assert.Equal(SubmissionStatus.Returned, fixture.Submission.Status);
        Assert.Collection(fixture.Notifications, notification =>
        {
            Assert.Equal(fixture.Submission.StudentId, notification.UserId);
            Assert.Equal(NotificationType.GradeReturned, notification.Type);
        });
    }

    private static Fixture CreateFixture(
        bool withCurrentGrade = false,
        SubmissionStatus status = SubmissionStatus.Submitted,
        DateTimeOffset? deadline = null)
    {
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, MentorId = mentor.Id };
        var assignment = new Assignment
        {
            Id = 20,
            Class = classEntity,
            ClassId = 10,
            MaxScore = 100,
            Deadline = deadline ?? new DateTimeOffset(2026, 9, 11, 0, 0, 0, TimeSpan.Zero)
        };
        var grades = new List<Grade>();
        var submission = new Submission
        {
            Id = 1,
            AssignmentId = assignment.Id,
            Assignment = assignment,
            StudentId = 3,
            Status = status,
            UpdatedAt = new DateTimeOffset(2026, 9, 12, 0, 0, 0, TimeSpan.Zero),
            Grades = grades
        };
        if (withCurrentGrade)
        {
            grades.Add(new Grade
            {
                Id = 5,
                SubmissionId = submission.Id,
                Submission = submission,
                Score = 80,
                Feedback = "Original",
                IsCurrent = true,
                GradedBy = mentor.Id
            });
        }

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> { submission }).Object);
        context.SetupGet(item => item.Grades).Returns(MockDbSetFactory.Create(grades).Object);
        var notifications = new List<Notification>();
        context.SetupGet(item => item.Notifications).Returns(MockDbSetFactory.Create(notifications).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(new DateTime(2026, 9, 12, 1, 0, 0, DateTimeKind.Utc));
        return new Fixture(context, currentUser, clock, submission, grades, notifications);
    }

    private sealed record Fixture(
        Mock<IApplicationDbContext> Context,
        Mock<ICurrentUserService> CurrentUser,
        Mock<IDateTimeService> Clock,
        Submission Submission,
        IList<Grade> Grades,
        IList<Notification> Notifications)
    {
        public GradeSubmissionCommandHandler CreateGradeHandler() =>
            new(Context.Object, CurrentUser.Object, Clock.Object, new AppNotificationPublisher(Context.Object, Clock.Object, NullLogger<AppNotificationPublisher>.Instance));

        public ReturnGradeCommandHandler CreateReturnHandler(IAppNotificationPublisher? publisher = null) =>
            new(Context.Object, CurrentUser.Object, Clock.Object, publisher ?? new AppNotificationPublisher(Context.Object, Clock.Object, NullLogger<AppNotificationPublisher>.Instance));
    }
}
