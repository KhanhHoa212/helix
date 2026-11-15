using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Classes;

public class ClassExerciseCopyTests
{
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Copy_ListeningExercise_RemapsSharedAudioAndSupportsManualSources(bool manual)
    {
        var audio = new ExerciseAudioDto("uploads/original.wav", "clip.wav");
        var question = new ExerciseQuestionDto("q1", "SingleChoice", "Listen", "", [new("A", "One"), new("B", "Two")], ["A"], 5, 1, Audio: audio);
        var source = new Assignment
        {
            Attachments = [new() { FileName = audio.FileName, FileUrl = audio.StorageKey }],
            Exercise = new()
            {
                SourceKey = manual ? "" : "uploads/source.docx",
                SourceName = manual ? "manual" : "source.docx",
                Status = "review",
                PagesJson = "[]",
                DraftJson = ExerciseJson.Write(new ExerciseDraftDto([question, question with { Id = "q2" }]))
            }
        };
        var group = new Class { Assignments = [source] };
        var context = new Mock<IApplicationDbContext>();
        var copies = new List<Assignment>();
        var set = new Mock<DbSet<Assignment>>();
        set.Setup(s => s.AddRange(It.IsAny<IEnumerable<Assignment>>())).Callback<IEnumerable<Assignment>>(copies.AddRange);
        context.SetupGet(c => c.Assignments).Returns(set.Object);
        var storage = new Mock<IFileStorageService>();
        storage.Setup(s => s.CopyFileAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((string _, string name, CancellationToken _) => "uploads/copied-" + name);

        await ClassTemplateContentCopier.CopyAsync(context.Object, storage.Object, group, 99, true, false, [], default);

        var copy = Assert.Single(copies);
        foreach (var attachment in copy.Attachments) attachment.AssignmentId = 99;
        context.SetupGet(c => c.AssignmentAttachments).Returns(MockDbSetFactory.Create(copy.Attachments.ToList()).Object);
        var copiedDraft = ExerciseJson.Draft(copy.Exercise!.DraftJson);
        await ExerciseAudio.ValidateReferencesAsync(context.Object, 99, copiedDraft, default);
        Assert.All(copiedDraft.Questions, q => Assert.Equal(copy.Attachments.Single().FileUrl, q.Audio!.StorageKey));
        Assert.All(ExerciseJson.Draft(source.Exercise.DraftJson).Questions, q => Assert.Equal(audio.StorageKey, q.Audio!.StorageKey));
        Assert.Equal(manual ? "" : "uploads/copied-source.docx", copy.Exercise.SourceKey);
        storage.Verify(s => s.CopyFileAsync("", It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        storage.Verify(s => s.CopyFileAsync(audio.StorageKey, audio.FileName, It.IsAny<CancellationToken>()), Times.Once);
    }
}
