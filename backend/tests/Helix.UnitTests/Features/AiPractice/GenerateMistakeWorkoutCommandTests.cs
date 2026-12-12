using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.GenerateMistakeWorkout;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Helix.Infrastructure.Services;
using MediatR;
using Microsoft.AspNetCore.DataProtection;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>The practice set built from the student's own mistakes: which mistakes go to the question writer, and what happens without any.</summary>
public class GenerateMistakeWorkoutCommandTests
{
    private static readonly WorkoutAnswerKeyProtector Keys = new(new EphemeralDataProtectionProvider());

    private static readonly StudentAiContextSummaryDto Context = new(
        "A1", "Beginner", [], [], null, null, [], null);

    private static AiRecordedMistakeItem Mistake(string id, long session, string status = "New") =>
        new() { Id = id, SessionId = session, MasteryStatus = status, GrammarRuleTag = "rule-" + id };

    private static AiRecordedMistakeItem Sound(string id, long session) =>
        new() { Id = id, SessionId = session, MistakeType = "Pronunciation", GrammarRuleTag = "pronunciation:/z/" };

    private static (GenerateMistakeWorkoutCommandHandler Handler, Mock<IPracticeQuestionGenerator> Generator, Mock<ISender> Sender) Create(params AiRecordedMistakeItem[] mistakes) =>
        CreateWith(null, mistakes);

    private static (GenerateMistakeWorkoutCommandHandler Handler, Mock<IPracticeQuestionGenerator> Generator, Mock<ISender> Sender) CreateWith(
        string? skillMasteryJson, params AiRecordedMistakeItem[] mistakes) => CreateFull(skillMasteryJson, null, mistakes);

    private static (GenerateMistakeWorkoutCommandHandler Handler, Mock<IPracticeQuestionGenerator> Generator, Mock<ISender> Sender) CreateFull(
        string? skillMasteryJson, AiPracticeSession? session, params AiRecordedMistakeItem[] mistakes)
    {
        var memory = new StudentAiMemory
        {
            StudentId = 10,
            LearningMemoryJson = JsonSerializer.Serialize(new LearningMemoryPayload { RecordedMistakes = [.. mistakes] }),
        };
        if (skillMasteryJson is not null) memory.SkillMasteryJson = skillMasteryJson;
        var db = new Mock<IApplicationDbContext>();
        db.Setup(d => d.StudentAiMemories).Returns(new List<StudentAiMemory> { memory }.BuildMockDbSet().Object);
        if (session is not null)
            db.Setup(d => d.AiPracticeSessions).Returns(new List<AiPracticeSession> { session }.BuildMockDbSet().Object);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("10");
        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>())).ReturnsAsync(Context);
        var generator = new Mock<IPracticeQuestionGenerator>();
        generator.Setup(g => g.GenerateMistakeWorkoutAsync(It.IsAny<StudentAiContextSummaryDto>(), It.IsAny<string>(), It.IsAny<IReadOnlyList<AiRecordedMistakeItem>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<AiWorkoutQuestionDto> { new("q1", "Grammar", "SingleChoice", "P?", [new("A", "a")], ["A"], "e", MistakeId: mistakes.Length > 0 ? mistakes[0].Id : null) });
        return (new GenerateMistakeWorkoutCommandHandler(db.Object, user.Object, generator.Object, sender.Object, Keys), generator, sender);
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

    // The memory files one mistake per topic, under the latest call that made it: a review of an earlier call still starts with the
    // topics that call's report found.
    [Fact]
    public async Task FromACall_TheTopicsItsReportFound_ComeFirst_EvenWhenALaterCallFiledThemAgain()
    {
        var call = new AiPracticeSession
        {
            Id = 7, StudentId = 10, Status = "Completed", CreatedAt = DateTimeOffset.UnixEpoch,
            SummaryFeedbackJson = JsonSerializer.Serialize(new GeminiSessionSummaryResult(80, 80, 80, "Nice",
                [new GeminiExtractedMistake("Grammar", "I eat", "I ate", "why", "past-simple", "grammar.past")])),
        };
        var other = new AiRecordedMistakeItem { Id = "modal", SessionId = 3, TopicCode = "grammar.modals", GrammarRuleTag = "can" };
        var past = new AiRecordedMistakeItem { Id = "past", SessionId = 99, TopicCode = "grammar.past", GrammarRuleTag = "past-simple" };
        var (handler, generator, _) = CreateFull(null, call, other, past);

        await handler.Handle(new GenerateMistakeWorkoutCommand(FromSessionId: 7), CancellationToken.None);

        var sent = Assert.Single(generator.Invocations, i => i.Method.Name == nameof(IPracticeQuestionGenerator.GenerateMistakeWorkoutAsync));
        Assert.Equal(["past", "modal"], ((IReadOnlyList<AiRecordedMistakeItem>)sent.Arguments[2]).Select(m => m.Id));
    }

    // Opened from a "review this topic" recommendation (slice 3.1): the topic's mistakes come first, whichever call filed them.
    [Fact]
    public async Task ForATopic_ItsMistakesComeFirst()
    {
        var other = new AiRecordedMistakeItem { Id = "modal", SessionId = 3, TopicCode = "grammar.modals", GrammarRuleTag = "can" };
        var past = new AiRecordedMistakeItem { Id = "past", SessionId = 4, TopicCode = "grammar.past", GrammarRuleTag = "past-simple" };
        var legacyPast = new AiRecordedMistakeItem { Id = "old-past", SessionId = 2, GrammarRuleTag = "past-simple" };
        var (handler, generator, _) = Create(other, past, legacyPast);

        await handler.Handle(new GenerateMistakeWorkoutCommand(Topic: "grammar.past"), CancellationToken.None);

        var sent = Assert.Single(generator.Invocations, i => i.Method.Name == nameof(IPracticeQuestionGenerator.GenerateMistakeWorkoutAsync));
        Assert.Equal(["past", "old-past", "modal"], ((IReadOnlyList<AiRecordedMistakeItem>)sent.Arguments[2]).Select(m => m.Id));
    }

    [Fact]
    public async Task WithNoMistakesToWorkOn_TheSetIsEmpty_AndNothingElseIsAskedFor()
    {
        var (handler, generator, sender) = Create(Mistake("m1", 1, "Mastered"));

        var set = await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None);

        Assert.Empty(set.Questions);
        Assert.Null(set.WorkoutToken);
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

        var set = await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None);

        Assert.Empty(set.Questions);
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

        var set = await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None);

        Assert.Equal("m1", Assert.Single(set.Questions).MistakeId);
    }

    // The answers are graded by the server later, so the set carries its key: for this student, every question, its mistake and its answer.
    [Fact]
    public async Task TheSetCarriesItsAnswerKey_ForThisStudent()
    {
        var (handler, _, _) = Create(Mistake("m1", 1));

        var set = await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None);

        var key = Keys.Unprotect(set.WorkoutToken!);
        Assert.NotNull(key);
        Assert.Equal(10, key!.StudentId);
        Assert.False(string.IsNullOrWhiteSpace(key.WorkoutId));
        var item = Assert.Single(key.Questions);
        Assert.Equal(("q1", "m1", "A"), (item.QuestionId, item.MistakeId, Assert.Single(item.AcceptedAnswers)));
    }

    // The prompt only needs the level of each skill, which the skill state in the memory row holds: the whole AI context is not read.
    [Fact]
    public async Task WithASkillState_TheLevelsComeFromTheMemoryRow_AndTheAiContextIsNotRead()
    {
        var now = new DateTimeOffset(2026, 12, 12, 0, 0, 0, TimeSpan.Zero);
        var state = SkillMasteryProjector.Project(
            [new LearningEvidence(EvidenceSources.Placement, "1", CompanionSkills.Grammar, null, 0.8m, EvidenceFinality.Final, 1m, "B1", now)], now);
        var json = JsonSerializer.Serialize(LearningStateWriter.Document.From(state, 1, now, new Dictionary<string, long>()), LearningStateWriter.Json);
        var (handler, generator, sender) = CreateWith(json, Mistake("m1", 1));

        await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None);

        Assert.Empty(sender.Invocations);
        var sent = Assert.Single(generator.Invocations);
        var context = (StudentAiContextSummaryDto)sent.Arguments[0];
        Assert.Equal("B1", Assert.Single(context.SkillLevels!, s => s.Skill == CompanionSkills.Grammar).Level);
    }

    [Fact]
    public async Task WithoutASkillState_TheAiContextIsReadForTheLevel()
    {
        var (handler, _, sender) = Create(Mistake("m1", 1));

        await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None);

        Assert.Single(sender.Invocations);
    }

    // Slice 3.2: the browser gets no answer and no explanation with the set. Both come from checking an answer, once it is given.
    [Fact]
    public async Task TheSetSentToTheBrowser_HoldsNoAnswerAndNoExplanation()
    {
        var (handler, _, _) = Create(Mistake("m1", 1));

        var set = await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None);

        var json = JsonSerializer.Serialize(set, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Assert.DoesNotContain("acceptedAnswers", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("explanation", json, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("\"options\"", json);
    }

    [Fact]
    public async Task TheAnswerKey_KeepsEachQuestionsExplanation()
    {
        var (handler, _, _) = Create(Mistake("m1", 1));

        var set = await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None);

        Assert.Equal("e", Assert.Single(Keys.Unprotect(set.WorkoutToken!)!.Questions).Explanation);
    }

    // The review screen says which topic comes first, in the student's language.
    [Fact]
    public async Task ForATopic_WithItsMistakesInTheSet_TheSetNamesTheTopic()
    {
        var past = new AiRecordedMistakeItem { Id = "past", SessionId = 4, TopicCode = "grammar.past", GrammarRuleTag = "past-simple" };
        var (handler, _, _) = Create(past);

        var set = await handler.Handle(new GenerateMistakeWorkoutCommand(Topic: "grammar.past"), CancellationToken.None);

        var topic = LearningTopics.Find("grammar.past")!;
        Assert.Equal(new ReviewTopicDto(topic.Code, topic.NameEn, topic.NameVi), set.Topic);
    }

    [Fact]
    public async Task ForATopic_WithNoneOfItsMistakesToReview_TheSetNamesNoTopic()
    {
        var modal = new AiRecordedMistakeItem { Id = "modal", SessionId = 3, TopicCode = "grammar.modals", GrammarRuleTag = "can" };
        var (handler, _, _) = Create(modal);

        var set = await handler.Handle(new GenerateMistakeWorkoutCommand(Topic: "grammar.past"), CancellationToken.None);

        Assert.NotEmpty(set.Questions);
        Assert.Null(set.Topic);
    }

    [Fact]
    public async Task TwoSetsHaveDifferentIds()
    {
        var (handler, _, _) = Create(Mistake("m1", 1));

        var first = Keys.Unprotect((await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None)).WorkoutToken!);
        var second = Keys.Unprotect((await handler.Handle(new GenerateMistakeWorkoutCommand(), CancellationToken.None)).WorkoutToken!);

        Assert.NotEqual(first!.WorkoutId, second!.WorkoutId);
    }
}
