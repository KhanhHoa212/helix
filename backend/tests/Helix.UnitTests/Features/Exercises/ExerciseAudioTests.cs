using System.Text;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.DeleteAssignmentAttachment;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.Commands.SaveExercise;
using Helix.Application.Features.Exercises.Commands.UploadExerciseAudio;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.Exercises.Queries.GetExerciseAudio;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.Exercises;

public class ExerciseAudioTests
{
    [Theory]
    [InlineData("clip.mp3", "ID3abcdefghi")]
    [InlineData("clip.WAV", "RIFF1234WAVE")]
    [InlineData("clip.m4a", "1234ftypM4A ")]
    [InlineData("clip.ogg", "OggSabcdefgh")]
    public async Task Validate_AudioHeaderAndExtension_AcceptsAndRewinds(string name, string data)
    {
        using var stream = new MemoryStream(Encoding.ASCII.GetBytes(data));
        await ExerciseAudio.ValidateContentAsync(stream, name, stream.Length, CancellationToken.None);
        Assert.Equal(0, stream.Position);
    }

    [Theory]
    [InlineData("clip.mp3")]
    [InlineData("clip.wav")]
    [InlineData("clip.m4a")]
    [InlineData("clip.ogg")]
    [InlineData("clip.exe")]
    public async Task Validate_RenamedText_RejectsBeforeStorage(string name)
    {
        using var stream = new MemoryStream("Not an audio file"u8.ToArray());
        await Assert.ThrowsAsync<ValidationException>(() => ExerciseAudio.ValidateContentAsync(stream, name, stream.Length, CancellationToken.None));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(10485761)]
    [InlineData(5)]
    public async Task Validate_EmptyOversizedOrMismatchedLength_Rejects(long length)
    {
        using var stream = Wav();
        await Assert.ThrowsAsync<ValidationException>(() => ExerciseAudio.ValidateContentAsync(stream, "clip.wav", length, CancellationToken.None));
    }

    [Fact]
    public async Task Upload_AssignedMentor_PersistsAttachmentWithCanonicalMime()
    {
        var f = new Fixture();
        using var stream = Wav();
        var result = await f.Upload().Handle(new(10, "clip.wav", stream.Length, stream), CancellationToken.None);
        Assert.Equal("uploads/new.wav", result.StorageKey);
        Assert.Equal(result.StorageKey, Assert.Single(f.Attachments).FileUrl);
        f.Storage.Verify(s => s.UploadFileAtKeyAsync(stream, "clip.wav", "audio/wav", result.StorageKey, It.IsAny<CancellationToken>()), Times.Once);
        f.Journal.Verify(j => j.MarkCompletedAsync(9, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Admin)]
    public async Task Upload_WrongRole_DoesNotUpload(UserRole role)
    {
        var f = new Fixture(role);
        using var stream = Wav();
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Upload().Handle(new(10, "clip.wav", stream.Length, stream), CancellationToken.None));
        Assert.Empty(f.Attachments);
        f.Journal.Verify(j => j.RecordOperationAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<long?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Upload_PublishedWhileWaitingForLock_RejectsWithoutUploading()
    {
        var f = new Fixture();
        f.Context.Setup(c => c.ExecuteAssignmentRevisionAsync(10, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((long _, Func<CancellationToken, Task> operation, CancellationToken token) => { f.Assignment.Status = AssignmentStatus.Published; return operation(token); });
        using var stream = Wav();
        await Assert.ThrowsAsync<ConflictException>(() => f.Upload().Handle(new(10, "clip.wav", stream.Length, stream), CancellationToken.None));
        Assert.Empty(f.Attachments);
        f.Storage.Verify(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        f.Journal.Verify(j => j.MarkFailedAndCleanupAsync(9, It.IsAny<string>(), CancellationToken.None), Times.Once);
    }

    [Fact]
    public async Task Upload_DatabaseFails_ReconcilesUploadedKeyAndPreservesError()
    {
        var f = new Fixture();
        var failure = new DbUpdateException("Injected write failure");
        f.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(failure);
        using var stream = Wav();
        var error = await Assert.ThrowsAsync<DbUpdateException>(() => f.Upload().Handle(new(10, "clip.wav", stream.Length, stream), CancellationToken.None));
        Assert.Same(failure, error);
        f.Journal.Verify(j => j.MarkFailedAndCleanupAsync(9, It.IsAny<string>(), CancellationToken.None), Times.Once);
        f.Journal.Verify(j => j.MarkCompletedAsync(It.IsAny<long>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Upload_TransientDatabaseFailure_CleanupMustNotPersistTheFailedAttachment()
    {
        var f = new Fixture();
        var persisted = new List<AssignmentAttachment>();
        var pending = new List<AssignmentAttachment>();
        var attachments = MockDbSetFactory.Create(persisted);
        attachments.Setup(s => s.Add(It.IsAny<AssignmentAttachment>())).Callback<AssignmentAttachment>(pending.Add);
        f.Context.SetupGet(c => c.AssignmentAttachments).Returns(attachments.Object);
        f.Context.Setup(c => c.DiscardTrackedChanges()).Callback(pending.Clear);
        var logs = new List<AssetOperationLog>();
        f.Context.SetupGet(c => c.AssetOperationLogs).Returns(MockDbSetFactory.Create(logs).Object);
        f.Context.SetupGet(c => c.AssignmentExercises).Returns(MockDbSetFactory.Create<AssignmentExercise>([]).Object);
        f.Context.SetupGet(c => c.ExerciseTemplates).Returns(MockDbSetFactory.Create<ExerciseTemplate>([]).Object);
        f.Context.SetupGet(c => c.Materials).Returns(MockDbSetFactory.Create<Material>([]).Object);
        f.Context.SetupGet(c => c.Questions).Returns(MockDbSetFactory.Create<Question>([]).Object);
        f.Context.SetupGet(c => c.SubmissionFiles).Returns(MockDbSetFactory.Create<SubmissionFile>([]).Object);
        f.Storage.Setup(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        var saves = 0;
        f.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() =>
        {
            // Journal creation succeeds, attachment insertion fails once, cleanup can save again.
            if (++saves == 2) throw new DbUpdateException("Injected transient database failure");
            foreach (var log in logs) log.Id = 9;
            persisted.AddRange(pending);
            pending.Clear();
            return 1;
        });
        var journal = new Helix.Infrastructure.Services.AssetReconciliationService(f.Context.Object, f.Storage.Object,
            NullLogger<Helix.Infrastructure.Services.AssetReconciliationService>.Instance);
        var handler = new UploadExerciseAudioCommandHandler(f.Context.Object, f.User.Object, f.Storage.Object, journal,
            NullLogger<UploadExerciseAudioCommandHandler>.Instance);
        using var stream = Wav();
        await Assert.ThrowsAsync<DbUpdateException>(() => handler.Handle(new(10, "clip.wav", stream.Length, stream), CancellationToken.None));
        Assert.Equal(3, saves);
        Assert.Empty(persisted);
        Assert.Equal("cleaned", Assert.Single(logs).Status);
        f.Storage.Verify(s => s.DeleteFileAsync("uploads/new.wav", It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Upload_JournalCompletionFails_StillReturnsCommittedAudio()
    {
        var f = new Fixture();
        f.Journal.Setup(j => j.MarkCompletedAsync(9, It.IsAny<CancellationToken>())).ThrowsAsync(new IOException());
        using var stream = Wav();
        Assert.NotNull(await f.Upload().Handle(new(10, "clip.wav", stream.Length, stream), CancellationToken.None));
        Assert.Single(f.Attachments);
        f.Journal.Verify(j => j.MarkFailedAndCleanupAsync(It.IsAny<long>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Save_ForeignAudioReference_IsRejectedWithoutSaving()
    {
        var f = new Fixture(); f.AddAudio(99);
        await Assert.ThrowsAsync<ValidationException>(() => f.Save().Handle(new(10, f.Version, f.Draft, false), CancellationToken.None));
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Save_OwnAudio_PersistsQuestionBindingAndRevokesApproval()
    {
        var f = new Fixture(); f.AddAudio();
        await f.Save().Handle(new(10, f.Version, f.Draft, false), CancellationToken.None);
        Assert.Equal(f.Audio, Assert.Single(ExerciseJson.Draft(f.Exercise.DraftJson).Questions).Audio);
        Assert.Equal("review", f.Exercise.Status);
    }

    [Fact]
    public async Task Save_SpoofedFilenameForOwnedKey_RejectsMetadataMismatch()
    {
        var f = new Fixture(); f.AddAudio();
        var draft = f.Draft with { Questions = [f.Question with { Audio = f.Audio with { FileName = "changed.mp3" } }] };
        await Assert.ThrowsAsync<ValidationException>(() => f.Save().Handle(new(10, f.Version, draft, false), CancellationToken.None));
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Delete_AttachmentReferencedByQuestion_DoesNotDeleteFile()
    {
        var f = new Fixture(); f.AddAudio();
        var handler = new DeleteAssignmentAttachmentCommandHandler(f.Context.Object, f.User.Object);
        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(new(10, 7), CancellationToken.None));
        f.Storage.Verify(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        Assert.Single(f.Attachments);
    }

    [Fact]
    public void Project_PublicQuestion_ExposesOnlyAudioPresence()
    {
        var f = new Fixture();
        var json = ExerciseJson.Write(ExerciseRules.ForStudent(f.Question));
        Assert.Contains("\"hasAudio\":true", json);
        Assert.DoesNotContain(f.Audio.StorageKey, json);
        Assert.DoesNotContain("acceptedAnswers", json);
    }

    [Fact]
    public async Task Access_EnrolledStudent_PublishedApprovedQuestion_MintsShortLivedUrl()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        Assert.Equal("https://audio.invalid/clip.wav", await f.Access().Handle(new(10, "q1"), CancellationToken.None));
        f.Storage.Verify(s => s.GetPresignedUrlAsync(f.Audio.StorageKey, TimeSpan.FromMinutes(15), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task Access_UnpublishedOrUnenrolledStudent_DoesNotMintUrl(bool published, bool enrolled)
    {
        var f = new Fixture(UserRole.Student);
        if (published) f.Publish();
        if (!enrolled) f.Enrollments.Clear();
        Assert.NotNull(await Record.ExceptionAsync(() => f.Access().Handle(new(10, "q1"), CancellationToken.None)));
        f.Storage.Verify(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Access_StudentSuppliesStorageKey_IsForbidden()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Access().Handle(new(10, null, f.Audio.StorageKey), CancellationToken.None));
    }

    [Fact]
    public async Task Access_MentorSuppliesForeignStorageKey_DoesNotMintUrl()
    {
        var f = new Fixture(); f.AddAudio(99);
        await Assert.ThrowsAsync<NotFoundException>(() => f.Access().Handle(new(10, null, f.Audio.StorageKey), CancellationToken.None));
        f.Storage.Verify(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Copy_ReusedClip_CopiesOnceAndBindsBothQuestionsToIndependentFile()
    {
        var f = new Fixture(); var logs = new List<long>();
        var draft = f.Draft with { Questions = [f.Question, f.Question with { Id = "q2" }] };
        var copy = await ExerciseAudio.CopyAsync(draft, f.Storage.Object, f.Journal.Object, logs, "template", CancellationToken.None);
        Assert.All(copy.Questions, q => Assert.Equal("uploads/new.wav", q.Audio!.StorageKey));
        Assert.Equal(f.Audio.StorageKey, draft.Questions[0].Audio!.StorageKey);
        f.Storage.Verify(s => s.CopyFileAsync(f.Audio.StorageKey, "uploads/new.wav", It.IsAny<CancellationToken>()), Times.Once);
        Assert.Single(logs);
    }

    private static MemoryStream Wav() => new("RIFF1234WAVE"u8.ToArray());
    private sealed class Fixture
    {
        public DateTimeOffset Version { get; } = new(2026, 10, 1, 0, 0, 0, TimeSpan.Zero);
        public Mock<IApplicationDbContext> Context { get; } = new();
        public Mock<ICurrentUserService> User { get; } = new();
        public Mock<IFileStorageService> Storage { get; } = new();
        public Mock<IAssetReconciliationService> Journal { get; } = new();
        public Mock<IExercisePdfService> Pdf { get; } = new();
        public List<AssignmentAttachment> Attachments { get; } = [];
        public List<Enrollment> Enrollments { get; } = [new() { ClassId = 20, StudentId = 2, Status = EnrollmentStatus.Active }];
        public ExerciseAudioDto Audio { get; } = new("uploads/original.wav", "clip.wav");
        public ExerciseQuestionDto Question => new("q1", "SingleChoice", "Listen and choose", "", [new("A", "One"), new("B", "Two")], ["A"], 10, 1, Audio: Audio);
        public ExerciseDraftDto Draft => new([Question]);
        public Assignment Assignment { get; }
        public AssignmentExercise Exercise { get; }
        public Fixture(UserRole role = UserRole.Mentor)
        {
            Assignment = new() { Id = 10, ClassId = 20, Class = new() { Id = 20, MentorId = 1 }, Status = AssignmentStatus.Draft, MaxScore = 10 };
            Exercise = new() { Id = 30, AssignmentId = 10, Assignment = Assignment, Status = "review", UpdatedAt = Version,
                DraftJson = ExerciseJson.Write(Draft), PagesJson = ExerciseJson.Write(new[] { new ExtractedExercisePage(1, "", "manual", [], "") }) };
            Assignment.Exercise = Exercise;
            Context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { new() { Id = role == UserRole.Mentor ? 1 : 2, Role = role, Status = UserStatus.Active } }).Object);
            Context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { Assignment }).Object);
            Context.SetupGet(c => c.AssignmentAttachments).Returns(MockDbSetFactory.Create(Attachments).Object);
            Context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(Enrollments).Object);
            Context.SetupGet(c => c.AssignmentFileDeletions).Returns(MockDbSetFactory.Create(new List<AssignmentFileDeletion>()).Object);
            Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            Context.Setup(c => c.ExecuteAssignmentRevisionAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));
            User.SetupGet(u => u.IsAuthenticated).Returns(true);
            User.SetupGet(u => u.UserId).Returns(role == UserRole.Mentor ? "1" : "2");
            Storage.Setup(s => s.GenerateStorageKey(It.IsAny<string>())).Returns("uploads/new.wav");
            Storage.Setup(s => s.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync("uploads/new.wav");
            Storage.Setup(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>())).ReturnsAsync("https://audio.invalid/clip.wav");
            Journal.Setup(j => j.RecordOperationAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<long?>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(9);
        }
        public void AddAudio(long assignmentId = 10) => Attachments.Add(new() { Id = 7, AssignmentId = assignmentId, Assignment = Assignment, FileName = Audio.FileName, FileUrl = Audio.StorageKey });
        public void Publish() { Assignment.Status = AssignmentStatus.Published; Exercise.Status = "approved"; }
        public UploadExerciseAudioCommandHandler Upload() => new(Context.Object, User.Object, Storage.Object, Journal.Object, NullLogger<UploadExerciseAudioCommandHandler>.Instance);
        public SaveExerciseCommandHandler Save() => new(Context.Object, User.Object, Storage.Object, Pdf.Object);
        public GetExerciseAudioQueryHandler Access() => new(Context.Object, User.Object, Storage.Object);
    }
}
