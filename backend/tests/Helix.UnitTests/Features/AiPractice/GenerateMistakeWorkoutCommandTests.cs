using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.GenerateAiSkillWorkout;
using Helix.Application.Features.AiPractice.Commands.GenerateMistakeWorkout;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Domain.Entities;
using MediatR;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>The practice set built from the student's own mistakes: which mistakes go to the question writer, and what happens without any.</summary>
public class GenerateMistakeWorkoutCommandTests
{
    private static readonly StudentAiContextSummaryDto Context = new(
        "A1", "Beginner", [], [], null, null, [], null);

    private static AiRecordedMistakeItem Mistake(string id, long session, string status = "New") =>
        new() { Id = id, SessionId = session, MasteryStatus = status, GrammarRuleTag = "rule-" + id };

    private static (GenerateMistakeWorkoutCommandHandler Handler, Mock<IPracticeQuestionGenerator> Generator, Mock<ISender> Sender) Create(params AiRecordedMistakeItem[] mistakes)
    {
        var memory = new StudentAiMemory
        {
            StudentId = 10,
            LearningMemoryJson = JsonSerializer.Serialize(new LearningMemoryPayload { RecordedMistakes = [.. mistakes] }),
        };
        var db = new Mock<IApplicationDbContext>();
        db.Setup(d => d.StudentAiMemories).Returns(new List<StudentAiMemory> { memory }.BuildMockDbSet().Object);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("10");
        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>())).ReturnsAsync(Context);
        sender.Setup(s => s.Send(It.IsAny<GenerateAiSkillWorkoutCommand>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((IReadOnlyList<AiWorkoutQuestionDto>)new List<AiWorkoutQuestionDto>());
        var generator = new Mock<IPracticeQuestionGenerator>();
        generator.Setup(g => g.GenerateMistakeWorkoutAsync(It.IsAny<StudentAiContextSummaryDto>(), It.IsAny<string>(), It.IsAny<IReadOnlyList<AiRecordedMistakeItem>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<AiWorkoutQuestionDto> { new("q1", "Grammar", "SingleChoice", "P?", [new("A", "a")], ["A"], "e", MistakeId: mistakes.Length > 0 ? mistakes[0].Id : null) });
        return (new GenerateMistakeWorkoutCommandHandler(db.Object, user.Object, generator.Object, sender.Object), generator, sender);
    }

    [Fact]
    public async Task OnlyMistakesNotYetMastered_GoToTheQuestionWriter_TheChosenSessionFirst_AtMostTen()
    {
        var mistakes = Enumerable.Range(1, 12).Select(n => Mistake($"m{n}", session: n % 2 == 0 ? 7 : 3)).ToList();
        mistakes.Add(Mistake("done", 7, "Mastered"));
        var (handler, generator, _) = Create([.. mistakes]);

        await handler.Handle(new GenerateMistakeWorkoutCommand("direct_errors", FromSessionId: 7), CancellationToken.None);

        var sent = Assert.Single(generator.Invocations.Where(i => i.Method.Name == nameof(IPracticeQuestionGenerator.GenerateMistakeWorkoutAsync)));
        var targets = (IReadOnlyList<AiRecordedMistakeItem>)sent.Arguments[2];
        Assert.Equal(10, targets.Count);
        Assert.DoesNotContain(targets, m => m.Id == "done");
        Assert.All(targets.Take(6), m => Assert.Equal(7, m.SessionId));
        Assert.Equal("direct_errors", sent.Arguments[1]);
    }

    [Fact]
    public async Task WithNoMistakesToWorkOn_ItFallsBackToASetAboutASkill_WithoutCallingTheMistakeWriter()
    {
        var (handler, generator, sender) = Create(Mistake("m1", 1, "Mastered"));

        await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None);

        generator.Verify(g => g.GenerateMistakeWorkoutAsync(It.IsAny<StudentAiContextSummaryDto>(), It.IsAny<string>(), It.IsAny<IReadOnlyList<AiRecordedMistakeItem>>(), It.IsAny<CancellationToken>()), Times.Never);
        sender.Verify(s => s.Send(It.IsAny<GenerateAiSkillWorkoutCommand>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task TheQuestionsComeBackFromTheWriterThroughTheInterface()
    {
        var (handler, _, _) = Create(Mistake("m1", 1));

        var questions = await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None);

        Assert.Equal("m1", Assert.Single(questions).MistakeId);
    }
}
