using System.Text;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.Commands.ImportExercise;
using Helix.Application.Features.Exercises.Commands.RetryExercise;
using Helix.Application.Features.Exercises.Commands.SaveExercise;
using Helix.Application.Features.Exercises.Commands.SaveExerciseResponse;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.Exercises.Queries.GetExerciseReview;
using Helix.Application.Features.Exercises.Queries.GetStudentExercise;
using Helix.Application.Features.Submissions.Commands.CreateSubmission;
using Helix.Application.Features.Assignments.Commands.ChangeAssignmentStatus;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using MediatR;
using Moq;

namespace Helix.UnitTests.Features.Exercises;

public class ExerciseWorkflowTests
{
    [Fact]
    public async Task Approve_WholeWordImage_CopiesIndependentImageWithoutOcr()
    {
        var f = new Fixture();
        f.Pdf.SetupGet(x => x.IsConfigured).Returns(false);
        f.Exercise.PagesJson = ExerciseJson.Write(new[] { new ExtractedExercisePage(1, "Word image", "docx-image", [], "private/word-image.png") });
        f.Storage.Setup(x => x.CopyFileAsync("private/word-image.png", "exercise-question.png", It.IsAny<CancellationToken>())).ReturnsAsync("private/copied.png");
        var draft = f.Draft with { Questions = [f.Question with { Image = new SourceRegionDto(1, 0, 0, 1, 1) }] };
        await f.Save().Handle(new(10, f.Version, draft, true), default);
        Assert.Equal("approved", f.Exercise.Status);
        Assert.Contains("private/copied.png", f.Exercise.QuestionImagesJson);
        f.Pdf.Verify(x => x.CropAsync(It.IsAny<string>(), It.IsAny<SourceRegionDto>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Import_WordWithoutOcr_ValidatesAndQueuesPrivateDocx()
    {
        var f = new Fixture(); f.Assignment.Exercise = null;
        f.Pdf.SetupGet(p => p.IsConfigured).Returns(false);
        f.SourceStorage.Setup(s => s.UploadWordAsync(It.IsAny<Stream>(), It.IsAny<CancellationToken>())).ReturnsAsync("private/source.docx");
        using var content = new MemoryStream("mock docx"u8.ToArray());
        await f.Import().Handle(new(10, "test.DOCX", content.Length, content), CancellationToken.None);
        f.Word.Verify(w => w.Validate(content), Times.Once);
        Assert.Equal("private/source.docx", Assert.Single(f.Exercises).SourceKey);
        Assert.Equal("queued", f.Exercises[0].Status);
        f.SourceStorage.Verify(s => s.UploadPdfAsync(It.IsAny<Stream>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Import_InvalidWord_DoesNotUploadOrQueue()
    {
        var f = new Fixture(); f.Assignment.Exercise = null;
        f.Word.Setup(w => w.Validate(It.IsAny<Stream>())).Throws(new ValidationException("File", "Invalid Word"));
        using var content = new MemoryStream("invalid docx"u8.ToArray());
        await Assert.ThrowsAsync<ValidationException>(() => f.Import().Handle(new(10, "test.docx", content.Length, content), CancellationToken.None));
        Assert.Empty(f.Exercises);
        f.SourceStorage.Verify(s => s.UploadWordAsync(It.IsAny<Stream>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public void Import_LegacyWordIsManualOnlyAndMacroFilesRemainUnsupported()
    {
        var validator = new ImportExerciseCommandValidator();
        Assert.True(validator.Validate(new ImportExerciseCommand(1, "exercise.docx", 100, Stream.Null)).IsValid);
        Assert.True(validator.Validate(new ImportExerciseCommand(1, "exercise.doc", 100, Stream.Null)).IsValid);
        Assert.False(validator.Validate(new ImportExerciseCommand(1, "exercise.docm", 100, Stream.Null)).IsValid);
    }

    [Fact]
    public async Task Import_LegacyWord_QueuesPrivateSourceWithoutOcrOrParsing()
    {
        var f = new Fixture(); f.Assignment.Exercise = null;
        f.Pdf.SetupGet(p => p.IsConfigured).Returns(false);
        f.SourceStorage.Setup(s => s.UploadLegacyWordAsync(It.IsAny<Stream>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("private/source.doc");
        using var content = new MemoryStream([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, 0, 0]);

        await f.Import().Handle(new(10, "source.doc", content.Length, content), CancellationToken.None);

        Assert.Equal("private/source.doc", Assert.Single(f.Exercises).SourceKey);
        f.Word.Verify(w => w.Validate(It.IsAny<Stream>()), Times.Never);
        f.SourceStorage.Verify(s => s.UploadPdfAsync(It.IsAny<Stream>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Import_SpoofedLegacyWord_RejectsSignatureBeforeStorage()
    {
        var f = new Fixture(); f.Assignment.Exercise = null;
        using var content = new MemoryStream("not a real Word file"u8.ToArray());

        await Assert.ThrowsAsync<ValidationException>(() =>
            f.Import().Handle(new(10, "source.doc", content.Length, content), CancellationToken.None));

        f.SourceStorage.Verify(s => s.UploadLegacyWordAsync(It.IsAny<Stream>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Import_ValidPdf_QueuesPrivateSourceWithoutPublishing()
    {
        var f = new Fixture(); f.Assignment.Exercise = null;
        await f.Import().Handle(f.Upload(), CancellationToken.None);
        var stored = Assert.Single(f.Exercises);
        Assert.Equal("queued", stored.Status);
        Assert.Null(stored.ApprovedAt);
        Assert.Equal(64, stored.SourceSha256.Length);
        Assert.Equal("private/source.pdf", stored.SourceKey);
        Assert.Equal(AssignmentStatus.Draft, f.Assignment.Status);
    }

    [Fact]
    public async Task Import_WrongMentor_RejectsBeforeStorage()
    {
        var f = new Fixture(); f.Assignment.Class.MentorId = 99;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Import().Handle(f.Upload(), CancellationToken.None));
        f.SourceStorage.Verify(s => s.UploadPdfAsync(It.IsAny<Stream>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Import_StudentActor_RejectsBeforeStorage()
    {
        var f = new Fixture(UserRole.Student);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Import().Handle(f.Upload(), CancellationToken.None));
    }

    [Fact]
    public async Task Import_SpoofedPdf_RejectsSignature()
    {
        var f = new Fixture(); f.Assignment.Exercise = null;
        var bytes = Encoding.UTF8.GetBytes("not a PDF file");
        await Assert.ThrowsAsync<ValidationException>(() => f.Import().Handle(new(10, "source.pdf", bytes.Length, new MemoryStream(bytes)), CancellationToken.None));
        f.SourceStorage.Verify(s => s.UploadPdfAsync(It.IsAny<Stream>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Import_SaveFailure_CleansOnlyUploadedSource()
    {
        var f = new Fixture(); f.Assignment.Exercise = null;
        f.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateException("failure"));
        await Assert.ThrowsAsync<DbUpdateException>(() => f.Import().Handle(f.Upload(), CancellationToken.None));
        f.Storage.Verify(s => s.DeleteFileAsync("private/source.pdf", CancellationToken.None), Times.Once);
    }

    [Fact]
    public async Task Import_UnconfiguredOcr_IsExplicitlyUnavailable()
    {
        var f = new Fixture(); f.Assignment.Exercise = null; f.Pdf.SetupGet(p => p.IsConfigured).Returns(false);
        await Assert.ThrowsAsync<ConflictException>(() => f.Import().Handle(f.Upload(), CancellationToken.None));
    }

    [Fact]
    public async Task Import_ReplaceReviewedFile_ResetsQuestionsAndDeletesOldFiles()
    {
        var f = new Fixture();
        f.Exercise.SourceKey = "private/old.pdf";
        f.Exercise.QuestionImagesJson = ExerciseJson.Write(new Dictionary<string, string> { ["q1"] = "private/crop.png" });
        await f.Import().Handle(f.Upload() with { ExpectedUpdatedAt = f.Version }, CancellationToken.None);
        Assert.Empty(f.Exercises);
        Assert.Equal("queued", f.Exercise.Status);
        Assert.Null(f.Exercise.DraftJson);
        Assert.Null(f.Exercise.PagesJson);
        Assert.Null(f.Exercise.QuestionImagesJson);
        Assert.Null(f.Exercise.ApprovedAt);
        f.Storage.Verify(s => s.DeleteFileAsync("private/old.pdf", CancellationToken.None), Times.Once);
        f.Storage.Verify(s => s.DeleteFileAsync("private/page.png", CancellationToken.None), Times.Once);
        f.Storage.Verify(s => s.DeleteFileAsync("private/crop.png", CancellationToken.None), Times.Once);
    }

    [Fact]
    public async Task Import_ReplaceWithStaleVersion_DoesNotUpload()
    {
        var f = new Fixture();
        await Assert.ThrowsAsync<ConflictException>(() => f.Import().Handle(
            f.Upload() with { ExpectedUpdatedAt = f.Version.AddSeconds(-1) }, CancellationToken.None));
        f.SourceStorage.Verify(s => s.UploadPdfAsync(It.IsAny<Stream>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Import_ReplacementStorageCleanupFails_KeepsOldFilesInDurableQueue()
    {
        var f = new Fixture();
        f.Exercise.SourceKey = "private/old.pdf";
        var cleanup = new List<AssignmentFileDeletion>();
        f.Context.SetupGet(c => c.AssignmentFileDeletions).Returns(MockDbSetFactory.Create(cleanup).Object);
        f.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() =>
        {
            Assert.Equal("queued", f.Exercise.Status);
            Assert.Equal(new[] { "private/old.pdf", "private/page.png" }, cleanup.Select(job => job.StorageKey));
            return 1;
        });
        f.Storage.Setup(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(false);

        await f.Import().Handle(f.Upload() with { ExpectedUpdatedAt = f.Version }, CancellationToken.None);

        Assert.DoesNotContain(cleanup, job => job.StorageKey == "private/source.pdf");
        Assert.Equal(2, cleanup.Count);
    }

    [Fact]
    public async Task Save_ObsoleteQuestionImages_QueuesCleanupWithNewDraft()
    {
        var f = new Fixture();
        f.Exercise.QuestionImagesJson = ExerciseJson.Write(new Dictionary<string, string> { ["q1"] = "private/old-crop.png" });
        var cleanup = new List<AssignmentFileDeletion>();
        f.Context.SetupGet(c => c.AssignmentFileDeletions).Returns(MockDbSetFactory.Create(cleanup).Object);
        f.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() =>
        {
            Assert.Equal("private/old-crop.png", Assert.Single(cleanup).StorageKey);
            Assert.Equal("review", f.Exercise.Status);
            return 1;
        });

        await f.Save().Handle(new(10, f.Version, f.Draft, false), CancellationToken.None);

        Assert.Single(cleanup);
        f.Storage.Verify(s => s.DeleteFileAsync("private/old-crop.png", It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Import_ReplaceWhileProcessing_DoesNotUpload()
    {
        var f = new Fixture(); f.Exercise.Status = "processing";
        await Assert.ThrowsAsync<ConflictException>(() => f.Import().Handle(
            f.Upload() with { ExpectedUpdatedAt = f.Version }, CancellationToken.None));
        f.SourceStorage.Verify(s => s.UploadPdfAsync(It.IsAny<Stream>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Import_InvalidReplacement_PreservesExistingDraft()
    {
        var f = new Fixture(); var oldDraft = f.Exercise.DraftJson;
        var bytes = Encoding.UTF8.GetBytes("not a PDF file");
        await Assert.ThrowsAsync<ValidationException>(() => f.Import().Handle(
            new(10, "source.pdf", bytes.Length, new MemoryStream(bytes), f.Version), CancellationToken.None));
        Assert.Equal(oldDraft, f.Exercise.DraftJson);
        Assert.Equal("review", f.Exercise.Status);
    }

    [Fact]
    public async Task Import_ReplacementSaveFailure_DeletesNewUploadButKeepsOldFiles()
    {
        var f = new Fixture(); f.Exercise.SourceKey = "private/old.pdf";
        f.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateException("failure"));
        await Assert.ThrowsAsync<DbUpdateException>(() => f.Import().Handle(
            f.Upload() with { ExpectedUpdatedAt = f.Version }, CancellationToken.None));
        f.Storage.Verify(s => s.DeleteFileAsync("private/source.pdf", CancellationToken.None), Times.Once);
        f.Storage.Verify(s => s.DeleteFileAsync("private/old.pdf", It.IsAny<CancellationToken>()), Times.Never);
        f.Storage.Verify(s => s.DeleteFileAsync("private/page.png", It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public void Import_SizeBoundary_EnforcesFiftyMiB()
    {
        var validator = new ImportExerciseCommandValidator();
        Assert.True(validator.Validate(new ImportExerciseCommand(1, "source.PDF", ExerciseRules.MaxPdfBytes, Stream.Null)).IsValid);
        Assert.False(validator.Validate(new ImportExerciseCommand(1, "source.pdf", ExerciseRules.MaxPdfBytes + 1, Stream.Null)).IsValid);
        Assert.False(validator.Validate(new ImportExerciseCommand(1, "source.pdf", 0, Stream.Null)).IsValid);
        Assert.False(validator.Validate(new ImportExerciseCommand(1, null!, 10, Stream.Null)).IsValid);
    }

    [Fact]
    public async Task Save_UnreviewedDraft_CanApproveWithoutManualCheckbox()
    {
        var f = new Fixture(); var draft = f.Draft with { Questions = [f.Question with { Reviewed = false }] };
        await f.Save().Handle(new(10, f.Version, draft, true), CancellationToken.None);
        Assert.Equal("approved", f.Exercise.Status);
    }

    [Fact]
    public async Task Save_WithoutImportedSource_CreatesManualExerciseInOneSave()
    {
        var f = new Fixture(); f.Assignment.Exercise = null; f.Assignment.UpdatedAt = f.Version;

        await f.Save().Handle(new(10, f.Version, f.Draft, false), CancellationToken.None);

        var exercise = Assert.Single(f.Exercises);
        Assert.Same(exercise, f.Assignment.Exercise);
        Assert.Equal("review", exercise.Status);
        Assert.Equal("", exercise.SourceKey);
        var page = Assert.Single(ExerciseJson.Pages(exercise.PagesJson));
        Assert.Equal("manual", page.Method);
        Assert.Equal("", page.ImageKey);
        Assert.Single(ExerciseJson.Draft(exercise.DraftJson).Questions);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        f.Pdf.Verify(p => p.CropAsync(It.IsAny<string>(), It.IsAny<SourceRegionDto>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Save_NewManualExerciseWithStaleAssignmentVersion_DoesNotWrite()
    {
        var f = new Fixture(); f.Assignment.Exercise = null; f.Assignment.UpdatedAt = f.Version;

        await Assert.ThrowsAsync<ConflictException>(() => f.Save().Handle(new(10, f.Version.AddSeconds(-1), f.Draft, false), CancellationToken.None));

        Assert.Empty(f.Exercises);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Review_ManualExerciseWithoutSource_DoesNotRequestAnEmptyStorageKey()
    {
        var f = new Fixture(); f.Exercise.SourceKey = "";
        f.Exercise.PagesJson = ExerciseJson.Write(new[] { new ExtractedExercisePage(1, "", "manual", [], "") });

        var result = await new GetExerciseReviewQueryHandler(f.Context.Object, f.User.Object, f.Storage.Object, f.Pdf.Object)
            .Handle(new(10), CancellationToken.None);

        Assert.Null(result.SourceUrl);
        Assert.Equal("", Assert.Single(result.Pages).ImageUrl);
        f.Storage.Verify(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Save_ReviewedDraft_ApprovesButDoesNotPublishAssignment()
    {
        var f = new Fixture();
        await f.Save().Handle(new(10, f.Version, f.Draft, true), CancellationToken.None);
        Assert.Equal("approved", f.Exercise.Status); Assert.NotNull(f.Exercise.ApprovedAt);
        Assert.Equal(1, f.Exercise.ApprovedBy); Assert.Equal(AssignmentStatus.Draft, f.Assignment.Status);
    }

    [Fact]
    public async Task Save_EditAfterApproval_RevokesApproval()
    {
        var f = new Fixture(); f.Exercise.Status = "approved"; f.Exercise.ApprovedAt = f.Version;
        await f.Save().Handle(new(10, f.Version, f.Draft, false), CancellationToken.None);
        Assert.Equal("review", f.Exercise.Status); Assert.Null(f.Exercise.ApprovedAt); Assert.Null(f.Exercise.ApprovedBy);
    }

    [Fact]
    public async Task Save_PublishedAssignmentWithSubmissions_IsImmutable()
    {
        var f = new Fixture(); f.Assignment.Status = AssignmentStatus.Published;
        f.Submissions.Add(new() { AssignmentId = 10, StudentId = 2, AttemptNumber = 1 });
        await Assert.ThrowsAsync<ConflictException>(() => f.Save().Handle(new(10, f.Version, f.Draft, false), CancellationToken.None));
    }

    [Theory]
    [InlineData(AssignmentStatus.Published)]
    [InlineData(AssignmentStatus.PastDue)]
    [InlineData(AssignmentStatus.Closed)]
    public async Task Save_NonDraftWithoutSubmissions_RejectsWithoutRevokingApproval(AssignmentStatus status)
    {
        var f = new Fixture(); f.Publish(); f.Assignment.Status = status;
        await Assert.ThrowsAsync<ConflictException>(() => f.Save().Handle(new(10, f.Version, f.Draft, false), CancellationToken.None));
        Assert.Equal("approved", f.Exercise.Status);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Save_StaleVersion_IsRejected()
    {
        var f = new Fixture();
        await Assert.ThrowsAsync<ConflictException>(() => f.Save().Handle(new(10, f.Version.AddSeconds(-1), f.Draft, false), CancellationToken.None));
    }

    [Fact]
    public async Task Save_ImageApproval_CropsOnlyValidatedSourceRegion()
    {
        var f = new Fixture(); var region = new SourceRegionDto(1, 0, 0, .5m, .5m);
        var draft = f.Draft with { Questions = [f.Question with { Image = region }] };
        await f.Save().Handle(new(10, f.Version, draft, true), CancellationToken.None);
        f.Pdf.Verify(p => p.CropAsync("private/page.png", region, It.IsAny<CancellationToken>()), Times.Once);
        Assert.Contains("private/crop.png", f.Exercise.QuestionImagesJson);
    }

    [Fact]
    public async Task Save_InvalidCrop_IsRejectedBeforeCropService()
    {
        var f = new Fixture(); var draft = f.Draft with { Questions = [f.Question with { Image = new(1, 0, 0, 2, 1) }] };
        await Assert.ThrowsAsync<ValidationException>(() => f.Save().Handle(new(10, f.Version, draft, true), CancellationToken.None));
        f.Pdf.Verify(p => p.CropAsync(It.IsAny<string>(), It.IsAny<SourceRegionDto>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Review_Student_CannotGetPrivatePages()
    {
        var f = new Fixture(UserRole.Student);
        var handler = new GetExerciseReviewQueryHandler(f.Context.Object, f.User.Object, f.Storage.Object, f.Pdf.Object);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => handler.Handle(new(10), CancellationToken.None));
        f.Storage.Verify(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task StudentGet_ApprovedExercise_DoesNotRequestOriginalSourceUrls()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Exercise.QuestionImagesJson = ExerciseJson.Write(new Dictionary<string, string> { ["q1"] = "private/crop.png" });
        var handler = new GetStudentExerciseQueryHandler(f.Context.Object, f.User.Object, f.Storage.Object, f.Clock.Object);
        var result = await handler.Handle(new(10), CancellationToken.None);
        Assert.True(result.AcceptingAnswers);
        var json = ExerciseJson.Write(result);
        Assert.DoesNotContain("acceptedAnswers", json); Assert.DoesNotContain("SECRET", json);
        f.Storage.Verify(s => s.GetPresignedUrlAsync("private/page.png", It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()), Times.Never);
        f.Storage.Verify(s => s.GetPresignedUrlAsync("private/source.pdf", It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task StudentGet_InactiveEnrollment_IsForbidden()
    {
        var f = new Fixture(UserRole.Student); f.Publish(); f.Enrollments[0].Status = EnrollmentStatus.Dropped;
        var handler = new GetStudentExerciseQueryHandler(f.Context.Object, f.User.Object, f.Storage.Object, f.Clock.Object);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => handler.Handle(new(10), CancellationToken.None));
    }

    [Fact]
    public async Task Retry_FailedImport_QueuesAgain()
    {
        var f = new Fixture(); f.Exercise.Status = "failed";
        await new RetryExerciseCommandHandler(f.Context.Object, f.User.Object, f.Pdf.Object).Handle(new(10, f.Version), CancellationToken.None);
        Assert.Equal("queued", f.Exercise.Status);
    }

    [Fact]
    public async Task Retry_ProcessingImport_DoesNotDuplicateWork()
    {
        var f = new Fixture(); f.Exercise.Status = "processing";
        await Assert.ThrowsAsync<ConflictException>(() => new RetryExerciseCommandHandler(f.Context.Object, f.User.Object, f.Pdf.Object).Handle(new(10, f.Version), CancellationToken.None));
    }

    [Fact]
    public async Task Response_ValidAnswers_AreStoredForCurrentStudent()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        await f.Response().Handle(new(10, [new("q1", "A")], null), CancellationToken.None);
        Assert.Equal(2, Assert.Single(f.Responses).StudentId);
        Assert.Contains("q1", f.Responses[0].AnswersJson);
    }

    [Fact]
    public async Task Response_StaleDraft_IsRejected()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Responses.Add(new() { AssignmentId = 10, StudentId = 2, UpdatedAt = f.Version });
        await Assert.ThrowsAsync<ConflictException>(() => f.Response().Handle(new(10, [], null), CancellationToken.None));
    }

    [Fact]
    public async Task Response_ExactlyAtDeadline_IsRejected()
    {
        var f = new Fixture(UserRole.Student); f.Publish(); f.Clock.SetupGet(c => c.UtcNow).Returns(f.Assignment.Deadline.UtcDateTime);
        await Assert.ThrowsAsync<ConflictException>(() => f.Response().Handle(new(10, [], null), CancellationToken.None));
    }

    [Fact]
    public async Task Submit_ApprovedExercise_SavesAnswersAndPrivateSuggestedScore()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        var result = await f.Submit().Handle(new(10, null, [], Guid.NewGuid(), [new("q1", "A")]), CancellationToken.None);
        var submission = Assert.Single(f.Submissions);
        Assert.Equal(10, submission.ExerciseSuggestedScore);
        Assert.Equal(SubmissionStatus.Submitted, result.Status); Assert.Null(result.CurrentGrade);
        Assert.DoesNotContain("SECRET", ExerciseJson.Write(result));
        Assert.DoesNotContain("exerciseSuggestedScore", ExerciseJson.Write(result));
    }

    [Fact]
    public async Task Submit_FillBlankWithoutKey_KeepsSeparateAnswersForManualGrading()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Exercise.DraftJson = ExerciseJson.Write(f.Draft with
        {
            Questions = [f.Question with { Kind = "FillBlank", Prompt = "She _____ before she _____",
                Options = [], AcceptedAnswers = [] }]
        });
        await f.Submit().Handle(new(10, null, [], Guid.NewGuid(),
            [new("q1", "had lived\nmoved")]), CancellationToken.None);
        var submission = Assert.Single(f.Submissions);
        Assert.Null(submission.ExerciseSuggestedScore);
        Assert.Contains("Blank 1: had lived; Blank 2: moved", submission.TextResponse);
    }

    [Theory]
    [InlineData("A,C", 10, "Red; Green")]
    [InlineData("C, A", 10, "Green; Red")]
    [InlineData("B,C", 0, "Blue; Green")]
    [InlineData("", 0, "")]
    public async Task Submit_MultipleChoice_ShowsOnlySelectedOptionTextAndKeepsScoring(string value, decimal score, string display)
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Exercise.DraftJson = ExerciseJson.Write(f.Draft with
        {
            Questions = [f.Question with { Kind = "MultipleChoice", Prompt = "Select colors.",
                Options = [new("A", "Red"), new("B", "Blue"), new("C", "Green")], AcceptedAnswers = ["A", "C"] }]
        });

        var result = await f.Submit().Handle(new(10, null, [], Guid.NewGuid(), [new("q1", value)]), CancellationToken.None);

        var submission = Assert.Single(f.Submissions);
        Assert.Equal($"1. Select colors.\nAnswer: {display}", result.TextResponse);
        Assert.Equal(score, submission.ExerciseSuggestedScore);
        Assert.Contains(value, ExerciseJson.Read<List<ExerciseAnswerDto>>(submission.ExerciseAnswersJson!).Select(a => a.Value));
        Assert.Null(result.CurrentGrade);
        Assert.DoesNotContain("SECRET", ExerciseJson.Write(result));
        Assert.DoesNotContain("exerciseSuggestedScore", ExerciseJson.Write(result));
    }

    [Fact]
    public async Task Submit_LegacyTextEndpoint_CannotBypassInteractiveAnswers()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        await Assert.ThrowsAsync<ConflictException>(() => f.Submit().Handle(new(10, "skip exercise", [], Guid.NewGuid()), CancellationToken.None));
    }

    [Fact]
    public async Task Submit_UnknownOption_IsRejected()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        await Assert.ThrowsAsync<ValidationException>(() => f.Submit().Handle(new(10, null, [], Guid.NewGuid(), [new("q1", "not-an-option")]), CancellationToken.None));
    }

    [Fact]
    public async Task Submit_SameKeyRetry_CreatesOneAttempt()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        var command = new CreateSubmissionCommand(10, null, [], Guid.NewGuid(), [new("q1", "A")]);
        await f.Submit().Handle(command, CancellationToken.None);
        await f.Submit().Handle(command, CancellationToken.None);
        Assert.Single(f.Submissions);
    }

    [Fact]
    public async Task Submit_LegacyKeyRetry_ReturnsExistingQuizWithoutExposingKeys()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        var command = new CreateSubmissionCommand(10, null, [], Guid.NewGuid(), [new("q1", "A")]);
        await f.Submit().Handle(command, CancellationToken.None);
        var submission = Assert.Single(f.Submissions);
        submission.RequestFingerprint = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
            Encoding.UTF8.GetBytes("\n" + ExerciseJson.Write(command.ExerciseAnswers!.OrderBy(a => a.QuestionId, StringComparer.Ordinal)))));

        var replay = await f.Submit().Handle(command, CancellationToken.None);
        await Assert.ThrowsAsync<ConflictException>(() => f.Submit().Handle(
            command with { ExerciseAnswers = [new("q1", "B")] }, CancellationToken.None));

        Assert.Single(f.Submissions);
        Assert.Null(replay.CurrentGrade);
        Assert.DoesNotContain("SECRET", ExerciseJson.Write(replay));
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Submit_RetryWithReorderedAnswers_ReturnsOneAttempt(bool legacy)
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Exercise.DraftJson = ExerciseJson.Write(f.Draft with
        {
            Questions = [f.Question with { Points = 5 }, f.Question with { Id = "q2", Points = 5 }]
        });
        var command = new CreateSubmissionCommand(10, null, [], Guid.NewGuid(), [new("q2", "B"), new("q1", "A")]);
        await f.Submit().Handle(command, CancellationToken.None);
        if (legacy) f.Submissions.Single().RequestFingerprint = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
            Encoding.UTF8.GetBytes("\n" + ExerciseJson.Write(command.ExerciseAnswers!.OrderBy(a => a.QuestionId, StringComparer.Ordinal)))));

        await f.Submit().Handle(command with { ExerciseAnswers = [new("q1", "A"), new("q2", "B")] }, CancellationToken.None);

        Assert.Single(f.Submissions);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(UserRole.Mentor, SubmissionStatus.Graded)]
    [InlineData(UserRole.Student, SubmissionStatus.Graded)]
    [InlineData(UserRole.Student, SubmissionStatus.Returned)]
    public async Task Read_LegacyMultipleChoice_ExpandsChoicesWithoutRewritingWorkOrChangingGradePrivacy(UserRole role, SubmissionStatus status)
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Exercise.DraftJson = ExerciseJson.Write(f.Draft with
        {
            Questions = [f.Question with { Kind = "MultipleChoice", Prompt = "Select colors.",
                Options = [new("A", "Red"), new("B", "Blue"), new("C", "Green")], AcceptedAnswers = ["A", "C"] }]
        });
        await f.Submit().Handle(new(10, null, [], Guid.NewGuid(), [new("q1", "B,C")]), CancellationToken.None);
        var submission = Assert.Single(f.Submissions);
        submission.Id = 5;
        submission.Assignment = f.Assignment;
        submission.Student = new() { FullName = "Student" };
        submission.TextResponse = "1. Select colors.\nAnswer: B,C";
        submission.Status = status;
        submission.Grades = [new() { Id = 1, IsCurrent = true, Score = 8, Feedback = "Reviewed" }];
        f.User.SetupGet(u => u.UserId).Returns(role == UserRole.Mentor ? "1" : "2");

        var detail = await new Helix.Application.Features.Submissions.Queries.GetSubmissionById.GetSubmissionByIdQueryHandler(f.Context.Object, f.User.Object)
            .Handle(new(5), CancellationToken.None);
        var page = await new Helix.Application.Features.Submissions.Queries.GetSubmissions.GetSubmissionsQueryHandler(f.Context.Object, f.User.Object)
            .Handle(new(10), CancellationToken.None);

        foreach (var result in new[] { detail, Assert.Single(page.Items) })
        {
            Assert.Equal("1. Select colors.\nAnswer: Blue; Green", result.TextResponse);
            Assert.Equal(role == UserRole.Mentor || status == SubmissionStatus.Returned, result.CurrentGrade is not null);
            Assert.Equal(role == UserRole.Mentor, result.ExerciseSuggestedScore is not null);
            Assert.DoesNotContain("SECRET", ExerciseJson.Write(result));
            Assert.DoesNotContain("Red", result.TextResponse); // Correct but unselected option must stay absent.
        }
        Assert.Equal("1. Select colors.\nAnswer: B,C", submission.TextResponse);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Submit_SameKeyDifferentAnswers_IsConflict()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        var command = new CreateSubmissionCommand(10, null, [], Guid.NewGuid(), [new("q1", "A")]);
        await f.Submit().Handle(command, CancellationToken.None);
        await Assert.ThrowsAsync<ConflictException>(() => f.Submit().Handle(command with { ExerciseAnswers = [new("q1", "B")] }, CancellationToken.None));
    }

    [Fact]
    public void Save_NullNestedInput_IsValidationFailureNotCrash()
    {
        var validator = new SaveExerciseCommandValidator(); var f = new Fixture();
        Assert.False(validator.Validate(new SaveExerciseCommand(10, f.Version, null!, false)).IsValid);
        Assert.False(validator.Validate(new SaveExerciseCommand(10, f.Version, f.Draft with { Questions = [null!] }, false)).IsValid);
        Assert.False(validator.Validate(new SaveExerciseCommand(10, f.Version, f.Draft with { Questions = [f.Question with { AcceptedAnswers = null! }] }, false)).IsValid);
    }

    [Fact]
    public async Task Save_LegacyDraftWithoutReviewMetadata_NormalizesAndSaves()
    {
        var f = new Fixture();
        var legacy = f.Draft with { ReviewedPages = null, CoverageNotes = null };
        var command = new SaveExerciseCommand(10, f.Version, legacy, false);

        Assert.True(new SaveExerciseCommandValidator().Validate(command).IsValid);
        await f.Save().Handle(command, CancellationToken.None);

        var saved = ExerciseJson.Draft(f.Exercise.DraftJson);
        Assert.Empty(saved.ReviewedPages!);
        Assert.Equal("", saved.CoverageNotes);
        Assert.Single(saved.Questions);
        var restored = ExerciseJson.Draft(ExerciseJson.Write(new { Questions = saved.Questions }));
        Assert.Empty(restored.ReviewedPages!);
        Assert.Equal("", restored.CoverageNotes);
    }

    [Theory]
    [InlineData(-1, true)]
    [InlineData(0, false)]
    [InlineData(1, false)]
    public async Task Submit_DeadlineBoundary_UsesServerClock(int seconds, bool allowed)
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Clock.SetupGet(c => c.UtcNow).Returns(f.Assignment.Deadline.AddSeconds(seconds).UtcDateTime);
        var command = new CreateSubmissionCommand(10, null, [], Guid.NewGuid(), [new("q1", "A")]);
        if (allowed)
        {
            await f.Submit().Handle(command, CancellationToken.None);
            Assert.Single(f.Submissions);
        }
        else
        {
            await Assert.ThrowsAsync<ConflictException>(() => f.Submit().Handle(command, CancellationToken.None));
            Assert.Empty(f.Submissions);
        }
    }

    [Fact]
    public async Task Submit_SuccessfulRequestReplayedAfterDeadline_ReturnsExistingAttempt()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        var command = new CreateSubmissionCommand(10, null, [], Guid.NewGuid(), [new("q1", "A")]);
        await f.Submit().Handle(command, CancellationToken.None);
        f.Clock.SetupGet(c => c.UtcNow).Returns(f.Assignment.Deadline.AddSeconds(1).UtcDateTime);
        await f.Submit().Handle(command, CancellationToken.None);
        Assert.Single(f.Submissions);
    }

    [Theory]
    [InlineData(AssignmentStatus.Draft)]
    [InlineData(AssignmentStatus.Closed)]
    public async Task Submit_NonAcceptingAssignment_Rejects(AssignmentStatus status)
    {
        var f = new Fixture(UserRole.Student); f.Publish(); f.Assignment.Status = status;
        await Assert.ThrowsAsync<ConflictException>(() => f.Submit().Handle(
            new(10, null, [], Guid.NewGuid(), [new("q1", "A")]), CancellationToken.None));
        Assert.Empty(f.Submissions);
    }

    [Fact]
    public async Task Response_AfterSubmission_CannotOverwriteSubmittedAnswers()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        await f.Submit().Handle(new(10, null, [], Guid.NewGuid(), [new("q1", "A")]), CancellationToken.None);
        await Assert.ThrowsAsync<ConflictException>(() => f.Response().Handle(new(10, [new("q1", "B")], null), CancellationToken.None));
        Assert.Equal("A", Assert.Single(ExerciseJson.Read<List<ExerciseAnswerDto>>(Assert.Single(f.Responses).AnswersJson)).Value);
        Assert.Equal("A", Assert.Single(ExerciseJson.Read<List<ExerciseAnswerDto>>(f.Submissions[0].ExerciseAnswersJson!)).Value);
    }

    [Fact]
    public async Task StudentGet_SubmittedAnswersTakePrecedenceOverOlderDraft()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Responses.Add(new() { AssignmentId = 10, StudentId = 2, AnswersJson = ExerciseJson.Write(new[] { new ExerciseAnswerDto("q1", "B") }) });
        await f.Submit().Handle(new(10, null, [], Guid.NewGuid(), [new("q1", "A")]), CancellationToken.None);
        var result = await new GetStudentExerciseQueryHandler(f.Context.Object, f.User.Object, f.Storage.Object, f.Clock.Object)
            .Handle(new(10), CancellationToken.None);
        Assert.False(result.AcceptingAnswers);
        Assert.Equal("A", Assert.Single(result.Answers).Value);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Submit_AfterWithdrawal_RespectsRemainingAttemptPolicy(bool allowResubmission)
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Assignment.AllowResubmission = allowResubmission;
        f.Assignment.MaxResubmissionCount = 1;
        f.Submissions.Add(new() { AssignmentId = 10, StudentId = 2, AttemptNumber = 1, Status = SubmissionStatus.NotSubmitted });
        var command = new CreateSubmissionCommand(10, null, [], Guid.NewGuid(), [new("q1", "A")]);
        if (allowResubmission)
        {
            var result = await f.Submit().Handle(command, CancellationToken.None);
            Assert.Equal(2, result.AttemptNumber);
        }
        else
            await Assert.ThrowsAsync<ConflictException>(() => f.Submit().Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task StudentGet_ReopenedWithFutureDeadline_AcceptsUnsubmittedStudent()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Clock.SetupGet(c => c.UtcNow).Returns(f.Assignment.Deadline.AddHours(1).UtcDateTime);
        f.Assignment.Deadline = f.Assignment.Deadline.AddDays(1);
        // State after reopening; the reopen command itself is covered separately.
        var result = await new GetStudentExerciseQueryHandler(f.Context.Object, f.User.Object, f.Storage.Object, f.Clock.Object)
            .Handle(new(10), CancellationToken.None);
        Assert.True(result.AcceptingAnswers);
    }

    [Theory]
    [InlineData("queued", false)]
    [InlineData("processing", false)]
    [InlineData("failed", false)]
    [InlineData("approved", false)]
    [InlineData("approved", true)]
    public async Task Publish_IncompleteImportOrInvalidApproval_RejectsBeforeNotification(string status, bool approved)
    {
        var f = new Fixture();
        f.Exercise.Status = status;
        f.Exercise.ApprovedAt = approved ? f.Version : null;
        if (approved) f.Exercise.DraftJson = ExerciseJson.Write(f.Draft with { Questions = [f.Question with { AcceptedAnswers = [] }] });
        var notifications = new List<Notification>();
        await Assert.ThrowsAsync<ConflictException>(() => f.ChangeStatus()
            .Handle(new(10, AssignmentStatus.Published, f.Assignment.UpdatedAt), CancellationToken.None));
        Assert.Equal(AssignmentStatus.Draft, f.Assignment.Status);
        Assert.Empty(notifications);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Publish_ApprovedReviewedExercise_PublishesAndNotifiesActiveStudent()
    {
        var f = new Fixture();
        f.Exercise.Status = "approved"; f.Exercise.ApprovedAt = f.Version;
        f.Assignment.SkillArea = new() { Name = "Reading" };
        var notifications = new List<Notification>();
        f.Context.SetupGet(c => c.Notifications).Returns(MockDbSetFactory.Create(notifications).Object);
        await f.ChangeStatus()
            .Handle(new(10, AssignmentStatus.Published, f.Assignment.UpdatedAt), CancellationToken.None);
        Assert.Equal(AssignmentStatus.Published, f.Assignment.Status);
        Assert.Equal(2, Assert.Single(notifications).UserId);
    }

    [Fact]
    public async Task Publish_ValidSavedExercise_ApprovesAndPublishesInOneAction()
    {
        var f = new Fixture();
        f.Assignment.SkillArea = new() { Name = "Reading" };
        var notifications = new List<Notification>();
        f.Context.SetupGet(c => c.Notifications).Returns(MockDbSetFactory.Create(notifications).Object);
        var mediator = new Mock<IMediator>();
        mediator.Setup(m => m.Send(It.IsAny<SaveExerciseCommand>(), It.IsAny<CancellationToken>()))
            .Returns<SaveExerciseCommand, CancellationToken>((command, token) => f.Save().Handle(command, token));

        await f.ChangeStatus(mediator.Object)
            .Handle(new(10, AssignmentStatus.Published, f.Assignment.UpdatedAt), CancellationToken.None);

        Assert.Equal("approved", f.Exercise.Status);
        Assert.Equal(AssignmentStatus.Published, f.Assignment.Status);
        Assert.Equal(2, Assert.Single(notifications).UserId);
        mediator.Verify(m => m.Send(It.Is<SaveExerciseCommand>(c => c.Approve && c.ExpectedUpdatedAt == f.Version),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Publish_MissingAnswerKey_DoesNotPublish()
    {
        var f = new Fixture();
        f.Exercise.DraftJson = ExerciseJson.Write(f.Draft with
        {
            Questions = [f.Question with { AcceptedAnswers = [] }]
        });
        var mediator = new Mock<IMediator>();
        mediator.Setup(m => m.Send(It.IsAny<SaveExerciseCommand>(), It.IsAny<CancellationToken>()))
            .Returns<SaveExerciseCommand, CancellationToken>((command, token) => f.Save().Handle(command, token));

        await Assert.ThrowsAsync<ValidationException>(() =>
            f.ChangeStatus(mediator.Object)
                .Handle(new(10, AssignmentStatus.Published, f.Assignment.UpdatedAt), CancellationToken.None));

        Assert.Equal(AssignmentStatus.Draft, f.Assignment.Status);
        Assert.Equal("review", f.Exercise.Status);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(SubmissionStatus.Submitted, true, true)]
    [InlineData(SubmissionStatus.Submitted, false, false)]
    [InlineData(SubmissionStatus.Graded, true, false)]
    [InlineData(SubmissionStatus.Returned, true, false)]
    public async Task StudentGet_WithdrawalAvailability_ReflectsPolicy(SubmissionStatus status, bool allow, bool expected)
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Assignment.AllowResubmission = allow; f.Assignment.MaxResubmissionCount = 1;
        f.Submissions.Add(new() { AssignmentId = 10, StudentId = 2, AttemptNumber = 1, Status = status });
        var result = await new GetStudentExerciseQueryHandler(f.Context.Object, f.User.Object, f.Storage.Object, f.Clock.Object).Handle(new(10), CancellationToken.None);
        Assert.Equal(expected, result.CanWithdraw);
    }

    [Fact]
    public async Task StudentGet_ReplacementStillAvailable_DoesNotRevealAnswers()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Assignment.AllowResubmission = true; f.Assignment.MaxResubmissionCount = 1;
        f.Submissions.Add(new() { AssignmentId = 10, StudentId = 2, AttemptNumber = 1, Status = SubmissionStatus.Submitted });
        var result = await new GetStudentExerciseQueryHandler(f.Context.Object, f.User.Object, f.Storage.Object, f.Clock.Object).Handle(new(10), default);
        Assert.True(result.CanWithdraw);
        Assert.All(result.Questions, question => { Assert.Null(question.AcceptedAnswers); Assert.Null(question.Explanation); });
    }

    [Fact]
    public async Task Response_ConcurrentSubmissionAtSave_ReturnsConflict()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateConcurrencyException());
        await Assert.ThrowsAsync<ConflictException>(() => f.Response().Handle(new(10, [new("q1", "A")], null), CancellationToken.None));
    }

    [Fact]
    public async Task Submit_ConcurrentDraftAtSave_ReturnsConflict()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateConcurrencyException());
        await Assert.ThrowsAsync<ConflictException>(() => f.Submit().Handle(new(10, null, [], Guid.NewGuid(), [new("q1", "A")]), CancellationToken.None));
    }

    [Fact]
    public async Task Publish_ApprovalAndPublication_RunInsideRevisionTransaction_ThenPushRealtime()
    {
        var f = new Fixture();
        f.Assignment.SkillArea = new() { Name = "Reading" };
        var notifications = new List<Notification>();
        f.Context.SetupGet(c => c.Notifications).Returns(MockDbSetFactory.Create(notifications).Object);
        var inTransaction = false;
        var committed = false;
        f.Context.Setup(c => c.ExecuteAssignmentRevisionAsync(10, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns(async (long _, Func<CancellationToken, Task> operation, CancellationToken token) =>
            {
                if (inTransaction) { await operation(token); return; }
                inTransaction = true;
                try { await operation(token); committed = true; }
                finally { inTransaction = false; }
            });
        long nextNotifId = 1;
        f.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() =>
        {
            Assert.True(inTransaction);
            foreach (var n in notifications.Where(x => x.Id == 0))
            {
                n.Id = nextNotifId++;
            }
            return 1;
        });
        var mediator = new Mock<IMediator>();
        mediator.Setup(m => m.Send(It.IsAny<SaveExerciseCommand>(), It.IsAny<CancellationToken>()))
            .Returns<SaveExerciseCommand, CancellationToken>((command, token) => f.Save().Handle(command, token));
        var realtime = new Mock<INotificationRealtimeService>();
        realtime.Setup(r => r.PushNotificationAsync(It.IsAny<long>(),
                It.IsAny<Helix.Application.Features.Notifications.DTOs.NotificationDto>(), It.IsAny<CancellationToken>()))
            .Callback(() => { Assert.True(committed); Assert.False(inTransaction); })
            .Returns(Task.CompletedTask);

        var result = await f.ChangeStatus(mediator.Object, realtime.Object)
            .Handle(new(10, AssignmentStatus.Published, f.Assignment.UpdatedAt), CancellationToken.None);

        Assert.Equal(AssignmentStatus.Published, result.Status);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Exactly(2));
        Assert.True(result.HasInteractiveExercise);
        realtime.Verify(r => r.PushNotificationAsync(It.IsAny<long>(),
            It.Is<Helix.Application.Features.Notifications.DTOs.NotificationDto>(dto => dto.Id > 0), It.IsAny<CancellationToken>()), Times.AtLeastOnce);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(0)]
    public async Task Publish_FailedApprovalPublicationOrCommit_CleansOnlyNewCrops_AndDoesNotNotify(int failedSave)
    {
        var f = new Fixture();
        f.Assignment.SkillArea = new() { Name = "Reading" };
        f.Exercise.QuestionImagesJson = ExerciseJson.Write(new Dictionary<string, string> { ["q1"] = "private/old-crop.png" });
        f.Exercise.DraftJson = ExerciseJson.Write(f.Draft with
        {
            Questions = [f.Question with { Image = new SourceRegionDto(1, 0, 0, .5m, .5m) }]
        });
        f.Context.SetupGet(c => c.Notifications).Returns(MockDbSetFactory.Create(new List<Notification>()).Object);
        var saves = 0;
        var revisionDepth = 0;
        f.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() =>
            ++saves == failedSave ? throw new DbUpdateException("Injected write failure.") : 1);
        f.Context.Setup(c => c.ExecuteAssignmentRevisionAsync(10, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns(async (long _, Func<CancellationToken, Task> operation, CancellationToken token) =>
            {
                var outermost = revisionDepth++ == 0;
                try
                {
                    await operation(token);
                    if (outermost && failedSave == 0) throw new InvalidOperationException("Injected uncommitted transaction failure.");
                }
                finally { revisionDepth--; }
            });
        var mediator = new Mock<IMediator>();
        mediator.Setup(m => m.Send(It.IsAny<SaveExerciseCommand>(), It.IsAny<CancellationToken>()))
            .Returns<SaveExerciseCommand, CancellationToken>((command, token) => f.Save().Handle(command, token));
        var realtime = new Mock<INotificationRealtimeService>();

        var error = await Record.ExceptionAsync(() => f.ChangeStatus(mediator.Object, realtime.Object)
            .Handle(new(10, AssignmentStatus.Published, f.Assignment.UpdatedAt), CancellationToken.None));

        Assert.NotNull(error);
        if (failedSave == 0) Assert.IsType<InvalidOperationException>(error);
        else Assert.IsType<DbUpdateException>(error);
        f.Context.Verify(c => c.ExecuteAssignmentRevisionAsync(10, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Exactly(2));
        f.Storage.Verify(s => s.DeleteFileAsync("private/crop.png", CancellationToken.None), Times.Once);
        f.Storage.Verify(s => s.DeleteFileAsync("private/old-crop.png", It.IsAny<CancellationToken>()), Times.Never);
        realtime.Verify(r => r.PushNotificationsAsync(It.IsAny<IEnumerable<long>>(),
            It.IsAny<Helix.Application.Features.Notifications.DTOs.NotificationDto>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Publish_ApprovedExercise_RetainsSavedImages_WithoutApprovingAgain()
    {
        var f = new Fixture();
        f.Assignment.SkillArea = new() { Name = "Reading" };
        f.Exercise.Status = "approved";
        f.Exercise.ApprovedAt = f.Version;
        f.Exercise.QuestionImagesJson = ExerciseJson.Write(new Dictionary<string, string> { ["q1"] = "private/old-crop.png" });
        f.Context.SetupGet(c => c.Notifications).Returns(MockDbSetFactory.Create(new List<Notification>()).Object);
        var mediator = new Mock<IMediator>();

        var result = await f.ChangeStatus(mediator.Object)
            .Handle(new(10, AssignmentStatus.Published, f.Assignment.UpdatedAt), CancellationToken.None);

        Assert.Equal(AssignmentStatus.Published, result.Status);
        mediator.Verify(m => m.Send(It.IsAny<SaveExerciseCommand>(), It.IsAny<CancellationToken>()), Times.Never);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        f.Storage.Verify(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Publish_ImageApproval_QueuesObsoleteCrops_WithoutDeletingPublishedImages()
    {
        var f = new Fixture();
        f.Assignment.SkillArea = new() { Name = "Reading" };
        f.Exercise.QuestionImagesJson = ExerciseJson.Write(new Dictionary<string, string> { ["q1"] = "private/old-crop.png" });
        f.Exercise.DraftJson = ExerciseJson.Write(f.Draft with
        {
            Questions = [f.Question with { Image = new SourceRegionDto(1, 0, 0, .5m, .5m) }]
        });
        var cleanup = new List<AssignmentFileDeletion>();
        f.Context.SetupGet(c => c.AssignmentFileDeletions).Returns(MockDbSetFactory.Create(cleanup).Object);
        f.Context.SetupGet(c => c.Notifications).Returns(MockDbSetFactory.Create(new List<Notification>()).Object);
        var mediator = new Mock<IMediator>();
        mediator.Setup(m => m.Send(It.IsAny<SaveExerciseCommand>(), It.IsAny<CancellationToken>()))
            .Returns<SaveExerciseCommand, CancellationToken>((command, token) => f.Save().Handle(command, token));

        var result = await f.ChangeStatus(mediator.Object)
            .Handle(new(10, AssignmentStatus.Published, f.Assignment.UpdatedAt), CancellationToken.None);

        Assert.Equal(AssignmentStatus.Published, result.Status);
        Assert.Equal("private/old-crop.png", Assert.Single(cleanup).StorageKey);
        Assert.Equal("private/crop.png", ExerciseJson.Read<Dictionary<string, string>>(f.Exercise.QuestionImagesJson!)["q1"]);
        f.Storage.Verify(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task StudentGet_ShowScoreImmediatelyFalse_HidesAcceptedAnswersUntilReturned()
    {
        var f = new Fixture(UserRole.Student); f.Publish();
        f.Assignment.ShowScoreImmediately = false;
        f.Assignment.ShowFeedbackImmediately = false;
        var submission = new Submission
        {
            AssignmentId = 10,
            StudentId = 2,
            AttemptNumber = 1,
            Status = SubmissionStatus.Submitted,
            ExerciseAnswersJson = ExerciseJson.Write(new[] { new ExerciseAnswerDto("q1", "A") })
        };
        f.Submissions.Add(submission);

        var handler = new GetStudentExerciseQueryHandler(f.Context.Object, f.User.Object, f.Storage.Object, f.Clock.Object);
        var beforeReturn = await handler.Handle(new(10), CancellationToken.None);

        Assert.False(beforeReturn.ShowScoreImmediately);
        Assert.False(beforeReturn.ShowFeedbackImmediately);
        Assert.Empty(beforeReturn.Questions[0].AcceptedAnswers ?? []);

        submission.Status = SubmissionStatus.Returned;
        var afterReturn = await handler.Handle(new(10), CancellationToken.None);

        Assert.Equal(["A"], afterReturn.Questions[0].AcceptedAnswers);
    }

    private class Fixture
    {
        public DateTimeOffset Version { get; } = new(2026, 9, 29, 0, 0, 0, TimeSpan.Zero);
        public Mock<IApplicationDbContext> Context { get; } = new();
        public Mock<ICurrentUserService> User { get; } = new();
        public Mock<IFileStorageService> Storage { get; } = new();
        public Mock<IExerciseSourceStorage> SourceStorage { get; } = new();
        public Mock<IExercisePdfService> Pdf { get; } = new();
        public Mock<IDateTimeService> Clock { get; } = new();
        public List<AssignmentExercise> Exercises { get; } = [];
        public List<ExerciseResponseDraft> Responses { get; } = [];
        public List<Submission> Submissions { get; } = [];
        public List<Enrollment> Enrollments { get; } = [new() { ClassId = 20, StudentId = 2, Status = EnrollmentStatus.Active }];
        public Assignment Assignment { get; }
        public AssignmentExercise Exercise { get; }
        public ExerciseQuestionDto Question { get; } = new("q1", "SingleChoice", "Select one.", "", [new("A", "One"), new("B", "Two")], ["A"], 10, 1, true, null, "SECRET explanation");
        public ExerciseDraftDto Draft => new([Question], [1], "All questions from page 1.");
        public Fixture(UserRole role = UserRole.Mentor)
        {
            Exercise = new() { Id = 30, AssignmentId = 10, Status = "review", UpdatedAt = Version, SourceKey = "private/source.pdf",
                PagesJson = ExerciseJson.Write(new[] { new ExtractedExercisePage(1, "SECRET source", "ocr", [], "private/page.png") }), DraftJson = ExerciseJson.Write(Draft) };
            Assignment = new() { Id = 10, ClassId = 20, Class = new() { Id = 20, MentorId = 1 }, Title = "Test", MaxScore = 10, Deadline = Version.AddDays(1), Status = AssignmentStatus.Draft, Exercise = Exercise };
            Context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { new() { Id = 1, Role = UserRole.Mentor, Status = UserStatus.Active }, new() { Id = 2, Role = UserRole.Student, Status = UserStatus.Active } }).Object);
            Context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { Assignment }).Object);
            Context.SetupGet(c => c.AssignmentExercises).Returns(MockDbSetFactory.Create(Exercises).Object);
            Context.SetupGet(c => c.AssignmentFileDeletions).Returns(MockDbSetFactory.Create(new List<AssignmentFileDeletion>()).Object);
            Context.SetupGet(c => c.ExerciseResponseDrafts).Returns(MockDbSetFactory.Create(Responses).Object);
            Context.SetupGet(c => c.Submissions).Returns(MockDbSetFactory.Create(Submissions).Object);
            Context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(Enrollments).Object);
            Context.SetupGet(c => c.ExerciseQuestionFeedbacks).Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedback>()).Object);
            Context.SetupGet(c => c.ExerciseQuestionFeedbackVersions).Returns(MockDbSetFactory.Create(new List<ExerciseQuestionFeedbackVersion>()).Object);
            Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            Context.Setup(c => c.ExecuteAssignmentRevisionAsync(It.IsAny<long>(),
                    It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));
            Context.Setup(c => c.ExecuteSubmissionAsync(It.IsAny<long>(), It.IsAny<long>(),
                    It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, long _, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));
            User.SetupGet(u => u.IsAuthenticated).Returns(true); User.SetupGet(u => u.UserId).Returns(role == UserRole.Mentor ? "1" : "2");
            Clock.SetupGet(c => c.UtcNow).Returns(Version.UtcDateTime);
            Pdf.SetupGet(p => p.IsConfigured).Returns(true);
            Pdf.Setup(p => p.CropAsync(It.IsAny<string>(), It.IsAny<SourceRegionDto>(), It.IsAny<CancellationToken>())).ReturnsAsync("private/crop.png");
            SourceStorage.Setup(s => s.UploadPdfAsync(It.IsAny<Stream>(), It.IsAny<CancellationToken>())).ReturnsAsync("private/source.pdf");
            Storage.Setup(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>())).ReturnsAsync("https://storage.invalid/crop");
        }
        public void Publish() { Assignment.Status = AssignmentStatus.Published; Exercise.Status = "approved"; Exercise.ApprovedAt = Version; }
        public ImportExerciseCommand Upload() { var content = Encoding.UTF8.GetBytes("%PDF-1.7\nsynthetic"); return new(10, "test.pdf", content.Length, new MemoryStream(content)); }
        public Mock<IExerciseWordService> Word { get; } = new();
        public ImportExerciseCommandHandler Import() => new(Context.Object, User.Object, Storage.Object, SourceStorage.Object, Pdf.Object, Word.Object);
        public SaveExerciseCommandHandler Save() => new(Context.Object, User.Object, Storage.Object, Pdf.Object);
        public SaveExerciseResponseCommandHandler Response() => new(Context.Object, User.Object, Clock.Object);
        public CreateSubmissionCommandHandler Submit() => new(Context.Object, User.Object, Clock.Object, Storage.Object, Mock.Of<IAppNotificationPublisher>());
        public ChangeAssignmentStatusCommandHandler ChangeStatus(IMediator? mediator = null, INotificationRealtimeService? realtime = null) =>
            new(Context.Object, User.Object, Clock.Object, mediator ?? Mock.Of<IMediator>(),
                new Helix.Application.Common.Notifications.AppNotificationPublisher(
                    Context.Object, Clock.Object, Microsoft.Extensions.Logging.Abstractions.NullLogger<Helix.Application.Common.Notifications.AppNotificationPublisher>.Instance, realtime),
                Storage.Object);
    }
}
