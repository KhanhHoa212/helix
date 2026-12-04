using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.GenerateMistakeWorkout;
using Helix.Application.Features.AiPractice.Common;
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

    private static AiRecordedMistakeItem Sound(string id, long session) =>
        new() { Id = id, SessionId = session, MistakeType = "Pronunciation", GrammarRuleTag = "pronunciation:/z/" };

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
    public async Task WithNoMistakesToWorkOn_TheSetIsEmpty_AndNothingElseIsAskedFor()
    {
        var (handler, generator, sender) = Create(Mistake("m1", 1, "Mastered"));

        var questions = await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None);

        Assert.Empty(questions);
        Assert.Empty(generator.Invocations);
        Assert.Empty(sender.Invocations);
    }

    // A multiple-choice text question cannot practise a sound: those belong to the spoken "Fix it" drill.
    [Fact]
    public async Task PronunciationMistakes_NeverGoToTheQuestionWriter()
    {
        var (handler, generator, _) = Create(Sound("s1", 7), Mistake("m1", 3), Sound("s2", 3));

        await handler.Handle(new GenerateMistakeWorkoutCommand(FromSessionId: 7), CancellationToken.None);

        var sent = Assert.Single(generator.Invocations.Where(i => i.Method.Name == nameof(IPracticeQuestionGenerator.GenerateMistakeWorkoutAsync)));
        Assert.Equal("m1", Assert.Single((IReadOnlyList<AiRecordedMistakeItem>)sent.Arguments[2]).Id);
    }

    [Fact]
    public async Task WithOnlyPronunciationMistakes_TheSetIsEmpty()
    {
        var (handler, generator, sender) = Create(Sound("s1", 1), Sound("s2", 2));

        var questions = await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None);

        Assert.Empty(questions);
        Assert.Empty(generator.Invocations);
        Assert.Empty(sender.Invocations);
    }

    // The count the screen shows ("you have N mistakes to review") follows the same rule as the questions.
    [Fact]
    public void TheReviewCountIsTheMistakesAWrittenReviewWouldUse()
    {
        var memory = JsonSerializer.Serialize(new LearningMemoryPayload
        {
            RecordedMistakes = [Mistake("m1", 1), Mistake("m2", 1, "Reviewing"), Mistake("m3", 1, "Mastered"), Sound("s1", 1)],
        });

        Assert.Equal(2, MistakeMastery.WrittenReviewCount(memory));
        Assert.Equal(0, MistakeMastery.WrittenReviewCount(null));
        Assert.Equal(0, MistakeMastery.WrittenReviewCount("not json"));
        Assert.Equal(0, MistakeMastery.WrittenReviewCount("{}"));
    }

    [Fact]
    public async Task TheQuestionsComeBackFromTheWriterThroughTheInterface()
    {
        var (handler, _, _) = Create(Mistake("m1", 1));

        var questions = await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None);

        Assert.Equal("m1", Assert.Single(questions).MistakeId);
    }
}
