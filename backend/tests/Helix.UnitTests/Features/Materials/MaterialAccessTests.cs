using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.Queries.GetMaterialAccessUrl;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Materials;

public class MaterialAccessTests
{
    [Theory]
    [InlineData("legacy")]
    [InlineData("class")]
    [InlineData("session")]
    public async Task Handle_Coordinator_CanReadOnlyClassLinkedPrivateMaterials(string scope)
    {
        var fixture = CreateFixture(8, scope, UserRole.Coordinator);
        Assert.Equal("https://signed.example/lesson", await fixture.Handler.Handle(new(7), default));
    }

    [Theory]
    [InlineData("legacy")]
    [InlineData("class")]
    [InlineData("session")]
    public async Task Handle_Admin_CanReadClassLinkedPrivateMaterials(string scope)
    {
        var fixture = CreateFixture(8, scope, UserRole.Admin);
        Assert.Equal("https://signed.example/lesson", await fixture.Handler.Handle(new(7), default));
    }

    [Fact]
    public async Task Handle_Admin_CannotReadUnattachedPrivateMaterial()
    {
        var fixture = CreateFixture(8, role: UserRole.Admin);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => fixture.Handler.Handle(new(7), default));
    }

    [Fact]
    public async Task Handle_Coordinator_CannotReadUnattachedPrivateMaterial()
    {
        var fixture = CreateFixture(8, role: UserRole.Coordinator);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => fixture.Handler.Handle(new(7), default));
        fixture.Storage.Verify(x => x.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan?>(),
            It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_Link_ReturnsExternalUrl_NotDescriptionOrSignedStorageUrl()
    {
        var fixture = CreateFixture(8, "class", UserRole.Coordinator, FileType.Link);
        Assert.Equal("https://example.test/reading", await fixture.Handler.Handle(new(7), default));
        fixture.Storage.Verify(x => x.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan?>(),
            It.IsAny<CancellationToken>()), Times.Never);
    }
    [Fact]
    public async Task Handle_DownloadWhenAuthorized_ReturnsSignedAttachmentWithExtension()
    {
        var fixture = CreateFixture(ownerId: 2);
        fixture.Storage.Setup(service => service.GetPresignedDownloadUrlAsync(
            "materials/lesson.pdf", "Lesson.pdf", TimeSpan.FromMinutes(15), It.IsAny<CancellationToken>()))
            .ReturnsAsync("https://signed.example/download");

        var result = await fixture.Handler.Handle(new GetMaterialAccessUrlQuery(7, Download: true), default);

        Assert.Equal("https://signed.example/download", result);
        fixture.Storage.Verify(service => service.GetPresignedDownloadUrlAsync(
            "materials/lesson.pdf", "Lesson.pdf", TimeSpan.FromMinutes(15), It.IsAny<CancellationToken>()), Times.Once);
        fixture.Storage.Verify(service => service.GetPresignedUrlAsync(
            It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_DownloadWhenOutsideScope_DoesNotMintAttachmentUrl()
    {
        var fixture = CreateFixture(ownerId: 8);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => fixture.Handler.Handle(new GetMaterialAccessUrlQuery(7, Download: true), default));
        fixture.Storage.Verify(service => service.GetPresignedDownloadUrlAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenMentorOwnsMaterial_ReturnsAccessUrl()
    {
        // Arrange
        var fixture = CreateFixture(ownerId: 2);

        // Act
        var result = await fixture.Handler.Handle(
            new GetMaterialAccessUrlQuery(7), CancellationToken.None);

        // Assert
        Assert.Equal("https://signed.example/lesson", result);
        fixture.Storage.Verify(service => service.GetPresignedUrlAsync(
            "materials/lesson.pdf", TimeSpan.FromMinutes(15), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenMaterialBelongsToAnotherMentor_ThrowsForbidden()
    {
        // Arrange
        var fixture = CreateFixture(ownerId: 8);

        // Act
        var exception = await Record.ExceptionAsync(() => fixture.Handler.Handle(
            new GetMaterialAccessUrlQuery(7), CancellationToken.None));

        // Assert
        Assert.IsType<ForbiddenAccessException>(exception);
        fixture.Storage.Verify(service => service.GetPresignedUrlAsync(
            It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData("legacy")]
    [InlineData("class")]
    [InlineData("session")]
    public async Task Handle_AssignedMentorDidNotUploadMaterial_CanReadLinkedFile(string scope)
    {
        var fixture = CreateFixture(ownerId: 8, assignedScope: scope);

        var result = await fixture.Handler.Handle(new GetMaterialAccessUrlQuery(7), default);

        Assert.Equal("https://signed.example/lesson", result);
    }

    private static Fixture CreateFixture(long ownerId, string? assignedScope = null,
        UserRole role = UserRole.Mentor, FileType type = FileType.Pdf)
    {
        var mentor = new User { Id = 2, Role = role, Status = UserStatus.Active };
        var material = new Material
        {
            Id = 7,
            Title = "Lesson",
            FileType = type,
            FileUrl = type == FileType.Link ? "https://example.test/reading" : "materials/lesson.pdf",
            Description = "This is a description, not a URL.",
            UploadedBy = ownerId,
            SessionMaterials = []
        };
        if (assignedScope == "legacy")
        {
            material.ClassId = 10;
            material.Class = new Class { Id = 10, MentorId = 2 };
        }
        if (assignedScope == "class")
            material.ClassMaterials.Add(new ClassMaterial { Class = new Class { Id = 10, MentorId = 2 } });
        if (assignedScope == "session")
            material.SessionMaterials.Add(new SessionMaterial
                { Session = new Session { MentorId = 2, Class = new Class() } });
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users)
            .Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Materials)
            .Returns(MockDbSetFactory.Create(new List<Material> { material }).Object);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());
        var storage = new Mock<IFileStorageService>();
        storage.Setup(service => service.GetPresignedUrlAsync(
                It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("https://signed.example/lesson");

        return new Fixture(
            storage,
            new GetMaterialAccessUrlQueryHandler(context.Object, currentUser.Object, storage.Object));
    }

    private sealed record Fixture(
        Mock<IFileStorageService> Storage,
        GetMaterialAccessUrlQueryHandler Handler);
}
