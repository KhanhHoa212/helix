using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ExerciseTemplates.Commands.SaveTemplateFromAssignment;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.ExerciseTemplates;

public class SaveTemplateFromAssignmentTests
{
    [Fact]
    public async Task Handle_ListeningQuestions_CopiesAudioWithoutSharingTheAssignmentFile()
    {
        var f = CreateFixture(2, 2, true);
        var audio = new Helix.Application.Features.Exercises.DTOs.ExerciseAudioDto("uploads/original.wav", "clip.wav");
        f.Assignment.Exercise!.DraftJson = Helix.Application.Features.Exercises.ExerciseJson.Write(
            new Helix.Application.Features.Exercises.DTOs.ExerciseDraftDto([
                new("q1", "Essay", "Listen", "", [], [], 10, 1, Audio: audio)]));
        await f.Handler.Handle(new(10), CancellationToken.None);
        var copy = Helix.Application.Features.Exercises.ExerciseJson.Draft(Assert.Single(f.Templates).DraftJson);
        Assert.Equal("uploads/templates/clip.wav", Assert.Single(copy.Questions).Audio!.StorageKey);
        Assert.Contains("uploads/original.wav", f.Assignment.Exercise.DraftJson);
        f.Storage.Verify(s => s.CopyFileAsync(audio.StorageKey, "uploads/templates/clip.wav", It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_ValidAssignment_CopiesAssetsAndCreatesTemplate()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, hasReadyExercise: true);
        var command = new SaveTemplateFromAssignmentCommand(10);

        var result = await fixture.Handler.Handle(command, CancellationToken.None);

        Assert.Equal("ready", result.Status);
        Assert.Single(fixture.Templates);
        fixture.Storage.Verify(s => s.CopyFileAsync("src-key", It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
        fixture.Reconciliation.Verify(r => r.RecordOperationAsync("copy", It.IsAny<string>(), "src-key", null, "template", It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_NotAssignedMentor_ThrowsForbidden()
    {
        var fixture = CreateFixture(mentorId: 9, actorId: 2, hasReadyExercise: true);
        var command = new SaveTemplateFromAssignmentCommand(10);

        var ex = await Record.ExceptionAsync(() => fixture.Handler.Handle(command, CancellationToken.None));

        Assert.IsType<ForbiddenAccessException>(ex);
    }

    [Fact]
    public async Task Handle_AssignmentWithoutReadyExercise_ThrowsConflict()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, hasReadyExercise: false);
        var command = new SaveTemplateFromAssignmentCommand(10);

        var ex = await Record.ExceptionAsync(() => fixture.Handler.Handle(command, CancellationToken.None));

        Assert.IsType<ConflictException>(ex);
    }

    [Fact]
    public async Task Handle_PreCommitFailure_CleansUpCopiedFiles()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, hasReadyExercise: true);
        fixture.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new InvalidOperationException("DB fail"));
        var command = new SaveTemplateFromAssignmentCommand(10);

        await Assert.ThrowsAsync<InvalidOperationException>(() => fixture.Handler.Handle(command, CancellationToken.None));

        fixture.Reconciliation.Verify(r => r.MarkFailedAndCleanupAsync(It.IsAny<long>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.AtLeastOnce);
    }

    [Fact]
    public async Task Handle_PostCommitLogFailure_DoesNotDeleteCommittedFiles()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2, hasReadyExercise: true);
        fixture.Reconciliation.Setup(r => r.MarkCompletedAsync(It.IsAny<long>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("Log service timeout"));
        var command = new SaveTemplateFromAssignmentCommand(10);

        var result = await fixture.Handler.Handle(command, CancellationToken.None);

        Assert.NotNull(result);
        fixture.Storage.Verify(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_QuestionImageCopyFails_DoesNotCreateIncompleteTemplate()
    {
        var fixture = CreateFixture(2, 2, true);
        fixture.Assignment.Exercise!.QuestionImagesJson = "{\"q1\":\"uploads/image.png\"}";
        fixture.Storage.Setup(s => s.CopyFileAsync("uploads/image.png", It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new IOException("Storage unavailable"));

        await Assert.ThrowsAsync<IOException>(() => fixture.Handler.Handle(
            new SaveTemplateFromAssignmentCommand(10), CancellationToken.None));

        Assert.Empty(fixture.Templates);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private static Fixture CreateFixture(long mentorId, long actorId, bool hasReadyExercise)
    {
        var actor = new User { Id = actorId, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 1, Name = "Class A", MentorId = mentorId };
        var skill = new SkillArea { Id = 1, Name = "Reading" };
        var assignment = new Assignment
        {
            Id = 10,
            ClassId = classEntity.Id,
            Class = classEntity,
            SkillAreaId = skill.Id,
            SkillArea = skill,
            Title = "Reading Test",
            Exercise = hasReadyExercise ? new AssignmentExercise
            {
                Id = 5,
                SourceKey = "src-key",
                SourceName = "source.docx",
                Status = "review",
                DraftJson = "{\"questions\":[{\"prompt\":\"Q1\"}],\"reviewedPages\":[]}",
                PagesJson = "[]"
            } : null
        };

        var templates = new List<ExerciseTemplate>();
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { assignment }).Object);
        context.SetupGet(c => c.ExerciseTemplates).Returns(MockDbSetFactory.Create(templates).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns(actorId.ToString());

        var storage = new Mock<IFileStorageService>();
        storage.Setup(s => s.GenerateStorageKey(It.IsAny<string>()))
            .Returns((string name) => "uploads/templates/" + name);
        storage.Setup(s => s.CopyFileAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((string src, string dest, CancellationToken _) => dest);

        var reconciliation = new Mock<IAssetReconciliationService>();
        reconciliation.Setup(r => r.RecordOperationAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<long?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(100L);

        var handler = new SaveTemplateFromAssignmentCommandHandler(
            context.Object,
            currentUser.Object,
            storage.Object,
            reconciliation.Object,
            NullLogger<SaveTemplateFromAssignmentCommandHandler>.Instance);

        return new Fixture(context, handler, templates, storage, reconciliation, assignment);
    }

    private sealed record Fixture(
        Mock<IApplicationDbContext> Context,
        SaveTemplateFromAssignmentCommandHandler Handler,
        List<ExerciseTemplate> Templates,
        Mock<IFileStorageService> Storage,
        Mock<IAssetReconciliationService> Reconciliation,
        Assignment Assignment);
}
