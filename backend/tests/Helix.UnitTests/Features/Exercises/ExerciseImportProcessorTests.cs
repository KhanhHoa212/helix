using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.Commands.ProcessExerciseImport;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.Exercises;

public class ExerciseImportProcessorTests
{
    [Fact]
    public async Task Process_Word_UsesNativeReaderAndLeavesKeysForMentor()
    {
        var f = new Fixture(); f.Job.SourceName = "test.docx";
        f.Word.Setup(w => w.ExtractAsync("source", It.IsAny<CancellationToken>()))
            .ReturnsAsync(WordExerciseParser.Sections(["Question 1:A. first B. second"]));
        await f.Handler.Handle(new(1), CancellationToken.None);
        Assert.Equal("review", f.Job.Status);
        Assert.Empty(Assert.Single(ExerciseJson.Draft(f.Job.DraftJson).Questions).AcceptedAnswers);
        Assert.Empty(Assert.Single(ExerciseJson.Pages(f.Job.PagesJson)).ImageKey);
        f.Pdf.Verify(p => p.ExtractAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Process_UnsupportedWordLayout_KeepsPrivateSourceForManualQuestions()
    {
        var f = new Fixture(); f.Job.SourceName = "workbook.docx";
        f.Word.Setup(w => w.ExtractAsync("source", It.IsAny<CancellationToken>()))
            .ReturnsAsync([new(1, "Download the original Word file.", "docx-manual", [], "")]);

        await f.Handler.Handle(new(1), CancellationToken.None);

        Assert.Equal("review", f.Job.Status);
        Assert.Empty(ExerciseJson.Draft(f.Job.DraftJson).Questions);
        Assert.Contains("No structured questions", f.Job.PagesJson);
        Assert.Equal("source", f.Job.SourceKey);
    }

    [Fact]
    public async Task Process_LegacyWord_DoesNotRunOcrAndRequiresManualQuestions()
    {
        var f = new Fixture(); f.Job.SourceName = "workbook.doc";

        await f.Handler.Handle(new(1), CancellationToken.None);

        Assert.Equal("review", f.Job.Status);
        Assert.Empty(ExerciseJson.Draft(f.Job.DraftJson).Questions);
        Assert.Equal("doc-manual", Assert.Single(ExerciseJson.Pages(f.Job.PagesJson)).Method);
        f.Pdf.Verify(p => p.ExtractAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        f.Word.Verify(w => w.ExtractAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Process_AmbiguousWordChoices_KeepsSourceWithoutInventingAnswers()
    {
        var f = new Fixture(); f.Job.SourceName = "workbook.docx";
        f.Word.Setup(w => w.ExtractAsync("source", It.IsAny<CancellationToken>()))
            .ReturnsAsync(WordExerciseParser.Sections(["Question 1: Pick", "A. one A. duplicate"]));

        await f.Handler.Handle(new(1), CancellationToken.None);

        Assert.Equal("review", f.Job.Status);
        Assert.Empty(ExerciseJson.Draft(f.Job.DraftJson).Questions);
        Assert.Contains("A. one A. duplicate", f.Job.PagesJson);
    }

    [Fact]
    public async Task Process_NoRecognizedQuestions_PreservesSourceAndExplicitlyWarns()
    {
        var f = new Fixture();
        f.Pdf.Setup(p => p.ExtractAsync("source", It.IsAny<CancellationToken>())).ReturnsAsync([new(1, "Look at the pictures", "ocr", [], "image")]);
        await f.Handler.Handle(new(1), CancellationToken.None);
        Assert.Equal("review", f.Job.Status);
        Assert.Contains("No structured questions", f.Job.PagesJson);
        Assert.Null(f.Job.ApprovedAt);
        f.Storage.Verify(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }
    [Fact]
    public async Task Process_AllPagesExtracted_SavesUnapprovedReviewDraft()
    {
        var f = new Fixture();
        f.Pdf.Setup(p => p.ExtractAsync("source", It.IsAny<CancellationToken>())).ReturnsAsync([new(1, "1. Select\nA. yes B. no", "ocr", ["review"], "image")]);
        await f.Handler.Handle(new(1), CancellationToken.None);
        Assert.Equal("review", f.Job.Status); Assert.Null(f.Job.ApprovedAt);
        Assert.Contains("q1", f.Job.DraftJson); Assert.Contains("image", f.Job.PagesJson);
    }
    [Fact]
    public async Task Process_OcrFailure_IsExplicitFailureNotEmptySuccess()
    {
        var f = new Fixture();
        f.Pdf.Setup(p => p.ExtractAsync("source", It.IsAny<CancellationToken>())).ThrowsAsync(new InvalidOperationException("unavailable"));
        await f.Handler.Handle(new(1), CancellationToken.None);
        Assert.Equal("failed", f.Job.Status); Assert.Null(f.Job.DraftJson); Assert.NotNull(f.Job.Failure);
    }
    [Fact]
    public async Task Process_MissingPageSequence_FailsAndCleansOutput()
    {
        var f = new Fixture();
        f.Pdf.Setup(p => p.ExtractAsync("source", It.IsAny<CancellationToken>())).ReturnsAsync([new(2, "text", "ocr", [], "image")]);
        await f.Handler.Handle(new(1), CancellationToken.None);
        Assert.Equal("failed", f.Job.Status);
        f.Storage.Verify(s => s.DeleteFileAsync("image", CancellationToken.None), Times.Once);
    }
    [Fact]
    public async Task Process_EmptyOutput_IsFailure()
    {
        var f = new Fixture();
        f.Pdf.Setup(p => p.ExtractAsync("source", It.IsAny<CancellationToken>())).ReturnsAsync([]);
        await f.Handler.Handle(new(1), CancellationToken.None);
        Assert.Equal("failed", f.Job.Status);
    }
    [Fact]
    public async Task Process_AlreadyReviewed_DoesNotOverwriteTeacherWork()
    {
        var f = new Fixture(); f.Job.Status = "review"; f.Job.DraftJson = "teacher draft";
        await f.Handler.Handle(new(1), CancellationToken.None);
        Assert.Equal("teacher draft", f.Job.DraftJson);
        f.Pdf.Verify(p => p.ExtractAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }
    [Fact]
    public async Task Process_Timeout_MarksRetryableFailure()
    {
        var f = new Fixture();
        f.Pdf.Setup(p => p.ExtractAsync("source", It.IsAny<CancellationToken>())).ThrowsAsync(new OperationCanceledException());
        await f.Handler.Handle(new(1), CancellationToken.None);
        Assert.Equal("failed", f.Job.Status);
    }
    private class Fixture
    {
        public AssignmentExercise Job { get; } = new() { Id = 1, Status = "processing", SourceKey = "source" };
        public Mock<IApplicationDbContext> Context { get; } = new();
        public Mock<IExercisePdfService> Pdf { get; } = new();
        public Mock<IExerciseWordService> Word { get; } = new();
        public Mock<IFileStorageService> Storage { get; } = new();
        public ProcessExerciseImportCommandHandler Handler { get; }
        public Fixture()
        {
            Context.SetupGet(c => c.AssignmentExercises).Returns(MockDbSetFactory.Create(new List<AssignmentExercise> { Job }).Object);
            Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            Handler = new(Context.Object, Pdf.Object, Word.Object, Storage.Object, NullLogger<ProcessExerciseImportCommandHandler>.Instance);
        }
    }
}
