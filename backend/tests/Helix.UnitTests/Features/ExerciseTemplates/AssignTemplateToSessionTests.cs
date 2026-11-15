using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ExerciseTemplates.Commands.AssignTemplateToSession;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.ExerciseTemplates;

public class AssignTemplateToSessionTests
{
    [Fact]
    public async Task Handle_ListeningTemplate_CreatesIndependentAudioAttachmentForTheNewAssignment()
    {
        var f = CreateFixture(2, 2, 2, "ready");
        var audio = new Helix.Application.Features.Exercises.DTOs.ExerciseAudioDto("uploads/template.wav", "clip.wav");
        f.Template.DraftJson = Helix.Application.Features.Exercises.ExerciseJson.Write(
            new Helix.Application.Features.Exercises.DTOs.ExerciseDraftDto([
                new("q1", "Essay", "Listen", "", [], [], 10, 1, Audio: audio)]));
        await f.Handler.Handle(new(10, 1, 100, "Listening", Deadline, "audio-copy"), CancellationToken.None);
        var assignment = Assert.Single(f.Assignments);
        var attachment = Assert.Single(assignment.Attachments);
        Assert.Equal("uploads/assignments/clip.wav", attachment.FileUrl);
        Assert.Equal(attachment.FileUrl, Assert.Single(Helix.Application.Features.Exercises.ExerciseJson.Draft(assignment.Exercise!.DraftJson).Questions).Audio!.StorageKey);
        Assert.Contains(audio.StorageKey, f.Template.DraftJson);
    }

    private static readonly DateTimeOffset Deadline = new(2026, 10, 15, 0, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task Handle_ValidRequest_CreatesAssignmentWithCopiedAssets()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, templateOwnerId: 2, templateStatus: "ready");
        var command = new AssignTemplateToSessionCommand(10, 1, 100, "Assigned Quiz", Deadline, "key-1");

        var result = await fixture.Handler.Handle(command, CancellationToken.None);

        Assert.Equal("Assigned Quiz", result.Title);
        Assert.Equal(AssignmentStatus.Draft, result.Status);
        Assert.Equal(100, result.SessionId);
        Assert.True(result.HasInteractiveExercise);
        Assert.Single(fixture.Assignments);
        fixture.Storage.Verify(s => s.CopyFileAsync("template-src-key", It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_OtherMentorsTemplate_ThrowsNotFound()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, templateOwnerId: 99, templateStatus: "ready");
        var command = new AssignTemplateToSessionCommand(10, 1, 100, "Assigned Quiz", Deadline, "key-2");

        var ex = await Record.ExceptionAsync(() => fixture.Handler.Handle(command, CancellationToken.None));

        Assert.IsType<NotFoundException>(ex);
    }

    [Fact]
    public async Task Handle_TemplateNotReady_ThrowsConflict()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, templateOwnerId: 2, templateStatus: "converting");
        var command = new AssignTemplateToSessionCommand(10, 1, 100, "Assigned Quiz", Deadline, "key-3");

        var ex = await Record.ExceptionAsync(() => fixture.Handler.Handle(command, CancellationToken.None));

        Assert.IsType<ConflictException>(ex);
    }

    [Fact]
    public async Task Handle_DuplicateIdempotencyKey_ReturnsExistingAssignmentWithoutRecopying()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, templateOwnerId: 2, templateStatus: "ready");
        var existing = new Assignment
        {
            Id = 55,
            ClassId = 1,
            SessionId = 100,
            Title = "Existing Assignment",
            IdempotencyKey = "key-idem-1",
            Status = AssignmentStatus.Draft,
            Deadline = Deadline,
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow,
            SkillArea = new SkillArea { Id = 1, Name = "Grammar" }
        };
        fixture.Assignments.Add(existing);
        fixture.Context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(fixture.Assignments).Object);

        var command = new AssignTemplateToSessionCommand(10, 1, 100, "New Title Attempt", Deadline, "key-idem-1");

        var result = await fixture.Handler.Handle(command, CancellationToken.None);

        Assert.Equal(55, result.Id);
        Assert.Equal("Existing Assignment", result.Title);
        // Verify storage copy was never called
        fixture.Storage.Verify(s => s.CopyFileAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_PreCommitFailure_CleansUpCopiedFiles()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, templateOwnerId: 2, templateStatus: "ready");
        // Make SaveChangesAsync fail
        fixture.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new InvalidOperationException("DB error"));

        var command = new AssignTemplateToSessionCommand(10, 1, 100, "Failed Save Quiz", Deadline, "key-precommit");

        await Assert.ThrowsAsync<InvalidOperationException>(() => fixture.Handler.Handle(command, CancellationToken.None));

        // In pre-commit failure, cleanup must mark the reconciliation log failed and invoke cleanup
        fixture.Reconciliation.Verify(r => r.MarkFailedAndCleanupAsync(It.IsAny<long>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.AtLeastOnce);
    }

    [Fact]
    public async Task Handle_PostCommitLogFailure_DoesNotDeleteCommittedFiles()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, templateOwnerId: 2, templateStatus: "ready");
        // SaveChangesAsync succeeds, but MarkCompletedAsync throws
        fixture.Reconciliation.Setup(r => r.MarkCompletedAsync(It.IsAny<long>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("Log service timeout"));

        var command = new AssignTemplateToSessionCommand(10, 1, 100, "Saved Quiz", Deadline, "key-postcommit");

        // The operation should still succeed or if exception bubbles, committed files MUST NOT be deleted
        var result = await fixture.Handler.Handle(command, CancellationToken.None);

        Assert.NotNull(result);
        Assert.Equal("Saved Quiz", result.Title);
        // Storage DeleteFileAsync must NOT be called for committed files
        fixture.Storage.Verify(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WithQuestionImages_CopiesAllImageAssetsAndRewritesPaths()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, templateOwnerId: 2, templateStatus: "ready");
        fixture.Template.DraftJson = "{\"questions\":[{\"id\":\"q1\",\"image\":\"uploads/templates/img1.png\"}],\"reviewedPages\":[]}";
        fixture.Template.QuestionImagesJson = "{\"q1\":\"uploads/templates/img1.png\"}";

        var command = new AssignTemplateToSessionCommand(10, 1, 100, "Quiz With Images", Deadline, "key-images");

        var result = await fixture.Handler.Handle(command, CancellationToken.None);

        Assert.NotNull(result);
        // Source file copy + question image copy
        fixture.Storage.Verify(s => s.CopyFileAsync("template-src-key", It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
        fixture.Storage.Verify(s => s.CopyFileAsync("uploads/templates/img1.png", It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_QuestionImageCopyFails_DoesNotCreateIncompleteAssignment()
    {
        var fixture = CreateFixture(2, 2, 2, "ready");
        fixture.Template.QuestionImagesJson = "{\"q1\":\"uploads/image.png\"}";
        fixture.Storage.Setup(s => s.CopyFileAsync("uploads/image.png", It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new IOException("Storage unavailable"));

        await Assert.ThrowsAsync<IOException>(() => fixture.Handler.Handle(
            new AssignTemplateToSessionCommand(10, 1, 100, "Quiz", Deadline, "copy-failure"), CancellationToken.None));

        Assert.Empty(fixture.Assignments);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private static Fixture CreateFixture(long mentorId, long actorId, long templateOwnerId, string templateStatus)
    {
        var actor = new User { Id = actorId, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 1, Name = "Class A", MentorId = mentorId, Status = ClassStatus.InProgress };
        var session = new Session { Id = 100, ClassId = 1, Title = "Session 1" };
        var skill = new SkillArea { Id = 1, Name = "Grammar" };
        var template = new ExerciseTemplate
        {
            Id = 10,
            OwnerId = templateOwnerId,
            Title = "Template 1",
            SkillAreaId = 1,
            SkillArea = skill,
            Status = templateStatus,
            SourceKey = "template-src-key",
            SourceName = "template.docx",
            DraftJson = "{\"questions\":[],\"reviewedPages\":[]}",
            PagesJson = "[]"
        };

        var assignments = new List<Assignment>();
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(c => c.Classes).Returns(MockDbSetFactory.Create(new List<Class> { classEntity }).Object);
        context.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create(new List<Session> { session }).Object);
        context.SetupGet(c => c.ExerciseTemplates).Returns(MockDbSetFactory.Create(new List<ExerciseTemplate> { template }).Object);
        context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(assignments).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns(actorId.ToString());

        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 10, 1, 0, 0, 0, DateTimeKind.Utc));

        var storage = new Mock<IFileStorageService>();
        storage.Setup(s => s.GenerateStorageKey(It.IsAny<string>()))
            .Returns((string name) => "uploads/assignments/" + name);
        storage.Setup(s => s.CopyFileAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((string src, string dest, CancellationToken _) => dest);

        var reconciliation = new Mock<IAssetReconciliationService>();
        reconciliation.Setup(r => r.RecordOperationAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<long?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(200L);

        var handler = new AssignTemplateToSessionCommandHandler(
            context.Object,
            currentUser.Object,
            storage.Object,
            reconciliation.Object,
            clock.Object,
            NullLogger<AssignTemplateToSessionCommandHandler>.Instance);

        return new Fixture(context, handler, assignments, storage, reconciliation, template);
    }

    private sealed record Fixture(
        Mock<IApplicationDbContext> Context,
        AssignTemplateToSessionCommandHandler Handler,
        List<Assignment> Assignments,
        Mock<IFileStorageService> Storage,
        Mock<IAssetReconciliationService> Reconciliation,
        ExerciseTemplate Template);
}
