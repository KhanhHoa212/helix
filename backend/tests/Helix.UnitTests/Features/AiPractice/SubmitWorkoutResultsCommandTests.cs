using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.SubmitWorkoutResults;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Helix.Infrastructure.Services;
using Helix.UnitTests.TestSupport;
using Microsoft.AspNetCore.DataProtection;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>
/// What the answers of a multiple-choice practice set may change in the student's recorded mistakes. The server grades them against the
/// set's protected answer key: the browser only says which option was chosen.
/// </summary>
public class SubmitWorkoutResultsCommandTests
{
    private const long StudentId = 10;

    private static readonly WorkoutAnswerKeyProtector Keys = new(new EphemeralDataProtectionProvider());

    private static (SubmitWorkoutResultsCommandHandler Handler, StudentAiMemory Memory, List<StudentLearningEvidence> Ledger) Create(
        params AiRecordedMistakeItem[] mistakes) => Create(new FakeWorkoutFirstAnswers(), mistakes);

    private static (SubmitWorkoutResultsCommandHandler Handler, StudentAiMemory Memory, List<StudentLearningEvidence> Ledger) Create(
        FakeWorkoutFirstAnswers firstAnswers, params AiRecordedMistakeItem[] mistakes)
    {
        var memory = new StudentAiMemory
        {
            StudentId = StudentId,
            LearningMemoryJson = JsonSerializer.Serialize(new LearningMemoryPayload
            {
                RecordedMistakes = [.. mistakes],
            }),
        };
        var db = new Mock<IApplicationDbContext>();
        db.Setup(d => d.StudentAiMemories).Returns(new List<StudentAiMemory> { memory }.BuildMockDbSet().Object);
        var ledger = new List<StudentLearningEvidence>();
        db.Setup(d => d.LearningEvidenceLedger).Returns(MockDbSetFactory.Create(ledger).Object);
        db.Setup(d => d.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea>()).Object);
        db.Setup(d => d.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns(StudentId.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 27, 3, 0, 0, DateTimeKind.Utc));
        return (new SubmitWorkoutResultsCommandHandler(db.Object, user.Object, clock.Object, Keys, firstAnswers), memory, ledger);
    }

    /// <summary>A set whose question "q-{mistakeId}" reviews that mistake and has "A" as its right answer.</summary>
    private static string Token(string workoutId = "set-1", long studentId = StudentId, params string?[] mistakeIds) =>
        Keys.Protect(new WorkoutAnswerKey(workoutId, studentId,
            mistakeIds.Select((id, n) => new WorkoutAnswerKeyItem(id is null ? $"general-{n}" : $"q-{id}", id, ["A"])).ToList()));

    private static SubmitWorkoutResultsCommand Answer(string token, params (string QuestionId, string? OptionId)[] answers) =>
        new(token, answers.Select(a => new WorkoutAnswerInput(a.QuestionId, a.OptionId)).ToList());

    // Correct yesterday: one more correct result today would master it.
    private static AiRecordedMistakeItem OneCorrectAway(string id, string type = "Grammar", string tag = "past-simple") => new()
    {
        Id = id, MistakeType = type, GrammarRuleTag = tag, MasteryStatus = "Reviewing", PracticeCount = 1, CorrectCount = 1,
        ConsecutiveCorrectCount = 1, LastCorrectAt = new DateTimeOffset(2026, 11, 26, 3, 0, 0, TimeSpan.Zero),
    };

    private static AiRecordedMistakeItem Stored(StudentAiMemory memory, string id) =>
        AiPracticeJson.Memory(memory.LearningMemoryJson).RecordedMistakes.Single(m => m.Id == id);

    [Fact]
    public async Task Handle_QuizAnswerOnAPronunciationMistake_LeavesItUnchanged()
    {
        var (handler, memory, _) = Create(OneCorrectAway("s1", "Pronunciation", "pronunciation:/z/"));

        var summary = await handler.Handle(Answer(Token(mistakeIds: "s1"), ("q-s1", "A")), CancellationToken.None);

        var payload = AiPracticeJson.Memory(memory.LearningMemoryJson);
        var sound = Assert.Single(payload.RecordedMistakes);
        Assert.Equal(("Reviewing", 1, 1), (sound.MasteryStatus, sound.PracticeCount, sound.ConsecutiveCorrectCount));
        Assert.StartsWith("pronunciation:/z/", Assert.Single(MistakeMastery.ActiveWeaknesses(payload.RecordedMistakes, DateTimeOffset.UtcNow)));
        Assert.Empty(summary.NewlyMasteredTags);
    }

    [Fact]
    public async Task Handle_RightOptionOnAGrammarMistake_CountsTowardMastery()
    {
        var (handler, memory, _) = Create(OneCorrectAway("m1"));

        var summary = await handler.Handle(Answer(Token(mistakeIds: "m1"), ("q-m1", "a")), CancellationToken.None);

        Assert.Equal("Mastered", Stored(memory, "m1").MasteryStatus);
        Assert.Equal("past-simple", Assert.Single(summary.NewlyMasteredTags));
    }

    // The browser cannot turn a wrong answer into a right one: the key decides.
    [Fact]
    public async Task Handle_WrongOption_SendsTheMistakeBackToReviewing()
    {
        var (handler, memory, _) = Create(OneCorrectAway("m1"));

        var summary = await handler.Handle(Answer(Token(mistakeIds: "m1"), ("q-m1", "B")), CancellationToken.None);

        var mistake = Stored(memory, "m1");
        Assert.Equal(("Reviewing", 0, 2), (mistake.MasteryStatus, mistake.ConsecutiveCorrectCount, mistake.PracticeCount));
        Assert.Empty(summary.NewlyMasteredTags);
    }

    // A checked question has shown its right answer and explanation (slice 3.2): its first choice counts, not a second try sent now.
    [Fact]
    public async Task Handle_QuestionCheckedBefore_IsGradedByItsFirstChoice_NotByWhatTheBrowserSendsNow()
    {
        var first = new FakeWorkoutFirstAnswers();
        first.Remember("set-1", "q-m1", "B");
        var (handler, memory, _) = Create(first, OneCorrectAway("m1"), OneCorrectAway("m2", tag: "articles"));

        var summary = await handler.Handle(Answer(Token(mistakeIds: ["m1", "m2"]), ("q-m1", "A"), ("q-m2", "A")), CancellationToken.None);

        Assert.Equal(("Reviewing", 0), (Stored(memory, "m1").MasteryStatus, Stored(memory, "m1").ConsecutiveCorrectCount));
        Assert.Equal("Mastered", Stored(memory, "m2").MasteryStatus);
        Assert.Equal("articles", Assert.Single(summary.NewlyMasteredTags));
    }

    // Leaving out a hard question must not keep a run of right answers going.
    [Fact]
    public async Task Handle_QuestionLeftUnanswered_CountsAsWrong()
    {
        var (handler, memory, _) = Create(OneCorrectAway("m1"), OneCorrectAway("m2", tag: "articles"));

        var summary = await handler.Handle(Answer(Token(mistakeIds: ["m1", "m2"]), ("q-m1", "A"), ("q-m2", null)), CancellationToken.None);

        Assert.Equal("Mastered", Stored(memory, "m1").MasteryStatus);
        Assert.Equal(("Reviewing", 0), (Stored(memory, "m2").MasteryStatus, Stored(memory, "m2").ConsecutiveCorrectCount));
        Assert.Equal(2, summary.TotalSubmitted);
    }

    [Fact]
    public async Task Handle_TheSameSetSentTwice_ChangesTheMistakesOnce()
    {
        var (handler, memory, _) = Create(OneCorrectAway("m1"));
        var token = Token(mistakeIds: "m1");

        await handler.Handle(Answer(token, ("q-m1", "B")), CancellationToken.None);
        var second = await handler.Handle(Answer(token, ("q-m1", "A")), CancellationToken.None);

        var mistake = Stored(memory, "m1");
        Assert.Equal(("Reviewing", 2, 0), (mistake.MasteryStatus, mistake.PracticeCount, mistake.ConsecutiveCorrectCount));
        Assert.Empty(second.NewlyMasteredTags);
    }

    [Fact]
    public async Task Handle_AnswersToQuestionsTheSetDoesNotHold_AndGeneralQuestions_AreIgnored()
    {
        var (handler, memory, _) = Create(OneCorrectAway("m1"), OneCorrectAway("m2", tag: "articles"));

        // The set only reviews m1 (plus one general question); an answer naming m2's question cannot reach m2.
        var summary = await handler.Handle(
            Answer(Token(mistakeIds: ["m1", null]), ("q-m1", "A"), ("q-m2", "A"), ("general-1", "A")), CancellationToken.None);

        Assert.Equal(1, summary.TotalSubmitted);
        Assert.Equal(1, Stored(memory, "m2").PracticeCount);
    }

    [Fact]
    public async Task Handle_KeyForAnotherStudent_IsRejectedAsExpired()
    {
        var (handler, memory, ledger) = Create(OneCorrectAway("m1"));
        var before = memory.LearningMemoryJson;

        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(Answer(Token(studentId: 99, mistakeIds: "m1"), ("q-m1", "A")), CancellationToken.None));
        Assert.Equal(before, memory.LearningMemoryJson);
        Assert.Empty(ledger);
    }

    [Theory]
    [InlineData("not-a-token")]
    [InlineData("")]
    public async Task Handle_TokenThatIsNotOurs_IsRejectedAsExpired(string token)
    {
        var (handler, _, _) = Create(OneCorrectAway("m1"));

        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(Answer(token, ("q-m1", "A")), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_RemembersOnlyTheLatestSets()
    {
        var (handler, memory, _) = Create(OneCorrectAway("m1"));

        for (var n = 0; n < SubmitWorkoutResultsCommandHandler.RememberedWorkouts + 3; n++)
            await handler.Handle(Answer(Token($"set-{n}", mistakeIds: "m1"), ("q-m1", "B")), CancellationToken.None);

        var remembered = AiPracticeJson.Memory(memory.LearningMemoryJson).SubmittedWorkoutIds;
        Assert.Equal(SubmitWorkoutResultsCommandHandler.RememberedWorkouts, remembered.Count);
        Assert.Equal($"set-{SubmitWorkoutResultsCommandHandler.RememberedWorkouts + 2}", remembered[0]);
    }

    // The ledger hears what the set showed about each skill: right answers over answers, in the same save as the mistakes.
    [Fact]
    public async Task Handle_GradedSet_WritesOneLedgerRowPerSkill_AndRebuildsTheSkillState()
    {
        var (handler, memory, ledger) = Create(
            OneCorrectAway("m1"), OneCorrectAway("m2", tag: "articles"), OneCorrectAway("m3", tag: "plurals"),
            OneCorrectAway("v1", "Vocabulary", "make-do"), OneCorrectAway("s1", "Pronunciation", "pronunciation:/z/"));

        await handler.Handle(
            Answer(Token(mistakeIds: ["m1", "m2", "m3", "v1", "s1", null]),
                ("q-m1", "A"), ("q-m2", "B"), ("q-m3", "A"), ("q-v1", "A"), ("q-s1", "A"), ("general-5", "B")),
            CancellationToken.None);

        var skillRows = ledger.Where(row => row.DetailTag is null).ToList();
        Assert.Equal(2, skillRows.Count);
        var grammar = Assert.Single(skillRows, row => row.Skill == CompanionSkills.Grammar);
        Assert.Equal((EvidenceSources.Workout, "workout:set-1", "workout:set-1:Grammar"), (grammar.Source, grammar.SourceRef, grammar.IdempotencyKey));
        Assert.Equal(("Provisional", 0.6667m, 0.4m), (grammar.Finality, grammar.ScoreRatio!.Value, grammar.Weight));
        Assert.Equal(StudentId, grammar.StudentId);
        // One answer is too few to score a skill: the row only shows the student practised it.
        var vocabulary = Assert.Single(skillRows, row => row.Skill == CompanionSkills.Vocabulary);
        Assert.Equal(("Engagement", (decimal?)null, 0m), (vocabulary.Finality, vocabulary.ScoreRatio, vocabulary.Weight));
        Assert.Contains("\"answered\":1", vocabulary.DetailJson);
        // Plus one unscored row per topic (past-simple, the two tags with no topic of their own, the word mistake).
        Assert.Contains("\"ledgerRows\":5", memory.SkillMasteryJson);
        Assert.Equal(0.6667m, LearningStateReader.Read(memory.SkillMasteryJson)!.Skills.Single(s => s.Skill == CompanionSkills.Grammar).Score);
    }

    // The topics of the set go to the ledger too (plan 3.3), as rows that score nothing: the skill rows above keep the set's weight, and a
    // topic with only one or two questions still counts for the topic.
    [Fact]
    public async Task Handle_GradedSet_AlsoWritesAnUnscoredRowPerTopic()
    {
        static AiRecordedMistakeItem OfTopic(AiRecordedMistakeItem mistake, string topic)
        {
            mistake.TopicCode = topic;
            return mistake;
        }
        var (handler, _, ledger) = Create(
            OfTopic(OneCorrectAway("m1", tag: "any"), "grammar.past"), OfTopic(OneCorrectAway("m2", tag: "any"), "grammar.past"),
            OneCorrectAway("m3", tag: "plural-noun"), // recorded before topics: its rule tag decides
            OfTopic(OneCorrectAway("v1", "Vocabulary", "any"), "vocab.collocations"), OneCorrectAway("s1", "Pronunciation", "pronunciation:/z/"));

        await handler.Handle(
            Answer(Token(mistakeIds: ["m1", "m2", "m3", "v1", "s1"]), ("q-m1", "A"), ("q-m2", "B"), ("q-m3", "A"), ("q-v1", "A"), ("q-s1", "A")),
            CancellationToken.None);

        var topics = ledger.Where(row => row.DetailTag is not null).OrderBy(row => row.DetailTag, StringComparer.Ordinal).ToList();
        Assert.Equal(
            [
                ("grammar.nouns-articles", CompanionSkills.Grammar, "workout:set-1:grammar.nouns-articles", "workout:set-1:topic:grammar.nouns-articles"),
                ("grammar.past", CompanionSkills.Grammar, "workout:set-1:grammar.past", "workout:set-1:topic:grammar.past"),
                ("vocab.collocations", CompanionSkills.Vocabulary, "workout:set-1:vocab.collocations", "workout:set-1:topic:vocab.collocations"),
            ],
            topics.Select(row => (row.DetailTag!, row.Skill, row.SourceRef, row.IdempotencyKey)));
        Assert.All(topics, row => Assert.Equal((EvidenceSources.Workout, "Engagement", (decimal?)null, 0m),
            (row.Source, row.Finality, row.ScoreRatio, row.Weight)));
        var past = topics.Single(row => row.DetailTag == "grammar.past");
        Assert.Contains("\"answered\":2", past.DetailJson);
        Assert.Contains("\"correct\":1", past.DetailJson);
    }

    [Fact]
    public async Task Handle_TheSameSetSentTwice_WritesItsLedgerRowsOnce()
    {
        var (handler, _, ledger) = Create(OneCorrectAway("m1"), OneCorrectAway("m2", tag: "articles"), OneCorrectAway("m3", tag: "plurals"));
        var token = Token(mistakeIds: ["m1", "m2", "m3"]);

        await handler.Handle(Answer(token, ("q-m1", "A"), ("q-m2", "A"), ("q-m3", "A")), CancellationToken.None);
        await handler.Handle(Answer(token, ("q-m1", "B"), ("q-m2", "B"), ("q-m3", "B")), CancellationToken.None);

        var row = Assert.Single(ledger, row => row.DetailTag is null);
        Assert.Equal(1m, row.ScoreRatio);
        Assert.Equal(3, ledger.Count); // and its two topic rows, once
    }

    [Fact]
    public async Task Handle_OnlySoundQuestions_WritesNothingToTheLedger()
    {
        var (handler, memory, ledger) = Create(OneCorrectAway("s1", "Pronunciation", "pronunciation:/z/"));
        var state = memory.SkillMasteryJson;

        await handler.Handle(Answer(Token(mistakeIds: "s1"), ("q-s1", "A")), CancellationToken.None);

        Assert.Empty(ledger);
        Assert.Equal(state, memory.SkillMasteryJson);
    }

    [Fact]
    public void Validator_RefusesAMissingKey_AndTooManyAnswers()
    {
        var validator = new SubmitWorkoutResultsCommandValidator();

        Assert.False(validator.Validate(new SubmitWorkoutResultsCommand("", [])).IsValid);
        Assert.False(validator.Validate(new SubmitWorkoutResultsCommand("token",
            Enumerable.Range(0, 21).Select(n => new WorkoutAnswerInput($"q{n}", "A")).ToList())).IsValid);
        Assert.True(validator.Validate(new SubmitWorkoutResultsCommand("token", [new("q1", null)])).IsValid);
    }
}
