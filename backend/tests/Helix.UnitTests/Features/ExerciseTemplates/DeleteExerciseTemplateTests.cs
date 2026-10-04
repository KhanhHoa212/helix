using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ExerciseTemplates.Commands.DeleteExerciseTemplate;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.ExerciseTemplates;

public class DeleteExerciseTemplateTests
{
    [Theory]
    [InlineData("broken", null)]
    [InlineData("null", null)]
    [InlineData("[null]", null)]
    [InlineData(null, "broken")]
    [InlineData(null, "null")]
    public async Task Handle_InvalidAssetReferences_PreservesTemplateWithoutStorageCalls(string? pages, string? images)
    {
        var fixture = CreateFixture(pages, images);

        await Assert.ThrowsAsync<ConflictException>(() => fixture.Handler.Handle(fixture.Command, default));

        Assert.Single(fixture.Templates);
        Assert.Empty(fixture.Deletions);
        fixture.Context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        fixture.Storage.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task Handle_StorageDoesNotConfirmDeletion_KeepsDurableQueue()
    {
        var fixture = CreateFixture();
        fixture.Storage.Setup(x => x.DeleteFileAsync("source", It.IsAny<CancellationToken>())).ReturnsAsync(false);

        await fixture.Handler.Handle(fixture.Command, default);

        Assert.Empty(fixture.Templates);
        Assert.Equal("source", Assert.Single(fixture.Deletions).StorageKey);
        fixture.Context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_CancelledAfterCommit_PropagatesCancellationAndKeepsDurableQueue()
    {
        using var cancellation = new CancellationTokenSource();
        var fixture = CreateFixture();
        fixture.Storage.Setup(x => x.DeleteFileAsync("source", cancellation.Token)).Returns(() =>
        {
            cancellation.Cancel();
            return Task.FromCanceled<bool>(cancellation.Token);
        });

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => fixture.Handler.Handle(fixture.Command, cancellation.Token));

        Assert.Empty(fixture.Templates);
        Assert.Single(fixture.Deletions);
        fixture.Context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_ConfirmedDeletion_RemovesQueueEntry()
    {
        var fixture = CreateFixture();
        fixture.Storage.Setup(x => x.DeleteFileAsync("source", It.IsAny<CancellationToken>())).ReturnsAsync(true);

        await fixture.Handler.Handle(fixture.Command, default);

        Assert.Empty(fixture.Templates);
        Assert.Empty(fixture.Deletions);
        fixture.Context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    private static Fixture CreateFixture(string? pages = null, string? images = null)
    {
        var template = new ExerciseTemplate { Id = 7, OwnerId = 2, SourceKey = "source", PagesJson = pages, QuestionImagesJson = images };
        var templates = new List<ExerciseTemplate> { template };
        var deletions = new List<AssignmentFileDeletion>();
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(x => x.Users).Returns(MockDbSetFactory.Create(new List<User>
        {
            new() { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active }
        }).Object);
        var templateSet = MockDbSetFactory.Create(templates);
        templateSet.Setup(x => x.Remove(It.IsAny<ExerciseTemplate>())).Callback<ExerciseTemplate>(x => templates.Remove(x));
        var deletionSet = MockDbSetFactory.Create(deletions);
        deletionSet.Setup(x => x.Remove(It.IsAny<AssignmentFileDeletion>())).Callback<AssignmentFileDeletion>(x => deletions.Remove(x));
        context.SetupGet(x => x.ExerciseTemplates).Returns(templateSet.Object);
        context.SetupGet(x => x.AssignmentFileDeletions).Returns(deletionSet.Object);
        context.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var actor = new Mock<ICurrentUserService>();
        actor.SetupGet(x => x.IsAuthenticated).Returns(true);
        actor.SetupGet(x => x.UserId).Returns("2");
        var storage = new Mock<IFileStorageService>(MockBehavior.Strict);
        return new Fixture(context, storage, templates, deletions,
            new DeleteExerciseTemplateCommandHandler(context.Object, actor.Object, storage.Object,
                NullLogger<DeleteExerciseTemplateCommandHandler>.Instance), new(7, template.UpdatedAt));
    }

    private sealed record Fixture(Mock<IApplicationDbContext> Context, Mock<IFileStorageService> Storage,
        List<ExerciseTemplate> Templates, List<AssignmentFileDeletion> Deletions,
        DeleteExerciseTemplateCommandHandler Handler, DeleteExerciseTemplateCommand Command);
}
