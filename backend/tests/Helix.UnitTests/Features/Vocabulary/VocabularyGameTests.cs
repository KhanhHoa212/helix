using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Vocabulary;
using Helix.Application.Features.Vocabulary.Commands;
using Helix.Application.Features.Vocabulary.Queries;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Vocabulary;

public class VocabularyGameTests
{
    [Fact]
    public void Bank_Has23ListsOfThreeTenWordLessons()
    {
        Assert.Equal(690, VocabularyBank.All.Count);
        for (var list = 1; list <= VocabularyBank.ListCount; list++)
            for (var lesson = 1; lesson <= VocabularyBank.LessonsPerList; lesson++)
                Assert.Equal(10, VocabularyBank.Lesson(list, lesson).Count);
        Assert.All(VocabularyBank.All, w =>
        {
            Assert.False(string.IsNullOrWhiteSpace(w.Word));
            Assert.False(string.IsNullOrWhiteSpace(w.Vi));
        });
        Assert.Equal(VocabularyBank.All.Count, VocabularyBank.All.Select(w => w.Key).Distinct().Count());
    }

    [Fact]
    public void Build_EveryLesson_HasOneFairQuestionPerWord()
    {
        var random = new Random(42);
        for (var list = 1; list <= VocabularyBank.ListCount; list++)
        for (var lesson = 1; lesson <= VocabularyBank.LessonsPerList; lesson++)
        {
            var questions = VocabQuestions.Build(list, lesson, random);
            Assert.Equal(10, questions.Count);
            Assert.Equal(10, questions.Select(q => q.WordKey).Distinct().Count());
            foreach (var q in questions)
            {
                var word = VocabularyBank.Find(q.WordKey)!;
                if (q.Kind == VocabQuestionKind.Spell)
                {
                    Assert.Equal(word.Word, q.CorrectText);
                    Assert.Empty(q.Options);
                    continue;
                }
                Assert.Equal(4, q.Options.Count);
                Assert.Equal(4, q.Options.Distinct(StringComparer.OrdinalIgnoreCase).Count());
                Assert.InRange(q.CorrectOption!.Value, 0, 3);
                if (q.Kind == VocabQuestionKind.Cloze)
                {
                    Assert.Contains("_____", q.Sentence);
                    Assert.DoesNotMatch(@"(?i)\b" + System.Text.RegularExpressions.Regex.Escape(word.Word) + @"\b", q.Sentence!);
                }
            }
        }
    }

    [Fact]
    public void Questions_SentToTheBrowser_HideAnswers()
    {
        var dtoProperties = typeof(Helix.Application.Features.Vocabulary.DTOs.VocabQuestionDto).GetProperties().Select(p => p.Name).ToList();
        Assert.DoesNotContain("CorrectOption", dtoProperties);
        Assert.DoesNotContain("CorrectText", dtoProperties);
        Assert.DoesNotContain("WordKey", dtoProperties);
    }

    [Theory]
    [InlineData("accountant", " Accountant. ", true)]
    [InlineData("ice cream", "ice   cream", true)]
    [InlineData("accountant", "acountant", false)]
    [InlineData("accountant", "", false)]
    public void Grade_Spelling_IgnoresCaseSpacesAndFullStop(string word, string typed, bool expected)
    {
        var q = new VocabQuestion { Kind = VocabQuestionKind.Spell, CorrectText = word };
        Assert.Equal(expected, VocabQuestions.Grade(q, null, typed));
    }

    [Fact]
    public void SpellHint_ShowsFirstAndLastLetter()
    {
        Assert.Equal("a _ _ _ _ _ _ _ _ t", VocabQuestions.SpellHint("accountant"));
        Assert.Equal("e - _ _ _ k", VocabQuestions.SpellHint("e-book"));
    }

    [Theory]
    [InlineData(0, 10, 0)]
    [InlineData(5, 10, 15)]
    [InlineData(8, 10, 34)]
    [InlineData(10, 10, 50)]
    public void TestCoins_RewardCorrectAnswersPassAndPerfect(int correct, int total, int coins)
    {
        Assert.Equal(coins, VocabRules.TestCoins(correct, total));
    }

    [Fact]
    public void TopUp_RetriesOnlyPayTheImprovement()
    {
        Assert.Equal(34, VocabRules.TopUp(34, 0));
        Assert.Equal(16, VocabRules.TopUp(50, 34));
        Assert.Equal(0, VocabRules.TopUp(15, 34));
    }

    [Theory]
    [InlineData(2, 0)]
    [InlineData(15, 15)]
    [InlineData(45, 20)]
    [InlineData(61, 0)]
    public void PingCredit_IgnoresSpamAndIdleTime(int seconds, int credit)
    {
        Assert.Equal(credit, VocabRules.PingCredit(TimeSpan.FromSeconds(seconds)));
    }

    [Fact]
    public void RewardedMinutes_AreCappedPerLessonPerDay()
    {
        Assert.Equal(3, VocabRules.RewardedMinutes(200, 0));
        Assert.Equal(30, VocabRules.RewardedMinutes(3600, 0));
        Assert.Equal(2, VocabRules.RewardedMinutes(3600, 28));
        Assert.Equal(0, VocabRules.RewardedMinutes(3600, 30));
        Assert.Equal(60, VocabRules.MaxStudyMinutesPerLessonPerDay * VocabRules.StudyCoinsPerMinute);
    }

    [Fact]
    public async Task PerfectTest_PaysOnceAndClosesTheLessonUntilTomorrow()
    {
        var f = new Fixture();
        f.Adopt();
        var test = await f.StartTest(1, 1);
        Assert.Equal(10, test.Questions.Count);
        f.Now = f.Now.AddSeconds(35);
        await f.AnswerAll(test.AttemptId, correct: 10);
        f.Now = f.Now.AddSeconds(5);
        var result = await f.Finish(test.AttemptId);

        Assert.True(result.Perfect);
        Assert.Equal(50, result.EarnedCoins);
        Assert.Equal(50, result.CreditedCoins);
        Assert.Equal(50, f.Dolphins[0].CoinBalance);
        Assert.Single(f.Entries, e => e.SourceType == VocabRewards.TestSource && e.Amount == 50);
        Assert.Equal(10, f.Progress.Count);

        var again = await f.Finish(test.AttemptId);
        Assert.Equal(50, again.EarnedCoins);
        Assert.Single(f.Entries);

        var closed = await Assert.ThrowsAsync<ConflictException>(() => f.StartTest(1, 1));
        Assert.Equal("VOCAB_DONE_TODAY", closed.Code);
        await Assert.ThrowsAsync<ConflictException>(() => f.StartStudy(1, 1));

        f.Now = f.Now.AddDays(1);
        var tomorrow = await f.StartTest(1, 1);
        Assert.Equal(0, tomorrow.CoinsAlreadyToday);
    }

    [Fact]
    public async Task Retry_SameDay_OnlyPaysImprovement()
    {
        var f = new Fixture();
        f.Adopt();
        var first = await f.StartTest(2, 1);
        f.Now = f.Now.AddSeconds(40);
        await f.AnswerAll(first.AttemptId, correct: 8);
        var r1 = await f.Finish(first.AttemptId);
        Assert.Equal(34, r1.EarnedCoins);

        var second = await f.StartTest(2, 1);
        Assert.Equal(34, second.CoinsAlreadyToday);
        f.Now = f.Now.AddSeconds(40);
        await f.AnswerAll(second.AttemptId, correct: 5);
        var r2 = await f.Finish(second.AttemptId);
        Assert.Equal(0, r2.EarnedCoins);
        Assert.False(r2.DoneForToday);
        Assert.Equal(34, f.Dolphins[0].CoinBalance);
    }

    [Fact]
    public async Task RushedTest_EarnsNothing()
    {
        var f = new Fixture();
        f.Adopt();
        var test = await f.StartTest(3, 2);
        await f.AnswerAll(test.AttemptId, correct: 10);
        var result = await f.Finish(test.AttemptId);
        Assert.True(result.TooFast);
        Assert.Equal(0, result.EarnedCoins);
        Assert.Equal(0, f.Dolphins[0].CoinBalance);
    }

    [Fact]
    public async Task Answer_CannotBeChangedOnceGiven()
    {
        var f = new Fixture();
        var test = await f.StartTest(1, 2);
        var q = test.Questions[0];
        await f.Answer(test.AttemptId, q.Id, true);
        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Answer(test.AttemptId, q.Id, true));
        Assert.Equal("VOCAB_ALREADY_ANSWERED", error.Code);
    }

    [Fact]
    public async Task Study_CountsActiveMinutesOnly_AndBanksCoinsWithoutDolphin()
    {
        var f = new Fixture();
        var session = await f.StartStudy(4, 1);
        for (var i = 0; i < 12; i++)
        {
            f.Now = f.Now.AddSeconds(15);
            await f.Ping(session.SessionId);
        }
        f.Now = f.Now.AddMinutes(10); // walked away: adds nothing
        var idle = await f.Ping(session.SessionId);
        Assert.Equal(180, idle.ActiveSeconds);
        Assert.Equal(3, idle.RewardedMinutes);
        Assert.Equal(6, idle.PendingCoins);
        Assert.Null(idle.CoinBalance);

        f.Adopt();
        f.Now = f.Now.AddSeconds(10);
        var paid = await f.Ping(session.SessionId);
        Assert.Equal(6, paid.CreditedCoins);
        Assert.Equal(0, paid.PendingCoins);
        Assert.Single(f.Entries, e => e.SourceType == VocabRewards.StudySource && e.Amount == 6);
    }

    [Fact]
    public async Task Overview_ShowsStarsAndTodayStatus()
    {
        var f = new Fixture();
        f.Adopt();
        var test = await f.StartTest(1, 1);
        f.Now = f.Now.AddSeconds(40);
        await f.AnswerAll(test.AttemptId, correct: 10);
        await f.Finish(test.AttemptId);
        var overview = await new GetVocabOverviewQueryHandler(f.Db.Object, f.User.Object, f.Clock.Object).Handle(new(), default);
        Assert.Equal(23, overview.Lists.Count);
        var lesson = overview.Lists[0].Lessons[0];
        Assert.Equal(3, lesson.Stars);
        Assert.True(lesson.DoneToday);
        Assert.Equal(50, overview.CoinsToday);
        Assert.Equal(0, overview.PendingCoins);
        Assert.Equal(50, overview.CoinBalance);
    }

    [Fact]
    public async Task ConcurrentStudyTabs_CannotMultiplyElapsedTimeOrCoins()
    {
        var f = new Fixture();
        f.Adopt();
        var first = await f.StartStudy(1, 1);
        var second = await f.StartStudy(1, 2);
        for (var i = 0; i < 4; i++)
        {
            f.Now = f.Now.AddSeconds(15);
            await f.Ping(first.SessionId);
            await f.Ping(second.SessionId);
        }
        Assert.Equal(60, f.Sessions.Sum(s => s.ActiveSeconds));
        Assert.Equal(1, f.Sessions.Sum(s => s.RewardedMinutes));
        Assert.Equal(2, f.Dolphins[0].CoinBalance);
        Assert.Equal(2, f.Entries.Sum(e => e.Amount));
    }

    private sealed class Fixture
    {
        public DateTime Now = new(2026, 11, 15, 7, 0, 0, DateTimeKind.Utc);
        public readonly Mock<IApplicationDbContext> Db = new();
        public readonly Mock<ICurrentUserService> User = new();
        public readonly Mock<IDateTimeService> Clock = new();
        public readonly List<StudentDolphin> Dolphins = [];
        public readonly List<DolphinCoinEntry> Entries = [];
        public readonly List<VocabStudySession> Sessions = [];
        public readonly List<VocabTestAttempt> Attempts = [];
        public readonly List<VocabWordProgress> Progress = [];

        public Fixture()
        {
            User.SetupGet(u => u.UserId).Returns("7");
            Clock.SetupGet(c => c.UtcNow).Returns(() => Now);
            Db.SetupGet(d => d.StudentDolphins).Returns(() => MockDbSetFactory.Create(Dolphins).Object);
            Db.SetupGet(d => d.DolphinCoinEntries).Returns(() => MockDbSetFactory.Create(Entries).Object);
            Db.SetupGet(d => d.VocabStudySessions).Returns(() => MockDbSetFactory.Create(Sessions).Object);
            Db.SetupGet(d => d.VocabTestAttempts).Returns(() => MockDbSetFactory.Create(Attempts).Object);
            Db.SetupGet(d => d.VocabWordProgress).Returns(() => MockDbSetFactory.Create(Progress).Object);
            Db.Setup(d => d.ExecuteDolphinPondAsync(7, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> op, CancellationToken ct) => op(ct));
            Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }

        public void Adopt() => Dolphins.Add(new() { Id = 1, StudentId = 7, Name = "Phin", Species = "orca",
            WeightGrams = 5000, GrowthLevel = 1, WeightUpdatedOn = new(2026, 11, 15) });

        public Task<Helix.Application.Features.Vocabulary.DTOs.VocabTestDto> StartTest(int list, int lesson) =>
            new StartVocabTestCommandHandler(Db.Object, User.Object, Clock.Object).Handle(new(list, lesson), default);

        public Task<Helix.Application.Features.Vocabulary.DTOs.VocabStudyStateDto> StartStudy(int list, int lesson) =>
            new StartVocabStudyCommandHandler(Db.Object, User.Object, Clock.Object).Handle(new(list, lesson), default);

        public Task<Helix.Application.Features.Vocabulary.DTOs.VocabStudyStateDto> Ping(Guid session) =>
            new PingVocabStudyCommandHandler(Db.Object, User.Object, Clock.Object).Handle(new(session), default);

        public Task<Helix.Application.Features.Vocabulary.DTOs.VocabTestResultDto> Finish(Guid attempt) =>
            new FinishVocabTestCommandHandler(Db.Object, User.Object, Clock.Object).Handle(new(attempt), default);

        /// <summary>Answers using the stored key, which only the server can see.</summary>
        public Task<Helix.Application.Features.Vocabulary.DTOs.VocabAnswerResultDto> Answer(Guid attemptId, int questionId, bool correct)
        {
            var stored = VocabQuestions.Deserialize(Attempts.Single(a => a.Id == attemptId).QuestionsJson).Single(q => q.Id == questionId);
            var handler = new AnswerVocabQuestionCommandHandler(Db.Object, User.Object, Clock.Object);
            return stored.Kind == VocabQuestionKind.Spell
                ? handler.Handle(new(attemptId, questionId, null, correct ? stored.CorrectText : "zzz"), default)
                : handler.Handle(new(attemptId, questionId, correct ? stored.CorrectOption : (stored.CorrectOption + 1) % 4, null), default);
        }

        public async Task AnswerAll(Guid attemptId, int correct)
        {
            for (var id = 1; id <= 10; id++) await Answer(attemptId, id, id <= correct);
        }
    }
}
