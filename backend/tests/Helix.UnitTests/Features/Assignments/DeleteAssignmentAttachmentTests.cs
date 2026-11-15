using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.DeleteAssignmentAttachment;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class DeleteAssignmentAttachmentTests
{
    [Fact]
    public async Task Handle_OwnedDraftAttachment_RemovesMetadataAndQueuesStorageCleanupTogether()
    {
        var fixture = CreateFixture(mentorId: 2, AssignmentStatus.Draft);

        await fixture.Handler.Handle(
            new DeleteAssignmentAttachmentCommand(10, 7),
            CancellationToken.None);

        Assert.Empty(fixture.Attachments);
        Assert.Equal("assignments/prompt.pdf", Assert.Single(fixture.Cleanup).StorageKey);
        fixture.Storage.Verify(
            service => service.DeleteFileAsync("assignments/prompt.pdf", It.IsAny<CancellationToken>()),
            Times.Never);
        fixture.Context.Verify(
            context => context.SaveChangesAsync(It.IsAny<CancellationToken>()),
            Times.Once);
    }

    [Fact]
    public async Task Handle_PublishedAssignment_RejectsDeletion()
    {
        var fixture = CreateFixture(mentorId: 2, AssignmentStatus.Published);

        var exception = await Record.ExceptionAsync(() => fixture.Handler.Handle(
            new DeleteAssignmentAttachmentCommand(10, 7),
            CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        Assert.Single(fixture.Attachments);
        fixture.Storage.Verify(
            service => service.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()),
            Times.Never);
    }

    [Fact]
    public async Task Handle_AssignmentOwnedByAnotherMentor_RejectsDeletion()
    {
        var fixture = CreateFixture(mentorId: 8, AssignmentStatus.Draft);

        var exception = await Record.ExceptionAsync(() => fixture.Handler.Handle(
            new DeleteAssignmentAttachmentCommand(10, 7),
            CancellationToken.None));

        Assert.IsType<ForbiddenAccessException>(exception);
        Assert.Single(fixture.Attachments);
    }

    [Fact]
    public async Task Handle_StorageUnavailable_StillQueuesDurableCleanupWithoutDeletingFile()
    {
        var fixture = CreateFixture(mentorId: 2, AssignmentStatus.Draft, storageDeleteResult: false);

        await fixture.Handler.Handle(
            new DeleteAssignmentAttachmentCommand(10, 7),
            CancellationToken.None);

        Assert.Empty(fixture.Attachments);
        Assert.Single(fixture.Cleanup);
        fixture.Storage.Verify(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_DatabaseFailure_DoesNotDeleteStorageBeforeCommit()
    {
        var fixture = CreateFixture(2, AssignmentStatus.Draft);
        fixture.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateException());
        await Assert.ThrowsAsync<DbUpdateException>(() => fixture.Handler.Handle(new(10, 7), CancellationToken.None));
        fixture.Storage.Verify(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    private static Fixture CreateFixture(
        long mentorId,
        AssignmentStatus status,
        bool storageDeleteResult = true)
    {
        var actor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var assignment = new Assignment
        {
            Id = 10,
            ClassId = 4,
            Status = status,
            Class = new Class { Id = 4, MentorId = mentorId }
        };
        var attachments = new List<AssignmentAttachment>
        {
            new()
            {
                Id = 7,
                AssignmentId = assignment.Id,
                Assignment = assignment,
                FileName = "prompt.pdf",
                FileUrl = "assignments/prompt.pdf"
            }
        };
        var attachmentSet = MockDbSetFactory.Create(attachments);
        attachmentSet.Setup(set => set.Remove(It.IsAny<AssignmentAttachment>()))
            .Callback<AssignmentAttachment>(item => attachments.Remove(item));

        var context = new Mock<IApplicationDbContext>();
        var cleanup = new List<AssignmentFileDeletion>();
        context.SetupGet(c => c.AssignmentFileDeletions).Returns(MockDbSetFactory.Create(cleanup).Object);
        context.SetupGet(item => item.Users)
            .Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(item => item.AssignmentAttachments).Returns(attachmentSet.Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        context.Setup(c => c.ExecuteAssignmentRevisionAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((long _, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(actor.Id.ToString());

        var storage = new Mock<IFileStorageService>();
        storage.Setup(service => service.DeleteFileAsync(
                It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(storageDeleteResult);

        return new Fixture(
            context,
            storage,
            attachments,
            cleanup,
            new DeleteAssignmentAttachmentCommandHandler(
                context.Object,
                currentUser.Object));
    }

    private sealed record Fixture(
        Mock<IApplicationDbContext> Context,
        Mock<IFileStorageService> Storage,
        IList<AssignmentAttachment> Attachments,
        IList<AssignmentFileDeletion> Cleanup,
        DeleteAssignmentAttachmentCommandHandler Handler);
}
