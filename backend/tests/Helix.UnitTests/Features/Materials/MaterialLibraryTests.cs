using System.Text;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials;
using Helix.Application.Features.Materials.Commands.CreateMaterial;
using Helix.Application.Features.Materials.Commands.SaveMaterialFolder;
using Helix.Application.Features.Materials.Commands.AttachLibraryMaterials;
using Helix.Application.Features.Materials.Commands.DeleteMaterialFolder;
using Helix.Application.Features.Materials.Commands.DetachClassMaterial;
using Helix.Application.Features.Materials.Commands.DeleteMaterial;
using Helix.Application.Features.Materials.Queries.GetMaterialLibrary;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Logging.Abstractions;

namespace Helix.UnitTests.Features.Materials;

public class MaterialLibraryTests
{
    [Fact]
    public async Task Browse_ArchiveFilter_PreservesArchivedRecordsButHidesThemFromDefaultSelection()
    {
        var f = new Fixture();
        f.Files.Add(new()
        {
            Id = 10,
            LibraryOwnerId = 7,
            Title = "Archived",
            NormalizedName = "ARCHIVED",
            ArchivedAt = DateTimeOffset.UtcNow,
            SkillAreaId = 1,
            SkillArea = new() { Id = 1, Name = "Reading" }
        });
        var browse = new GetMaterialLibraryQueryHandler(f.Context.Object, f.Current.Object);
        Assert.Empty((await browse.Handle(new(), default)).Files.Items);
        Assert.Equal(10, Assert.Single((await browse.Handle(new(Archived: true), default)).Files.Items).Id);
        f.Context.SetupGet(c => c.Classes).Returns(MockDbSetFactory.Create(new List<Class> { new() { Id = 1, MentorId = 7 } }).Object);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => new AttachLibraryMaterialsCommandHandler(f.Context.Object, f.Current.Object, Mock.Of<IAppNotificationPublisher>())
            .Handle(new(1, null, false, [10], []), default));
    }
    [Theory]
    [InlineData(UserRole.Coordinator, true, true, 0)]
    [InlineData(UserRole.Mentor, true, false, 0)]
    [InlineData(UserRole.Mentor, false, true, 7)]
    public void Owner_AllowedScope_ReturnsLibraryOwner(UserRole role, bool shared, bool write, long expected)
    {
        Assert.Equal(expected, MaterialLibraryAccess.Owner(new(7, role, UserStatus.Active), shared, write));
    }

    [Theory]
    [InlineData(UserRole.Mentor, true, true)]
    [InlineData(UserRole.Coordinator, false, false)]
    [InlineData(UserRole.Student, true, false)]
    [InlineData(UserRole.Student, false, true)]
    public void Owner_ForbiddenScope_Rejects(UserRole role, bool shared, bool write)
    {
        Assert.Throws<ForbiddenAccessException>(() => MaterialLibraryAccess.Owner(new(7, role, UserStatus.Active), shared, write));
    }

    [Fact]
    public async Task SaveFolder_RootAndChild_PersistInPrivateLibrary()
    {
        var fixture = new Fixture();
        var handler = new SaveMaterialFolderCommandHandler(fixture.Context.Object, fixture.Current.Object);
        await handler.Handle(new("Grade 4"), default);
        fixture.Folders[0].Id = 1;
        await handler.Handle(new("Unit 1", ParentId: 1), default);
        Assert.Equal(2, fixture.Folders.Count);
        Assert.All(fixture.Folders, x => Assert.Equal(7, x.LibraryOwnerId));
        Assert.Equal(1, fixture.Folders[1].ParentId);
    }

    [Fact]
    public async Task SaveFolder_NameDiffersOnlyByWhitespaceAndCase_RejectsDuplicate()
    {
        var fixture = new Fixture();
        fixture.Folders.Add(new() { Id = 1, LibraryOwnerId = 7, Name = "Unit 1", NormalizedName = "UNIT 1" });
        await Assert.ThrowsAsync<ConflictException>(() => new SaveMaterialFolderCommandHandler(fixture.Context.Object, fixture.Current.Object)
            .Handle(new(" unit 1 "), default));
    }

    [Fact]
    public async Task SaveFolder_MoveIntoDescendant_RejectsCycle()
    {
        var fixture = new Fixture();
        fixture.Folders.Add(new() { Id = 1, LibraryOwnerId = 7 });
        fixture.Folders.Add(new() { Id = 2, LibraryOwnerId = 7, ParentId = 1 });
        await Assert.ThrowsAsync<ConflictException>(() => new SaveMaterialFolderCommandHandler(fixture.Context.Object, fixture.Current.Object)
            .Handle(new("Moved", ParentId: 2, Id: 1), default));
    }

    [Fact]
    public async Task SaveFolder_AnotherMentorsParent_RejectsWithoutWriting()
    {
        var fixture = new Fixture();
        fixture.Folders.Add(new() { Id = 1, LibraryOwnerId = 99 });
        await Assert.ThrowsAsync<NotFoundException>(() => new SaveMaterialFolderCommandHandler(fixture.Context.Object, fixture.Current.Object)
            .Handle(new("Child", ParentId: 1), default));
        fixture.Context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Upload_SameContentDifferentName_ReusesExistingFileWithoutSecondCloudUpload()
    {
        var fixture = new Fixture();
        var handler = new CreateMaterialCommandHandler(fixture.Context.Object, fixture.Current.Object, fixture.Storage.Object);
        await handler.Handle(Command("First"), default);
        fixture.Files[0].Id = 42;
        var result = await handler.Handle(Command("Different name"), default);
        Assert.Equal(42, result.Id);
        Assert.Single(fixture.Files);
        fixture.Storage.Verify(x => x.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Upload_SameNameDifferentContent_RejectsBeforeCloudUpload()
    {
        var fixture = new Fixture();
        fixture.Files.Add(new() { Title = "First", NormalizedName = "FIRST", LibraryOwnerId = 7, ContentHash = "different" });
        await Assert.ThrowsAsync<ConflictException>(() => new CreateMaterialCommandHandler(fixture.Context.Object, fixture.Current.Object, fixture.Storage.Object)
            .Handle(Command(" first "), default));
        fixture.Storage.Verify(x => x.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Upload_MentorToSharedLibrary_RejectsBeforeCloudUpload()
    {
        var fixture = new Fixture();
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => new CreateMaterialCommandHandler(fixture.Context.Object, fixture.Current.Object, fixture.Storage.Object)
            .Handle(Command("First") with { Shared = true }, default));
        Assert.Empty(fixture.Files);
    }

    [Theory]
    [InlineData("")]
    [InlineData("../child")]
    [InlineData("..")]
    public void SaveFolder_InvalidName_FailsValidation(string name) =>
        Assert.False(new SaveMaterialFolderCommandValidator().Validate(new SaveMaterialFolderCommand(name)).IsValid);

    private static CreateMaterialCommand Command(string title) => new(null, title, null, FileType.Pdf, 1,
        MaterialLevel.All, new MemoryStream(Encoding.UTF8.GetBytes("example")), "test.pdf", "application/pdf", 7, null);

    [Fact]
    public async Task Browse_PrivateLibrary_DoesNotExposeOtherMentorsOrSharedFiles()
    {
        var fixture = new Fixture();
        fixture.Files.Add(new() { Id = 1, LibraryOwnerId = 7, SkillArea = new() { Name = "Reading" } });
        fixture.Files.Add(new() { Id = 2, LibraryOwnerId = 99 });
        fixture.Files.Add(new() { Id = 3, LibraryOwnerId = 0 });
        var result = await new GetMaterialLibraryQueryHandler(fixture.Context.Object, fixture.Current.Object)
            .Handle(new(), default);
        Assert.Equal(1, Assert.Single(result.Files.Items).Id);
    }

    [Fact]
    public async Task Attach_FolderAndExplicitFileOverlap_CreatesOnlyOneLinkAndRetryAddsNothing()
    {
        var fixture = new Fixture();
        fixture.Folders.Add(new() { Id = 1, LibraryOwnerId = 7 });
        fixture.Folders.Add(new() { Id = 2, ParentId = 1, LibraryOwnerId = 7 });
        fixture.Files.Add(new() { Id = 42, LibraryOwnerId = 7, FolderId = 2 });
        var links = new List<ClassMaterial>();
        fixture.Context.SetupGet(x => x.Classes).Returns(MockDbSetFactory.Create<Class>([new() { Id = 10, MentorId = 7 }]).Object);
        fixture.Context.SetupGet(x => x.ClassMaterials).Returns(MockDbSetFactory.Create(links).Object);
        var handler = new AttachLibraryMaterialsCommandHandler(fixture.Context.Object, fixture.Current.Object, Mock.Of<IAppNotificationPublisher>());
        var request = new AttachLibraryMaterialsCommand(10, null, false, [42], [1]);
        Assert.Equal(1, await handler.Handle(request, default));
        Assert.Equal(0, await handler.Handle(request, default));
        Assert.Equal(42, Assert.Single(links).MaterialId);
        fixture.Storage.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task DeleteFolder_EmptyOwnedFolder_DeletesOnlyFolder()
    {
        var fixture = new Fixture();
        fixture.Folders.Add(new() { Id = 1, LibraryOwnerId = 7 });

        var folders = MockDbSetFactory.Create(fixture.Folders);
        folders.Setup(x => x.Remove(It.IsAny<MaterialFolder>()))
            .Callback<MaterialFolder>(folder => fixture.Folders.Remove(folder));
        fixture.Context.SetupGet(x => x.MaterialFolders).Returns(folders.Object);

        await new DeleteMaterialFolderCommandHandler(fixture.Context.Object, fixture.Current.Object)
            .Handle(new(1), default);

        Assert.Empty(fixture.Folders);
        fixture.Storage.VerifyNoOtherCalls();
        fixture.Context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task DeleteFolder_HasChildrenOrFiles_RejectsWithoutDeleting(bool childFolder)
    {
        var fixture = new Fixture();
        fixture.Folders.Add(new() { Id = 1, LibraryOwnerId = 7 });
        if (childFolder)
            fixture.Folders.Add(new() { Id = 2, ParentId = 1, LibraryOwnerId = 7 });
        else
            fixture.Files.Add(new() { Id = 42, FolderId = 1, LibraryOwnerId = 7 });

        await Assert.ThrowsAsync<ConflictException>(() =>
            new DeleteMaterialFolderCommandHandler(fixture.Context.Object, fixture.Current.Object)
                .Handle(new(1), default));

        Assert.Contains(fixture.Folders, x => x.Id == 1);
        fixture.Context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task DeleteFolder_OtherMentorsFolder_Rejects()
    {
        var fixture = new Fixture();
        fixture.Folders.Add(new() { Id = 1, LibraryOwnerId = 99 });

        await Assert.ThrowsAsync<NotFoundException>(() =>
            new DeleteMaterialFolderCommandHandler(fixture.Context.Object, fixture.Current.Object)
                .Handle(new(1), default));

        Assert.Single(fixture.Folders);
    }

    [Fact]
    public async Task DetachClassMaterial_OwnedClass_RemovesLinkAndKeepsOriginal()
    {
        var fixture = new Fixture();
        fixture.Files.Add(new() { Id = 42, LibraryOwnerId = 7 });
        var links = new List<ClassMaterial> { new() { ClassId = 10, MaterialId = 42 } };
        fixture.Context.SetupGet(x => x.Classes).Returns(MockDbSetFactory.Create<Class>([new() { Id = 10, MentorId = 7 }]).Object);
        var classMaterials = MockDbSetFactory.Create(links);
        classMaterials.Setup(x => x.Remove(It.IsAny<ClassMaterial>()))
            .Callback<ClassMaterial>(link => links.Remove(link));
        fixture.Context.SetupGet(x => x.ClassMaterials).Returns(classMaterials.Object);
        fixture.Context.SetupGet(x => x.SessionMaterials).Returns(MockDbSetFactory.Create(new List<SessionMaterial>()).Object);

        await new DetachClassMaterialCommandHandler(fixture.Context.Object, fixture.Current.Object)
            .Handle(new(10, 42), default);

        Assert.Empty(links);
        Assert.Equal(42, Assert.Single(fixture.Files).Id);
        fixture.Storage.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task DetachClassMaterial_FileOnlyInSessions_RemovesThisClassSessionLinksOnly()
    {
        var fixture = new Fixture();
        fixture.Files.Add(new() { Id = 42, LibraryOwnerId = 0 });
        fixture.Context.SetupGet(x => x.Classes).Returns(MockDbSetFactory.Create<Class>([new() { Id = 10, MentorId = 7 }]).Object);
        fixture.Context.SetupGet(x => x.ClassMaterials).Returns(MockDbSetFactory.Create(new List<ClassMaterial>()).Object);
        var sessionLinks = new List<SessionMaterial>
        {
            new() { SessionId = 1, MaterialId = 42, Session = new() { Id = 1, ClassId = 10 } },
            new() { SessionId = 2, MaterialId = 42, Session = new() { Id = 2, ClassId = 10 } },
            new() { SessionId = 3, MaterialId = 42, Session = new() { Id = 3, ClassId = 11 } },
        };
        var sessionMaterials = MockDbSetFactory.Create(sessionLinks);
        sessionMaterials.Setup(x => x.RemoveRange(It.IsAny<IEnumerable<SessionMaterial>>()))
            .Callback<IEnumerable<SessionMaterial>>(removed =>
            {
                foreach (var item in removed.ToList()) sessionLinks.Remove(item);
            });
        fixture.Context.SetupGet(x => x.SessionMaterials).Returns(sessionMaterials.Object);

        await new DetachClassMaterialCommandHandler(fixture.Context.Object, fixture.Current.Object)
            .Handle(new(10, 42), default);

        Assert.Equal(11, Assert.Single(sessionLinks).Session.ClassId);
        Assert.Equal(42, Assert.Single(fixture.Files).Id);
        fixture.Context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task DeleteLibraryFile_UsedByClassAndSessions_RemovesLinksAndFile()
    {
        var fixture = new Fixture();
        fixture.Files.Add(new() { Id = 42, LibraryOwnerId = 7, FileType = FileType.Pdf, FileUrl = "uploads/a.pdf", Title = "A" });
        var materials = MockDbSetFactory.Create(fixture.Files);
        materials.Setup(x => x.Remove(It.IsAny<Material>())).Callback<Material>(m => fixture.Files.Remove(m));
        fixture.Context.SetupGet(x => x.Materials).Returns(materials.Object);
        var classLinks = new List<ClassMaterial> { new() { ClassId = 10, MaterialId = 42 } };
        var sessionLinks = new List<SessionMaterial> { new() { SessionId = 1, MaterialId = 42 } };
        var classSet = MockDbSetFactory.Create(classLinks);
        classSet.Setup(x => x.RemoveRange(It.IsAny<IEnumerable<ClassMaterial>>()))
            .Callback<IEnumerable<ClassMaterial>>(r => { foreach (var i in r.ToList()) classLinks.Remove(i); });
        var sessionSet = MockDbSetFactory.Create(sessionLinks);
        sessionSet.Setup(x => x.RemoveRange(It.IsAny<IEnumerable<SessionMaterial>>()))
            .Callback<IEnumerable<SessionMaterial>>(r => { foreach (var i in r.ToList()) sessionLinks.Remove(i); });
        fixture.Context.SetupGet(x => x.ClassMaterials).Returns(classSet.Object);
        fixture.Context.SetupGet(x => x.SessionMaterials).Returns(sessionSet.Object);
        var deletions = new List<AssignmentFileDeletion>();
        fixture.Context.SetupGet(x => x.AssignmentFileDeletions).Returns(MockDbSetFactory.Create(deletions).Object);

        await new DeleteMaterialCommandHandler(fixture.Context.Object, fixture.Current.Object)
            .Handle(new(42), default);

        Assert.Empty(fixture.Files);
        Assert.Empty(classLinks);
        Assert.Empty(sessionLinks);
        Assert.Equal("uploads/a.pdf", Assert.Single(deletions).StorageKey);
    }

    [Fact]
    public async Task Attach_PrivateFileFromAnotherMentor_RejectsWithoutLink()
    {
        var fixture = new Fixture();
        fixture.Files.Add(new() { Id = 42, LibraryOwnerId = 99 });
        fixture.Context.SetupGet(x => x.Classes).Returns(MockDbSetFactory.Create<Class>([new() { Id = 10, MentorId = 7 }]).Object);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            new AttachLibraryMaterialsCommandHandler(fixture.Context.Object, fixture.Current.Object, Mock.Of<IAppNotificationPublisher>())
                .Handle(new(10, null, false, [42], []), default));

        fixture.Context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Attach_ValidClassMaterials_EnqueuesMaterialAddedNotificationAndDispatches()
    {
        var fixture = new Fixture();
        fixture.Files.Add(new() { Id = 42, LibraryOwnerId = 7, Title = "Handout" });
        var classEntity = new Class { Id = 10, MentorId = 7 };
        var studentEnrollment = new Enrollment { Id = 1, ClassId = 10, StudentId = 88, Status = EnrollmentStatus.Active };
        fixture.Context.SetupGet(x => x.Classes).Returns(MockDbSetFactory.Create<Class>([classEntity]).Object);
        fixture.Context.SetupGet(x => x.Enrollments).Returns(MockDbSetFactory.Create<Enrollment>([studentEnrollment]).Object);
        var classMaterials = new List<ClassMaterial>();
        fixture.Context.SetupGet(x => x.ClassMaterials).Returns(MockDbSetFactory.Create(classMaterials).Object);
        fixture.Context.Setup(x => x.ClassMaterials.Add(It.IsAny<ClassMaterial>())).Callback<ClassMaterial>(classMaterials.Add);
        var publisher = new Mock<IAppNotificationPublisher>();

        var handler = new AttachLibraryMaterialsCommandHandler(fixture.Context.Object, fixture.Current.Object, publisher.Object);
        var result = await handler.Handle(new(10, null, false, [42], []), default);

        Assert.Equal(1, result);
        publisher.Verify(p => p.EnqueueMany(
            It.Is<IEnumerable<long>>(ids => ids.Contains(88)),
            NotificationType.MaterialAdded,
            "Tài liệu học tập mới",
            It.Is<string>(c => c.Contains("1 tài liệu mới đã được thêm vào lớp học")),
            "/student/courses"), Times.Once);
        publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Attach_ValidSessionMaterials_EnqueuesMaterialAddedNotificationForSessionAndDispatches()
    {
        var fixture = new Fixture();
        fixture.Files.Add(new() { Id = 42, LibraryOwnerId = 7, Title = "Worksheet" });
        var classEntity = new Class { Id = 10, MentorId = 7 };
        var sessionEntity = new Session { Id = 5, ClassId = 10, MentorId = 7, Status = SessionStatus.Upcoming };
        var studentEnrollment = new Enrollment { Id = 1, ClassId = 10, StudentId = 88, Status = EnrollmentStatus.Active };
        fixture.Context.SetupGet(x => x.Classes).Returns(MockDbSetFactory.Create<Class>([classEntity]).Object);
        fixture.Context.SetupGet(x => x.Sessions).Returns(MockDbSetFactory.Create<Session>([sessionEntity]).Object);
        fixture.Context.SetupGet(x => x.Enrollments).Returns(MockDbSetFactory.Create<Enrollment>([studentEnrollment]).Object);
        var sessionMaterials = new List<SessionMaterial>();
        fixture.Context.SetupGet(x => x.SessionMaterials).Returns(MockDbSetFactory.Create(sessionMaterials).Object);
        fixture.Context.Setup(x => x.SessionMaterials.Add(It.IsAny<SessionMaterial>())).Callback<SessionMaterial>(sessionMaterials.Add);
        var publisher = new Mock<IAppNotificationPublisher>();

        var handler = new AttachLibraryMaterialsCommandHandler(fixture.Context.Object, fixture.Current.Object, publisher.Object);
        var result = await handler.Handle(new(10, 5, false, [42], []), default);

        Assert.Equal(1, result);
        publisher.Verify(p => p.EnqueueMany(
            It.Is<IEnumerable<long>>(ids => ids.Contains(88)),
            NotificationType.MaterialAdded,
            "Tài liệu học tập mới",
            It.Is<string>(c => c.Contains("1 tài liệu mới đã được thêm vào buổi học")),
            "/student/courses"), Times.Once);
        publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Attach_WhenAllMaterialsAlreadyAttached_DoesNotEnqueueNotification()
    {
        var fixture = new Fixture();
        fixture.Files.Add(new() { Id = 42, LibraryOwnerId = 7, Title = "Handout" });
        var classEntity = new Class { Id = 10, MentorId = 7 };
        var studentEnrollment = new Enrollment { Id = 1, ClassId = 10, StudentId = 88, Status = EnrollmentStatus.Active };
        fixture.Context.SetupGet(x => x.Classes).Returns(MockDbSetFactory.Create<Class>([classEntity]).Object);
        fixture.Context.SetupGet(x => x.Enrollments).Returns(MockDbSetFactory.Create<Enrollment>([studentEnrollment]).Object);
        var classMaterials = new List<ClassMaterial> { new() { ClassId = 10, MaterialId = 42 } };
        fixture.Context.SetupGet(x => x.ClassMaterials).Returns(MockDbSetFactory.Create(classMaterials).Object);
        var publisher = new Mock<IAppNotificationPublisher>();

        var handler = new AttachLibraryMaterialsCommandHandler(fixture.Context.Object, fixture.Current.Object, publisher.Object);
        var result = await handler.Handle(new(10, null, false, [42], []), default);

        Assert.Equal(0, result);
        publisher.Verify(p => p.EnqueueMany(It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationType>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()), Times.Never);
        publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Upload_IncorrectDeclaredLength_RejectsBeforeCloudUpload()
    {
        var fixture = new Fixture();

        await Assert.ThrowsAsync<ConflictException>(() =>
            new CreateMaterialCommandHandler(fixture.Context.Object, fixture.Current.Object, fixture.Storage.Object)
                .Handle(Command("File") with { FileSize = 8 }, default));

        fixture.Storage.VerifyNoOtherCalls();
        Assert.Empty(fixture.Files);
    }

    [Fact]
    public async Task Upload_JournalSaveFails_DoesNotUploadCloudObject()
    {
        var fixture = new Fixture();
        fixture.Context.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("Database unavailable"));

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            new CreateMaterialCommandHandler(fixture.Context.Object, fixture.Current.Object, fixture.Storage.Object)
                .Handle(Command("File"), default));

        fixture.Storage.Verify(x => x.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(),
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        fixture.Storage.Verify(x => x.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Upload_CoordinatorSharedLibrary_PersistsSharedOwner()
    {
        var fixture = new Fixture();
        fixture.Context.SetupGet(x => x.Users).Returns(MockDbSetFactory.Create<User>(
            [new() { Id = 7, Role = UserRole.Coordinator, Status = UserStatus.Active }]).Object);

        var result = await new CreateMaterialCommandHandler(fixture.Context.Object, fixture.Current.Object, fixture.Storage.Object)
            .Handle(Command("Shared file") with { Shared = true }, default);

        Assert.True(result.IsShared);
        Assert.Equal(0, Assert.Single(fixture.Files).LibraryOwnerId);
    }

    [Fact]
    public async Task Attach_SharedFileToOwnedClass_ReusesFileWithoutCloudWrite()
    {
        var fixture = new Fixture();
        fixture.Files.Add(new() { Id = 42, LibraryOwnerId = 0 });
        var links = new List<ClassMaterial>();
        fixture.Context.SetupGet(x => x.Classes).Returns(MockDbSetFactory.Create<Class>([new() { Id = 10, MentorId = 7 }]).Object);
        fixture.Context.SetupGet(x => x.ClassMaterials).Returns(MockDbSetFactory.Create(links).Object);

        var added = await new AttachLibraryMaterialsCommandHandler(fixture.Context.Object, fixture.Current.Object, Mock.Of<IAppNotificationPublisher>())
            .Handle(new(10, null, true, [42], []), default);

        Assert.Equal(1, added);
        Assert.Equal(42, Assert.Single(links).MaterialId);
        Assert.Single(fixture.Files);
        fixture.Storage.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task DetachClassMaterial_AnotherMentorsClass_RejectsWithoutWriting()
    {
        var fixture = new Fixture();
        fixture.Context.SetupGet(x => x.Classes).Returns(MockDbSetFactory.Create<Class>([new() { Id = 10, MentorId = 99 }]).Object);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            new DetachClassMaterialCommandHandler(fixture.Context.Object, fixture.Current.Object)
                .Handle(new(10, 42), default));

        fixture.Context.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Upload_SameFileToTwoClasses_ReusesOneCloudObjectAndAddsTwoLinks()
    {
        var fixture = new Fixture();
        var links = new List<ClassMaterial>();
        fixture.Context.SetupGet(x => x.Classes).Returns(MockDbSetFactory.Create<Class>(
            [new() { Id = 10, MentorId = 7 }, new() { Id = 11, MentorId = 7 }]).Object);
        fixture.Context.SetupGet(x => x.ClassMaterials).Returns(MockDbSetFactory.Create(links).Object);
        var publisher = new Mock<IAppNotificationPublisher>();
        var handler = new CreateMaterialCommandHandler(fixture.Context.Object, fixture.Current.Object, fixture.Storage.Object, publisher.Object);

        await handler.Handle(Command("Lesson") with { ClassId = 10 }, default);
        fixture.Files[0].Id = 42;
        links[0].MaterialId = 42;
        await handler.Handle(Command("Lesson") with { ClassId = 11 }, default);
        await handler.Handle(Command("Lesson") with { ClassId = 11 }, default);

        Assert.Single(fixture.Files);
        Assert.Equal(2, links.Count);
        Assert.Null(links[1].Material); // Existing entities must not be re-added through navigation graphs.
        fixture.Storage.Verify(x => x.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(),
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);

        // Verification: 1 notification for Class 10, 1 notification for Class 11, and 0 for re-upload to Class 11!
        publisher.Verify(p => p.EnqueueMany(
            It.IsAny<IEnumerable<long>>(),
            NotificationType.MaterialAdded,
            "Tài liệu học tập mới",
            It.Is<string>(c => c.Contains("Lesson")),
            "/student/courses"), Times.Exactly(2));
    }

    [Theory]
    [InlineData(true, true, "resolved_active")]
    [InlineData(false, true, "cleaned")]
    [InlineData(false, false, "failed")]
    public async Task ReconcileUpload_ChecksReferenceAndRequiresConfirmedDeletion(bool referenced, bool deleted, string expected)
    {
        var fixture = new Fixture();
        var journal = new AssetOperationLog
        {
            Id = 1,
            EntityId = 7,
            OperationType = MaterialLibraryUpload.OperationType,
            TargetKey = "uploads/test.pdf",
            CreatedAt = DateTimeOffset.UtcNow.AddHours(-1)
        };
        fixture.Uploads.Add(journal);
        if (referenced)
            fixture.Files.Add(new Material { FileUrl = journal.TargetKey });
        fixture.Storage.Setup(x => x.DeleteFileAsync(journal.TargetKey, It.IsAny<CancellationToken>())).ReturnsAsync(deleted);
        var service = new AssetReconciliationService(fixture.Context.Object, fixture.Storage.Object,
            NullLogger<AssetReconciliationService>.Instance);

        await service.ReconcilePendingOrFailedLogsAsync(default);

        Assert.Equal(expected, journal.Status);
        fixture.Storage.Verify(x => x.DeleteFileAsync(journal.TargetKey, It.IsAny<CancellationToken>()),
            referenced ? Times.Never() : Times.Once());
        fixture.Context.Verify(x => x.ExecuteMaterialLibraryAsync(7, It.IsAny<Func<CancellationToken, Task>>(),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task ReconcileUpload_CompletedWhileWaitingForLock_DoesNotDelete()
    {
        var fixture = new Fixture();
        var journal = new AssetOperationLog
        {
            Id = 1,
            EntityId = 7,
            OperationType = MaterialLibraryUpload.OperationType,
            TargetKey = "uploads/test.pdf",
            CreatedAt = DateTimeOffset.UtcNow.AddHours(-1)
        };
        fixture.Uploads.Add(journal);
        fixture.Context.Setup(x => x.ExecuteMaterialLibraryAsync(7, It.IsAny<Func<CancellationToken, Task>>(),
                It.IsAny<CancellationToken>()))
            .Returns((long _, Func<CancellationToken, Task> action, CancellationToken token) =>
            {
                journal.Status = "completed";
                return action(token);
            });

        await new AssetReconciliationService(fixture.Context.Object, fixture.Storage.Object,
            NullLogger<AssetReconciliationService>.Instance).ReconcilePendingOrFailedLogsAsync(default);

        Assert.Equal("completed", journal.Status);
        fixture.Storage.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task Upload_CommitResponseLost_DoesNotBlindlyDeletePossiblyCommittedFile()
    {
        var fixture = new Fixture();
        fixture.Context.Setup(x => x.ExecuteMaterialLibraryAsync(7, It.IsAny<Func<CancellationToken, Task>>(),
                It.IsAny<CancellationToken>()))
            .Returns(async (long _, Func<CancellationToken, Task> action, CancellationToken token) =>
            {
                await action(token);
                throw new IOException("Commit response lost");
            });

        await Assert.ThrowsAsync<IOException>(() => new CreateMaterialCommandHandler(fixture.Context.Object,
            fixture.Current.Object, fixture.Storage.Object).Handle(Command("File"), default));

        Assert.Equal(Assert.Single(fixture.Uploads).TargetKey, Assert.Single(fixture.Files).FileUrl);
        fixture.Storage.Verify(x => x.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Upload_StorageResponseLost_KeepsPendingJournalForCleanup()
    {
        var fixture = new Fixture();
        fixture.Storage.Setup(x => x.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(),
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ThrowsAsync(new IOException("Lost response"));

        await Assert.ThrowsAsync<IOException>(() => new CreateMaterialCommandHandler(fixture.Context.Object,
            fixture.Current.Object, fixture.Storage.Object).Handle(Command("File"), default));

        Assert.Equal("pending", Assert.Single(fixture.Uploads).Status);
        Assert.Empty(fixture.Files);
    }

    private sealed class Fixture
    {
        public List<MaterialFolder> Folders { get; } = [];
        public List<Material> Files { get; } = [];
        public List<AssetOperationLog> Uploads { get; } = [];
        public List<Enrollment> Enrollments { get; } = [];
        public Mock<IApplicationDbContext> Context { get; } = new();
        public Mock<ICurrentUserService> Current { get; } = new();
        public Mock<IFileStorageService> Storage { get; } = new();
        public Fixture()
        {
            Context.SetupGet(x => x.Users).Returns(MockDbSetFactory.Create<User>([new() { Id = 7, Role = UserRole.Mentor, Status = UserStatus.Active }]).Object);
            Context.SetupGet(x => x.MaterialFolders).Returns(MockDbSetFactory.Create(Folders).Object);
            Context.SetupGet(x => x.Materials).Returns(MockDbSetFactory.Create(Files).Object);
            Context.SetupGet(x => x.AssetOperationLogs).Returns(MockDbSetFactory.Create(Uploads).Object);
            Context.SetupGet(x => x.Enrollments).Returns(MockDbSetFactory.Create(Enrollments).Object);
            Context.SetupGet(x => x.SkillAreas).Returns(MockDbSetFactory.Create<SkillArea>([new() { Id = 1, Name = "Reading" }]).Object);
            Context.Setup(x => x.ExecuteMaterialLibraryAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> action, CancellationToken token) => action(token));
            Current.SetupGet(x => x.IsAuthenticated).Returns(true);
            Current.SetupGet(x => x.UserId).Returns("7");
            Storage.Setup(x => x.GenerateStorageKey(It.IsAny<string>())).Returns(() => $"uploads/{Guid.NewGuid():N}.pdf");
            Storage.Setup(x => x.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync((Stream _, string name, string type, string key, CancellationToken token) => key);
        }
    }
}
