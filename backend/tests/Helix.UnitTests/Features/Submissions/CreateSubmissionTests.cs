using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Submissions.Commands.CreateSubmission;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Submissions;

public class CreateSubmissionTests
{
    private static readonly Guid RequestKey = Guid.Parse("11111111-1111-1111-1111-111111111111");

    [Theory]
    [InlineData("closed")]
    [InlineData("deadline")]
    [InlineData("file-limit")]
    public async Task Handle_AssignmentPolicyChangesDuringUpload_RejectsAndCleansNewFiles(string change)
    {
        var fixture = CreateFixture();
        var assignment = fixture.Context.Object.Assignments.Single();
        fixture.Storage.Setup(s => s.UploadFileAsync(It.IsAny<Stream>(), It.IsAny<string>(),
                It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(() =>
            {
                if (change == "closed") assignment.Status = AssignmentStatus.Closed;
                if (change == "deadline") assignment.Deadline = new DateTimeOffset(fixture.Clock.Object.UtcNow);
                if (change == "file-limit") assignment.MaxSubmissionFiles = 1;
                return "submissions/new-file.pdf";
            });
        var files = new List<SubmissionUpload> { new(new MemoryStream([1]), "one.pdf", "application/pdf", 1) };
        if (change == "file-limit") files.Add(new(new MemoryStream([2]), "two.pdf", "application/pdf", 1));

        await Assert.ThrowsAsync<ConflictException>(() => fixture.CreateHandler().Handle(
            new(1, null, files, RequestKey), CancellationToken.None));

        Assert.Empty(fixture.Submissions);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        fixture.Storage.Verify(s => s.DeleteFileAsync("submissions/new-file.pdf", CancellationToken.None), Times.AtLeastOnce);
    }

    [Fact]
    public async Task Handle_EnrollmentEndsDuringUpload_RejectsAndCleansNewFile()
    {
        var fixture = CreateFixture();
        fixture.Storage.Setup(s => s.UploadFileAsync(It.IsAny<Stream>(), It.IsAny<string>(),
                It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(() =>
            {
                fixture.Context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment>()).Object);
                return "submissions/new-file.pdf";
            });

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => fixture.CreateHandler().Handle(
            new(1, null, [new(new MemoryStream([1]), "one.pdf", "application/pdf", 1)], RequestKey), CancellationToken.None));

        Assert.Empty(fixture.Submissions);
        fixture.Storage.Verify(s => s.DeleteFileAsync("submissions/new-file.pdf", CancellationToken.None), Times.Once);
    }

    [Fact]
    public void Validate_WhenNoTextOrFile_IsInvalid()
    {
        // Arrange
        var validator = new CreateSubmissionCommandValidator();
        var command = new CreateSubmissionCommand(1, null, [], RequestKey);

        // Act
        var result = validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
    }

    [Fact]
    public async Task Handle_BeforeDeadline_CreatesSubmittedAttempt()
    {
        // Arrange
        var fixture = CreateFixture();
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(new CreateSubmissionCommand(1, "My answer", [], RequestKey), CancellationToken.None);

        // Assert
        Assert.Equal(SubmissionStatus.Submitted, result.Status);
        Assert.Equal((short)1, result.AttemptNumber);
        Assert.Single(fixture.Submissions);
    }

    [Fact]
    public async Task Handle_AfterDeadlineWhenLateDisabled_ThrowsConflict()
    {
        // Arrange
        var fixture = CreateFixture(allowLate: false, now: new DateTime(2026, 10, 2, 0, 0, 0, DateTimeKind.Utc));
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(
            new CreateSubmissionCommand(1, "Late answer", [], RequestKey), CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
        Assert.Empty(fixture.Submissions);
    }

    [Fact]
    public async Task Handle_ExactlyAtDeadline_ThrowsConflict()
    {
        var fixture = CreateFixture(allowLate: false, now: new DateTime(2026, 10, 1, 0, 0, 0, DateTimeKind.Utc));

        var exception = await Record.ExceptionAsync(() => fixture.CreateHandler().Handle(
            new CreateSubmissionCommand(1, "At deadline", [], RequestKey), CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        Assert.Empty(fixture.Submissions);
    }

    [Fact]
    public async Task Handle_AfterDeadlineEvenWithLegacyLateFlag_ThrowsConflict()
    {
        var fixture = CreateFixture(allowLate: true, now: new DateTime(2026, 10, 2, 0, 0, 0, DateTimeKind.Utc));

        var exception = await Record.ExceptionAsync(() => fixture.CreateHandler().Handle(
            new CreateSubmissionCommand(1, "Late answer", [], RequestKey), CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        Assert.Empty(fixture.Submissions);
    }

    [Fact]
    public async Task Handle_SameIdempotencyKeyAndPayload_ReturnsOriginalAttempt()
    {
        var fixture = CreateFixture();
        var command = new CreateSubmissionCommand(1, "My answer", [], RequestKey);

        var first = await fixture.CreateHandler().Handle(command, CancellationToken.None);
        var replay = await fixture.CreateHandler().Handle(command, CancellationToken.None);

        Assert.Equal(first.Id, replay.Id);
        Assert.Equal(first.AttemptNumber, replay.AttemptNumber);
        Assert.Single(fixture.Submissions);
        fixture.Context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenCurrentAttemptWasNotRemoved_ThrowsConflict()
    {
        var fixture = CreateFixture();
        fixture.Submissions.Add(new Submission
        {
            AssignmentId = 1,
            StudentId = 3,
            AttemptNumber = 1,
            Status = SubmissionStatus.Submitted
        });

        var exception = await Record.ExceptionAsync(() => fixture.CreateHandler().Handle(
            new CreateSubmissionCommand(1, "Replacement", [], Guid.NewGuid()), CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        Assert.Single(fixture.Submissions);
    }

    [Fact]
    public async Task Handle_WhenAttemptsAreExhausted_ThrowsConflict()
    {
        // Arrange
        var fixture = CreateFixture(allowResubmission: false);
        fixture.Submissions.Add(new Submission { AssignmentId = 1, StudentId = 3, AttemptNumber = 1 });
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(
            new CreateSubmissionCommand(1, "Again", [], RequestKey), CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
    }

    [Fact]
    public async Task Handle_WithTooManyFiles_ThrowsConflictBeforeUpload()
    {
        // Arrange
        var fixture = CreateFixture(maxFiles: 1);
        var files = new[]
        {
            new SubmissionUpload(new MemoryStream([1]), "one.pdf", "application/pdf", 1),
            new SubmissionUpload(new MemoryStream([2]), "two.pdf", "application/pdf", 1)
        };
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(
            new CreateSubmissionCommand(1, null, files, RequestKey), CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
        fixture.Storage.Verify(service => service.UploadFileAsync(
            It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_SameIdempotencyKeyButDifferentFileBytes_ThrowsConflict()
    {
        var fixture = CreateFixture();
        var first = new CreateSubmissionCommand(1, null,
            [new SubmissionUpload(new MemoryStream([1]), "answer.pdf", "application/pdf", 1)], RequestKey);
        var different = new CreateSubmissionCommand(1, null,
            [new SubmissionUpload(new MemoryStream([2]), "answer.pdf", "application/pdf", 1)], RequestKey);

        await fixture.CreateHandler().Handle(first, CancellationToken.None);
        var exception = await Record.ExceptionAsync(() =>
            fixture.CreateHandler().Handle(different, CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        Assert.Single(fixture.Submissions);
    }

    [Fact]
    public async Task Handle_WhenDatabaseSaveFails_RemovesUploadedFiles()
    {
        var fixture = CreateFixture();
        fixture.Context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateException("save failed"));
        var command = new CreateSubmissionCommand(1, null,
            [new SubmissionUpload(new MemoryStream([1]), "answer.pdf", "application/pdf", 1)], RequestKey);

        var exception = await Record.ExceptionAsync(() =>
            fixture.CreateHandler().Handle(command, CancellationToken.None));

        Assert.IsType<DbUpdateException>(exception);
        fixture.Storage.Verify(service => service.DeleteFileAsync(
            "submissions/file.pdf", CancellationToken.None), Times.Once);
    }

    private static Fixture CreateFixture(
        bool allowLate = true,
        bool allowResubmission = true,
        short maxFiles = 2,
        DateTime? now = null)
    {
        var student = new User { Id = 3, FullName = "Student", Role = UserRole.Student, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, MentorId = 2 };
        var assignment = new Assignment
        {
            Id = 1,
            ClassId = classEntity.Id,
            Class = classEntity,
            Title = "Essay",
            Status = AssignmentStatus.Published,
            Deadline = new DateTimeOffset(2026, 10, 1, 0, 0, 0, TimeSpan.Zero),
            AllowLateSubmission = allowLate,
            AllowResubmission = allowResubmission,
            MaxResubmissionCount = 1,
            MaxSubmissionFiles = maxFiles
        };
        var enrollment = new Enrollment
        {
            Id = 1,
            ClassId = classEntity.Id,
            StudentId = student.Id,
            Status = EnrollmentStatus.Active
        };
        var submissions = new List<Submission>();
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { student }).Object);
        context.SetupGet(item => item.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { assignment }).Object);
        context.SetupGet(item => item.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment> { enrollment }).Object);
        context.SetupGet(item => item.Submissions).Returns(MockDbSetFactory.Create(submissions).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        context.Setup(c => c.ExecuteSubmissionAsync(It.IsAny<long>(), It.IsAny<long>(),
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((long _, long _, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(student.Id.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(now ?? new DateTime(2026, 9, 30, 0, 0, 0, DateTimeKind.Utc));
        var storage = new Mock<IFileStorageService>();
        storage.Setup(service => service.UploadFileAsync(
                It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("submissions/file.pdf");
        return new Fixture(context, currentUser, clock, storage, submissions);
    }

    private sealed record Fixture(
        Mock<IApplicationDbContext> Context,
        Mock<ICurrentUserService> CurrentUser,
        Mock<IDateTimeService> Clock,
        Mock<IFileStorageService> Storage,
        IList<Submission> Submissions)
    {
        public CreateSubmissionCommandHandler CreateHandler() =>
            new(Context.Object, CurrentUser.Object, Clock.Object, Storage.Object);
    }
}
