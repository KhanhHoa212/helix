using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.Commands.DeleteMaterial;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Materials;

public class DeleteMaterialTests
{
    [Fact]
    public async Task Delete_ClassFileUsedBySessions_RemovesItsLinksAndTheFile()
    {
        var f = CreateFixture(FileType.Pdf, ownerId: 2);
        var sessionLinks = new List<SessionMaterial>
        {
            new() { SessionId = 10, MaterialId = 7 },
            new() { SessionId = 11, MaterialId = 7 },
            new() { SessionId = 12, MaterialId = 99 },
        };
        var sessionSet = MockDbSetFactory.Create(sessionLinks);
        sessionSet.Setup(x => x.RemoveRange(It.IsAny<IEnumerable<SessionMaterial>>()))
            .Callback<IEnumerable<SessionMaterial>>(removed =>
            {
                foreach (var item in removed.ToList()) sessionLinks.Remove(item);
            });
        f.Context.SetupGet(c => c.SessionMaterials).Returns(sessionSet.Object);

        await f.Handler.Handle(new(7), default);

        Assert.Equal(99, Assert.Single(sessionLinks).MaterialId);
        Assert.Empty(f.Materials);
        Assert.Single(f.Deletions);
    }
    [Fact]
    public async Task Handle_WithOwnedFile_QueuesCleanupWithMetadataDeletion()
    {
        // Arrange
        var fixture = CreateFixture(FileType.Pdf, ownerId: 2);

        // Act
        await fixture.Handler.Handle(new DeleteMaterialCommand(7), CancellationToken.None);

        // Assert
        Assert.Empty(fixture.Materials);
        fixture.Storage.Verify(
            service => service.DeleteFileAsync("materials/lesson.pdf", It.IsAny<CancellationToken>()),
            Times.Never);
        Assert.Equal("materials/lesson.pdf", Assert.Single(fixture.Deletions).StorageKey);
        fixture.Context.Verify(
            context => context.SaveChangesAsync(It.IsAny<CancellationToken>()),
            Times.Once);
    }

    [Fact]
    public async Task Handle_WithExternalLink_DeletesMetadataWithoutDeletingStorageObject()
    {
        // Arrange
        var fixture = CreateFixture(FileType.Link, ownerId: 2);

        // Act
        await fixture.Handler.Handle(new DeleteMaterialCommand(7), CancellationToken.None);

        // Assert
        Assert.Empty(fixture.Materials);
        Assert.Empty(fixture.Deletions);
        fixture.Storage.Verify(
            service => service.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()),
            Times.Never);
    }

    [Fact]
    public async Task Handle_WhenMaterialBelongsToAnotherMentor_ThrowsNotFoundWithoutMutation()
    {
        // Arrange
        var fixture = CreateFixture(FileType.Pdf, ownerId: 8, assignedMentorId: 8);

        // Act
        var exception = await Record.ExceptionAsync(() => fixture.Handler.Handle(
            new DeleteMaterialCommand(7), CancellationToken.None));

        // Assert
        Assert.IsType<NotFoundException>(exception);
        Assert.Single(fixture.Materials);
        fixture.Context.Verify(
            context => context.SaveChangesAsync(It.IsAny<CancellationToken>()),
            Times.Never);
        fixture.Storage.Verify(
            service => service.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()),
            Times.Never);
    }

    [Fact]
    public async Task Handle_WhenMaterialWasCopiedByAnotherMentor_AllowsAssignedClassMentorToDelete()
    {
        var fixture = CreateFixture(FileType.Pdf, ownerId: 8, assignedMentorId: 2);

        await fixture.Handler.Handle(new DeleteMaterialCommand(7), CancellationToken.None);

        Assert.Empty(fixture.Materials);
        fixture.Storage.Verify(
            service => service.DeleteFileAsync("materials/lesson.pdf", It.IsAny<CancellationToken>()),
            Times.Never);
        Assert.Single(fixture.Deletions);
    }

    [Fact]
    public async Task Handle_WhenDatabaseSaveFails_DoesNotDeleteCloudObject()
    {
        // Arrange
        var fixture = CreateFixture(FileType.Pdf, ownerId: 2);
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new Microsoft.EntityFrameworkCore.DbUpdateException("Save failed"));

        // Act
        var exception = await Record.ExceptionAsync(() => fixture.Handler.Handle(
            new DeleteMaterialCommand(7), CancellationToken.None));

        // Assert
        Assert.IsType<Microsoft.EntityFrameworkCore.DbUpdateException>(exception);
        fixture.Storage.VerifyNoOtherCalls();
    }

    [Fact]
    public void Validate_WithNonPositiveId_FailsValidation()
    {
        // Arrange
        var validator = new DeleteMaterialCommandValidator();

        // Act
        var result = validator.Validate(new DeleteMaterialCommand(0));

        // Assert
        Assert.False(result.IsValid);
    }

    private static Fixture CreateFixture(
        FileType fileType,
        long ownerId,
        long? assignedMentorId = null)
    {
        var mentor = new User
        {
            Id = 2,
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };
        var materials = new List<Material>
        {
            new()
            {
                Id = 7,
                Title = "Lesson",
                FileType = fileType,
                FileUrl = fileType == FileType.Link ? "https://example.com/lesson" : "materials/lesson.pdf",
                SkillAreaId = 1,
                ClassId = 10,
                UploadedBy = ownerId,
                Class = new Class { Id = 10, MentorId = assignedMentorId ?? ownerId }
            }
        };
        var materialSet = MockDbSetFactory.Create(materials);
        materialSet.Setup(set => set.Remove(It.IsAny<Material>()))
            .Callback<Material>(material => materials.Remove(material));

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users)
            .Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Materials).Returns(materialSet.Object);
        context.SetupGet(item => item.SessionMaterials).Returns(MockDbSetFactory.Create(new List<SessionMaterial>()).Object);
        context.SetupGet(item => item.ClassMaterials).Returns(MockDbSetFactory.Create(new List<ClassMaterial>()).Object);
        var deletions = new List<AssignmentFileDeletion>();
        context.SetupGet(item => item.AssignmentFileDeletions).Returns(MockDbSetFactory.Create(deletions).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());

        var storage = new Mock<IFileStorageService>();
        storage.Setup(service => service.DeleteFileAsync(
                It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        var handler = new DeleteMaterialCommandHandler(
            context.Object,
            currentUser.Object);
        return new Fixture(context, storage, materials, deletions, handler);
    }

    private sealed record Fixture(
        Mock<IApplicationDbContext> Context,
        Mock<IFileStorageService> Storage,
        IList<Material> Materials,
        IList<AssignmentFileDeletion> Deletions,
        DeleteMaterialCommandHandler Handler);
}
