using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.DeleteAssignment;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class DeleteAssignmentTests
{
    private static readonly DateTimeOffset Version = DateTimeOffset.Parse("2026-09-30T00:00:00Z");

    [Theory]
    [InlineData(AssignmentStatus.Draft)]
    [InlineData(AssignmentStatus.Published)]
    [InlineData(AssignmentStatus.Closed)]
    [InlineData(AssignmentStatus.PastDue)]
    public async Task Handle_OwnAssignment_DeletesDependentsAndQueuesDistinctFilesAtomically(AssignmentStatus status)
    {
        var f = Fixture(status);
        await f.Handler.Handle(new(10, Version), default);
        f.Assignments.Verify(x => x.Remove(f.Assignment), Times.Once);
        f.Context.Verify(x => x.Submissions.RemoveRange(It.Is<IEnumerable<Submission>>(items => items.Count() == 1)), Times.Once);
        f.Context.Verify(x => x.ExerciseResponseDrafts.RemoveRange(It.Is<IEnumerable<ExerciseResponseDraft>>(items => items.Count() == 1)), Times.Once);
        f.Context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        Assert.Equal(new[] { "attachment", "crop", "page", "source", "student-file" }, f.Jobs.Select(x => x.StorageKey).Order().ToArray());
    }

    [Fact]
    public async Task Handle_OtherMentor_DoesNotDelete()
    {
        var f = Fixture(); f.Assignment.Class.MentorId = 99;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Handler.Handle(new(10, Version), default));
        Assert.Empty(f.Jobs);
        f.Context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_StaleVersion_DoesNotDelete()
    {
        var f = Fixture();
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(10, Version.AddSeconds(-1)), default));
        Assert.Empty(f.Jobs);
    }

    [Fact]
    public async Task Handle_ProcessingImport_DoesNotDelete()
    {
        var f = Fixture(); f.Exercise.Status = "processing"; f.Exercise.ProcessingStartedAt = DateTimeOffset.UtcNow;
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(10, Version), default));
        Assert.Empty(f.Jobs);
    }

    [Fact]
    public async Task Handle_MissingAssignment_ReturnsNotFound()
    {
        var f = Fixture();
        await Assert.ThrowsAsync<NotFoundException>(() => f.Handler.Handle(new(999, Version), default));
        Assert.Empty(f.Jobs);
    }

    [Fact]
    public async Task Handle_ConcurrentWrite_ReturnsConflict()
    {
        var f = Fixture();
        f.Context.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateConcurrencyException());
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(10, Version), default));
    }

    [Fact]
    public void Validate_InvalidIdOrMissingVersion_RejectsRequest()
    {
        Assert.False(new DeleteAssignmentCommandValidator().Validate(new DeleteAssignmentCommand(0, default)).IsValid);
        Assert.True(new DeleteAssignmentCommandValidator().Validate(new DeleteAssignmentCommand(10, Version)).IsValid);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Cleanup_StorageOutcome_RemovesJobOnlyAfterSuccess(bool success)
    {
        var job = new AssignmentFileDeletion { Id = 1, StorageKey = "only-this-file", RetryAt = Version };
        var jobs = MockDbSetFactory.Create(new List<AssignmentFileDeletion> { job });
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(x => x.AssignmentFileDeletions).Returns(jobs.Object);
        context.Setup(x => x.ClaimAssignmentFileDeletionsAsync(It.IsAny<int>(), It.IsAny<TimeSpan>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<AssignmentFileDeletion> { job });
        var storage = new Mock<IFileStorageService>();
        storage.Setup(x => x.DeleteFileAsync(job.StorageKey, It.IsAny<CancellationToken>())).ReturnsAsync(success);
        await new ProcessAssignmentFileDeletionsCommandHandler(context.Object, storage.Object,
            NullLogger<ProcessAssignmentFileDeletionsCommandHandler>.Instance).Handle(new(), default);
        jobs.Verify(x => x.Remove(job), success ? Times.Once() : Times.Never());
        if (!success) Assert.True(job.RetryAt > DateTimeOffset.UtcNow);
        context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Cleanup_WhenNothingClaimed_DoesNotTouchStorageOrSave()
    {
        // Another instance won the batch; the loser must not delete or persist anything.
        var context = new Mock<IApplicationDbContext>();
        context.Setup(x => x.ClaimAssignmentFileDeletionsAsync(It.IsAny<int>(), It.IsAny<TimeSpan>(),
                It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<AssignmentFileDeletion>());
        var storage = new Mock<IFileStorageService>();
        await new ProcessAssignmentFileDeletionsCommandHandler(context.Object, storage.Object,
            NullLogger<ProcessAssignmentFileDeletionsCommandHandler>.Instance).Handle(new(), default);
        storage.Verify(x => x.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private static TestFixture Fixture(AssignmentStatus status = AssignmentStatus.Draft)
    {
        var actor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var assignment = new Assignment { Id = 10, Class = new Class { MentorId = 2 }, Status = status, UpdatedAt = Version };
        var exercise = new AssignmentExercise { Id = 20, AssignmentId = 10, SourceKey = "source", Status = "approved",
            PagesJson = "[{\"number\":1,\"imageKey\":\"page\",\"text\":\"text\",\"method\":\"ocr\",\"warnings\":[]}]",
            QuestionImagesJson = "{\"q1\":\"crop\",\"q2\":\"crop\"}" };
        var assignments = MockDbSetFactory.Create(new List<Assignment> { assignment });
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(x => x.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.Setup(x => x.ExecuteAssignmentDeletionAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));
        context.SetupGet(x => x.Assignments).Returns(assignments.Object);
        context.SetupGet(x => x.AssignmentExercises).Returns(MockDbSetFactory.Create(new List<AssignmentExercise> { exercise }).Object);
        context.SetupGet(x => x.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> {
            new() { Id = 30, AssignmentId = 10, Files = new List<SubmissionFile> { new() { FileUrl = "student-file" } } }
        }).Object);
        context.SetupGet(x => x.AssignmentAttachments).Returns(MockDbSetFactory.Create(new List<AssignmentAttachment> {
            new() { AssignmentId = 10, FileUrl = "attachment" }
        }).Object);
        context.SetupGet(x => x.ExerciseResponseDrafts).Returns(MockDbSetFactory.Create(new List<ExerciseResponseDraft> {
            new() { AssignmentId = 10 }
        }).Object);
        context.SetupGet(x => x.Notifications).Returns(MockDbSetFactory.Create(new List<Notification>()).Object);
        var jobs = new List<AssignmentFileDeletion>();
        context.SetupGet(x => x.AssignmentFileDeletions).Returns(MockDbSetFactory.Create(jobs).Object);
        context.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(x => x.IsAuthenticated).Returns(true);
        user.SetupGet(x => x.UserId).Returns("2");
        return new(context, assignments, assignment, exercise, jobs, new(context.Object, user.Object));
    }

    private record TestFixture(Mock<IApplicationDbContext> Context, Mock<DbSet<Assignment>> Assignments,
        Assignment Assignment, AssignmentExercise Exercise, List<AssignmentFileDeletion> Jobs, DeleteAssignmentCommandHandler Handler);
}
