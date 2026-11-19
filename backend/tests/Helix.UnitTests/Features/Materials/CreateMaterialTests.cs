using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.Commands.CreateMaterial;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Materials;

public class CreateMaterialTests
{
    [Fact]
    public void Validate_WhenLinkUsesHttp_IsInvalid()
    {
        // Arrange
        var validator = new CreateMaterialCommandValidator();
        var command = new CreateMaterialCommand(
            1, "Link", null, FileType.Link, 1, MaterialLevel.All,
            null, null, null, null, "http://example.com");

        // Act
        var result = validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenDeclaredTypeDoesNotMatchExtension_IsInvalid()
    {
        var validator = new CreateMaterialCommandValidator();
        var command = new CreateMaterialCommand(
            1, "Lesson", null, FileType.Pdf, 1, MaterialLevel.All,
            new MemoryStream([1]), "lesson.mp4", "video/mp4", 1, null);

        var result = validator.Validate(command);

        Assert.False(result.IsValid);
    }

    [Fact]
    public async Task Handle_WithFile_UploadsToR2AndStoresKey()
    {
        // Arrange
        var fixture = CreateFixture();
        var handler = fixture.CreateHandler();
        var command = new CreateMaterialCommand(
            10, "Lesson", null, FileType.Pdf, 1, MaterialLevel.All,
            new MemoryStream([1, 2]), "lesson.pdf", "application/pdf", 2, null);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(FileType.Pdf, result.FileType);
        Assert.Single(fixture.Materials);
        Assert.Equal("materials/lesson.pdf", fixture.Materials[0].FileUrl);
        Assert.Null(fixture.Materials[0].ClassId);
        Assert.Equal(2, fixture.Materials[0].LibraryOwnerId);
        Assert.True(result.IsAttachedToClass);
    }

    [Fact]
    public async Task Handle_WithUnassignedMentor_ThrowsForbiddenBeforeUpload()
    {
        // Arrange
        var fixture = CreateFixture(classMentorId: 8);
        var handler = fixture.CreateHandler();
        var command = new CreateMaterialCommand(
            10, "Lesson", null, FileType.Pdf, 1, MaterialLevel.All,
            new MemoryStream([1]), "lesson.pdf", "application/pdf", 1, null);

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(command, CancellationToken.None));

        // Assert
        Assert.IsType<ForbiddenAccessException>(exception);
        fixture.Storage.Verify(service => service.UploadFileAsync(
            It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenJournalSaveFails_DoesNotUploadOrDeleteCloudFile()
    {
        var fixture = CreateFixture();
        fixture.Context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateException("save failed"));
        var command = new CreateMaterialCommand(
            10, "Lesson", null, FileType.Pdf, 1, MaterialLevel.All,
            new MemoryStream([1]), "lesson.pdf", "application/pdf", 1, null);

        var exception = await Record.ExceptionAsync(() =>
            fixture.CreateHandler().Handle(command, CancellationToken.None));

        Assert.IsType<DbUpdateException>(exception);
        fixture.Storage.Verify(service => service.DeleteFileAsync(
            It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        fixture.Storage.Verify(service => service.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(),
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData("clip.mp3")]
    [InlineData("clip.wav")]
    [InlineData("clip.m4a")]
    [InlineData("clip.ogg")]
    public void Validate_AudioMaterial_AcceptsSupportedExtensions(string name)
    {
        using var stream = new MemoryStream(new byte[12]);
        Assert.True(new CreateMaterialCommandValidator().Validate(new CreateMaterialCommand(
            null, "Listening", null, FileType.Audio, 1, MaterialLevel.All, stream, name, "audio/wav", stream.Length, null)).IsValid);
    }

    [Fact]
    public async Task Handle_RenamedAudio_RejectsBeforeStorageAndJournal()
    {
        var fixture = CreateFixture();
        using var stream = new MemoryStream("This is not audio"u8.ToArray());
        await Assert.ThrowsAsync<ValidationException>(() => fixture.CreateHandler().Handle(new CreateMaterialCommand(
            10, "Listening", null, FileType.Audio, 1, MaterialLevel.All, stream, "renamed.wav", "audio/wav", stream.Length, null), default));
        fixture.Storage.Verify(x => x.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        fixture.Context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_Audio_UsesCanonicalMimeAndKeepsFileInPrivateLibrary()
    {
        var fixture = CreateFixture();
        using var content = new MemoryStream("RIFF1234WAVE"u8.ToArray());
        var material = await fixture.CreateHandler().Handle(new CreateMaterialCommand(
            null, "Clip", null, FileType.Audio, 1, MaterialLevel.All,
            content, "clip.wav", "application/octet-stream", content.Length, null), default);
        Assert.Equal(FileType.Audio, material.FileType);
        Assert.Equal(2, Assert.Single(fixture.Materials).LibraryOwnerId);
        Assert.False(material.IsShared);
        fixture.Storage.Verify(x => x.UploadFileAtKeyAsync(It.IsAny<Stream>(), "clip.wav", "audio/wav", It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_AudioHashAlreadyStoredAsAnotherType_DoesNotReturnWrongMaterial()
    {
        var fixture = CreateFixture();
        var bytes = "RIFF1234WAVE"u8.ToArray();
        fixture.Materials.Add(new Material { Id = 30, LibraryOwnerId = 2, FileType = FileType.Video,
            ContentHash = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(bytes)).ToLowerInvariant(),
            Title = "Existing video", NormalizedName = "EXISTING VIDEO" });
        using var content = new MemoryStream(bytes);
        await Assert.ThrowsAsync<ConflictException>(() => fixture.CreateHandler().Handle(new CreateMaterialCommand(
            null, "Clip", null, FileType.Audio, 1, MaterialLevel.All, content, "clip.wav", "audio/wav", bytes.Length, null), default));
        fixture.Storage.Verify(x => x.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        Assert.Single(fixture.Materials);
    }

    private static Fixture CreateFixture(long classMentorId = 2)
    {
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, MentorId = classMentorId };
        var skill = new SkillArea { Id = 1, Name = "Reading" };
        var materials = new List<Material>();
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Classes).Returns(MockDbSetFactory.Create(new List<Class> { classEntity }).Object);
        context.SetupGet(item => item.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea> { skill }).Object);
        context.SetupGet(item => item.Materials).Returns(MockDbSetFactory.Create(materials).Object);
        context.SetupGet(item => item.AssetOperationLogs).Returns(MockDbSetFactory.Create<AssetOperationLog>([]).Object);
        context.SetupGet(item => item.ClassMaterials).Returns(MockDbSetFactory.Create<ClassMaterial>([]).Object);
        context.Setup(x => x.ExecuteMaterialLibraryAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((long _, Func<CancellationToken, Task> action, CancellationToken token) => action(token));
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns("2");
        var storage = new Mock<IFileStorageService>();
        storage.Setup(service => service.GenerateStorageKey(It.IsAny<string>())).Returns("materials/lesson.pdf");
        storage.Setup(service => service.UploadFileAtKeyAsync(
                It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("materials/lesson.pdf");
        return new Fixture(context, currentUser, storage, materials);
    }

    private sealed record Fixture(
        Mock<IApplicationDbContext> Context,
        Mock<ICurrentUserService> CurrentUser,
        Mock<IFileStorageService> Storage,
        IList<Material> Materials)
    {
        public CreateMaterialCommandHandler CreateHandler() => new(Context.Object, CurrentUser.Object, Storage.Object);
    }
}
