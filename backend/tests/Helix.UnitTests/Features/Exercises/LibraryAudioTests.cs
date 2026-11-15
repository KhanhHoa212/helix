using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.Commands.LibraryAudio;
using Helix.Application.Features.Exercises.Commands.UploadExerciseAudio;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using MediatR;
using Moq;
namespace Helix.UnitTests.Features.Exercises;
public class LibraryAudioTests
{
    [Theory]
    [InlineData(1, false, true)]
    [InlineData(0, false, true)]
    [InlineData(99, false, false)]
    [InlineData(1, true, false)]
    public async Task Use_OnlyActivePersonalOrSharedAudio_CanReachAssignmentUpload(long owner, bool archived, bool allowed)
    {
        var f = new Fixture(); f.Material.LibraryOwnerId = owner;
        if (archived) f.Material.ArchivedAt = DateTimeOffset.UtcNow;
        var handler = new UseLibraryAudioHandler(f.Db.Object, f.User, f.Storage.Object, f.Mediator.Object);
        if (allowed)
        {
            var audio = await handler.Handle(new(10, 5), default);
            Assert.Equal("assignment/copy.wav", audio.StorageKey);
            f.Mediator.Verify(m => m.Send(It.Is<UploadExerciseAudioCommand>(c => c.AssignmentId == 10 && c.FileName == "Clip.wav" && c.FileSize == 12), It.IsAny<CancellationToken>()), Times.Once);
        }
        else
        {
            Assert.NotNull(await Record.ExceptionAsync(() => handler.Handle(new(10, 5), default)));
            f.Storage.Verify(s => s.DownloadFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        }
    }
    [Fact]
    public async Task Use_MaximumLengthTitle_PreservesExtensionWithinAttachmentLimit()
    {
        var f = new Fixture();
        f.Material.Title = new string('x', 255);
        await new UseLibraryAudioHandler(f.Db.Object, f.User, f.Storage.Object, f.Mediator.Object)
            .Handle(new(10, 5), default);
        f.Mediator.Verify(x => x.Send(It.Is<UploadExerciseAudioCommand>(c =>
            c.FileName.Length == 255 && c.FileName.EndsWith(".wav")), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Use_PublishedAssignment_DoesNotDownloadOrCopy()
    {
        var f = new Fixture(); f.Assignment.Status = AssignmentStatus.Published;
        await Assert.ThrowsAsync<ConflictException>(() => new UseLibraryAudioHandler(f.Db.Object, f.User, f.Storage.Object, f.Mediator.Object).Handle(new(10, 5), default));
        f.Storage.Verify(s => s.DownloadFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }
    [Fact]
    public async Task Save_ForeignAttachment_DoesNotReadStorageOrCreateLibraryFile()
    {
        var f = new Fixture();
        await Assert.ThrowsAsync<NotFoundException>(() => new SaveAudioToLibraryHandler(f.Db.Object, f.User, f.Storage.Object, f.Mediator.Object).Handle(new(10, "another-assignment/audio.wav"), default));
        f.Storage.Verify(s => s.DownloadFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }
    [Fact]
    public async Task Use_OversizedStorageObject_StopsBeforeAssignmentUpload()
    {
        var f = new Fixture();
        f.Storage.Setup(s => s.DownloadFileAsync("library/clip.wav", It.IsAny<CancellationToken>()))
            .ReturnsAsync(new MemoryStream(new byte[10 * 1024 * 1024 + 1]));
        await Assert.ThrowsAsync<ConflictException>(() => new UseLibraryAudioHandler(f.Db.Object, f.User, f.Storage.Object, f.Mediator.Object).Handle(new(10, 5), default));
        f.Mediator.Verify(x => x.Send(It.IsAny<UploadExerciseAudioCommand>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Save_OwnAttachment_DelegatesToPrivateLibraryUploadWithActualLength()
    {
        var f = new Fixture();
        f.Db.SetupGet(x => x.AssignmentAttachments).Returns(MockDbSetFactory.Create<AssignmentAttachment>([
            new() { AssignmentId = 10, FileUrl = "library/clip.wav", FileName = "clip.wav" }
        ]).Object);
        f.Mediator.Setup(x => x.Send(It.IsAny<Helix.Application.Features.Materials.Commands.CreateMaterial.CreateMaterialCommand>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new Helix.Application.Features.Materials.DTOs.MaterialDto(7, "clip.wav", null, FileType.Audio, 12, 1, "Listening", MaterialLevel.All, null, 1, DateTimeOffset.UtcNow));
        var saved = await new SaveAudioToLibraryHandler(f.Db.Object, f.User, f.Storage.Object, f.Mediator.Object).Handle(new(10, "library/clip.wav"), default);
        Assert.Equal(7, saved.Id);
        f.Mediator.Verify(x => x.Send(It.Is<Helix.Application.Features.Materials.Commands.CreateMaterial.CreateMaterialCommand>(c => c.ClassId == null && !c.Shared && c.FileType == FileType.Audio && c.ContentType == "audio/wav" && c.FileSize == 12), It.IsAny<CancellationToken>()), Times.Once);
    }

    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Db = new();
        public ICurrentUserService User = Mock.Of<ICurrentUserService>(u => u.IsAuthenticated == true && u.UserId == "1");
        public Mock<IFileStorageService> Storage = new();
        public Mock<IMediator> Mediator = new();
        public Assignment Assignment = new() { Id = 10, Class = new() { MentorId = 1 }, Status = AssignmentStatus.Draft };
        public Material Material = new() { Id = 5, LibraryOwnerId = 1, FileType = FileType.Audio, FileUrl = "library/clip.wav", Title = "Clip" };
        public Fixture()
        {
            Db.SetupGet(x => x.Users).Returns(MockDbSetFactory.Create<User>([new() { Id = 1, Role = UserRole.Mentor, Status = UserStatus.Active }]).Object);
            Db.SetupGet(x => x.Assignments).Returns(MockDbSetFactory.Create<Assignment>([Assignment]).Object);
            Db.SetupGet(x => x.Materials).Returns(MockDbSetFactory.Create<Material>([Material]).Object);
            Db.SetupGet(x => x.AssignmentAttachments).Returns(MockDbSetFactory.Create<AssignmentAttachment>([]).Object);
            Storage.Setup(s => s.DownloadFileAsync("library/clip.wav", It.IsAny<CancellationToken>())).ReturnsAsync(() => new MemoryStream("RIFF1234WAVE"u8.ToArray()));
            Mediator.Setup(m => m.Send(It.IsAny<UploadExerciseAudioCommand>(), It.IsAny<CancellationToken>())).ReturnsAsync(new ExerciseAudioDto("assignment/copy.wav", "Clip.wav"));
        }
    }
}
