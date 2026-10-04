using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ExerciseTemplates.Commands.ProcessExerciseTemplateImport;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.ExerciseTemplates;

public class ProcessExerciseTemplateImportTests
{
    [Fact]
    public async Task Handle_ValidQueuedDocxTemplate_ExtractsAndSetsStatusReady()
    {
        var template = new ExerciseTemplate
        {
            Id = 42,
            Title = "Grammar Template",
            SkillAreaId = 1,
            Status = "processing",
            SourceKey = "uploads/templates/test.docx",
            SourceName = "test.docx",
            ProcessingStartedAt = DateTimeOffset.UtcNow
        };

        var templates = new List<ExerciseTemplate> { template };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.ExerciseTemplates).Returns(MockDbSetFactory.Create(templates).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var pdfService = new Mock<IExercisePdfService>();
        var wordService = new Mock<IExerciseWordService>();
        wordService.Setup(w => w.ExtractAsync("uploads/templates/test.docx", It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<ExtractedExercisePage>
            {
                new(1, "Question 1: Choose the correct word.\nA. Cat\nB. Dog\nAnswer: A", "docx-standard", Array.Empty<string>(), "")
            });

        var handler = new ProcessExerciseTemplateImportCommandHandler(
            context.Object,
            pdfService.Object,
            wordService.Object,
            NullLogger<ProcessExerciseTemplateImportCommandHandler>.Instance);

        var command = new ProcessExerciseTemplateImportCommand(42);
        await handler.Handle(command, CancellationToken.None);

        Assert.Equal("ready", template.Status);
        Assert.Null(template.Failure);
        Assert.NotNull(template.DraftJson);
        Assert.NotNull(template.PagesJson);
    }

    [Fact]
    public async Task Handle_ExtractionFailure_SetsStatusFailedWithReason()
    {
        var template = new ExerciseTemplate
        {
            Id = 43,
            Title = "Corrupted Template",
            SkillAreaId = 1,
            Status = "processing",
            SourceKey = "uploads/templates/bad.docx",
            SourceName = "bad.docx",
            ProcessingStartedAt = DateTimeOffset.UtcNow
        };

        var templates = new List<ExerciseTemplate> { template };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.ExerciseTemplates).Returns(MockDbSetFactory.Create(templates).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var pdfService = new Mock<IExercisePdfService>();
        var wordService = new Mock<IExerciseWordService>();
        wordService.Setup(w => w.ExtractAsync("uploads/templates/bad.docx", It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("Corrupt docx archive"));

        var handler = new ProcessExerciseTemplateImportCommandHandler(
            context.Object,
            pdfService.Object,
            wordService.Object,
            NullLogger<ProcessExerciseTemplateImportCommandHandler>.Instance);

        var command = new ProcessExerciseTemplateImportCommand(43);
        await handler.Handle(command, CancellationToken.None);

        Assert.Equal("failed", template.Status);
        Assert.Equal("Conversion failed. Retry the import or use another file.", template.Failure);
    }

    [Fact]
    public async Task Handle_CancelledExtraction_DoesNotSaveFailure()
    {
        using var cancellation = new CancellationTokenSource();
        var template = new ExerciseTemplate { Id = 1, Status = "processing", SourceKey = "uploads/test.docx", SourceName = "test.docx" };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.ExerciseTemplates).Returns(MockDbSetFactory.Create(new List<ExerciseTemplate> { template }).Object);
        var word = new Mock<IExerciseWordService>();
        word.Setup(w => w.ExtractAsync(template.SourceKey, It.IsAny<CancellationToken>()))
            .Returns(async () => { await cancellation.CancelAsync(); cancellation.Token.ThrowIfCancellationRequested(); return Array.Empty<ExtractedExercisePage>(); });
        var handler = new ProcessExerciseTemplateImportCommandHandler(context.Object, Mock.Of<IExercisePdfService>(), word.Object,
            NullLogger<ProcessExerciseTemplateImportCommandHandler>.Instance);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => handler.Handle(new ProcessExerciseTemplateImportCommand(1), cancellation.Token));

        Assert.Equal("processing", template.Status);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
}
