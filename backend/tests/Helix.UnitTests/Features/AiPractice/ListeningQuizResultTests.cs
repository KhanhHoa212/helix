using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.ListeningQuizResults;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuiz;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuizResults;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Helix.Infrastructure.Services;
using Helix.UnitTests.TestSupport;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using System.Text;
using System.Text.Json;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class ListeningQuizResultTests
{
    private const string VideoId = "2W85Dwxx218";
    private const long StudentId = 10;

    // The real protector with throw-away keys: tokens open only in this test run.
    private static readonly ListeningAnswerKeyProtector Keys = new(new EphemeralDataProtectionProvider());

    /// <summary>
    /// The answer key a quiz of <paramref name="questionCount"/> multiple-choice questions (answer: option 1) sends to the
    /// browser. Each call is a new quiz, as each start writes one; <paramref name="quizId"/> <c>""</c> makes an older key
    /// written before quizzes had an id.
    /// </summary>
    private static string Token(
        int questionCount = 4, string videoId = VideoId, long? studentId = StudentId, string? quizId = null) =>
        Keys.Protect(new ListeningAnswerKey(videoId, studentId, "B1",
            Enumerable.Range(1, questionCount).Select(i => new ListeningAnswerKeyItem($"q{i}", 1, 4)).ToList(),
            quizId == "" ? null : quizId ?? Guid.NewGuid().ToString("N")));

    private static string TokenFor(params ListeningAnswerKeyItem[] items) =>
        Keys.Protect(new ListeningAnswerKey(VideoId, StudentId, "B1", items, Guid.NewGuid().ToString("N")));

    private static ListeningAnswerKeyItem GapKey(string id, params string[] answers) =>
        new(id, -1, 0, ListeningQuizRules.GapFill, answers);

    private static ListeningAnswerKeyItem DictationKey(string id, string sentence) =>
        new(id, -1, 0, ListeningQuizRules.Dictation, [sentence]);

    private static ListeningAnswerKeyItem OrderKey(string id, params int[] order) =>
        new(id, -1, order.Length, ListeningQuizRules.Order, CorrectOrder: order);

    private static ListeningQuizAnswerInput Typed(string id, string[] first, string[]? second = null) =>
        new(id, First: new(Texts: first), Second: second is null ? null : new(Texts: second));

    private static ListeningQuizAnswerInput Ordered(string id, int[] first, int[]? second = null) =>
        new(id, First: new(Order: first), Second: second is null ? null : new(Order: second));

    private static List<ListeningGrading.GradedAnswer> Stored(ListeningQuizAttempt attempt) =>
        JsonSerializer.Deserialize<List<ListeningGrading.GradedAnswer>>(
            attempt.AnswersJson, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    private sealed class Db
    {
        public List<ListeningQuizAttempt> Attempts { get; } = [];
        public List<StudentListeningVideo> Opened { get; } = [];
        public List<StudentLearningEvidence> Ledger { get; } = [];
        public List<StudentAiMemory> Memories { get; } = [];
        public Mock<IApplicationDbContext> Context { get; } = new();
        /// <summary>False: a database that does not have the quiz id column yet.</summary>
        public bool KeepsQuizIds { get; set; } = true;

        public Db()
        {
            var attemptSet = Attempts.BuildMockDbSet();
            attemptSet.Setup(s => s.Add(It.IsAny<ListeningQuizAttempt>())).Callback<ListeningQuizAttempt>(a =>
            {
                a.Id = Attempts.Count + 100;
                Attempts.Add(a);
            });
            var openedSet = Opened.BuildMockDbSet();
            openedSet.Setup(s => s.Remove(It.IsAny<StudentListeningVideo>())).Callback<StudentListeningVideo>(v => Opened.Remove(v));
            Context.Setup(c => c.StudentListeningVideos).Returns(openedSet.Object);
            Context.Setup(c => c.ListeningQuizAttempts).Returns(attemptSet.Object);
            Context.Setup(c => c.LearningEvidenceLedger).Returns(MockDbSetFactory.Create(Ledger).Object);
            Context.Setup(c => c.StudentAiMemories).Returns(MockDbSetFactory.Create(Memories).Object);
            Context.Setup(c => c.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea>()).Object);
            Context.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
            Context.Setup(c => c.ListeningDictationAttempts).Returns(new List<ListeningDictationAttempt>().BuildMockDbSet().Object);
            Context.Setup(c => c.HasListeningQuizIdSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() => KeepsQuizIds);
            Context.Setup(c => c.InsertListeningQuizAttemptWithoutQuizIdAsync(It.IsAny<ListeningQuizAttempt>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync((ListeningQuizAttempt a, CancellationToken _) =>
                {
                    a.Id = Attempts.Count + 100;
                    Attempts.Add(a);
                    return a.Id;
                });
            Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }
    }

    private static ICurrentUserService User(long id = StudentId)
    {
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns(id.ToString());
        return user.Object;
    }

    private static IDateTimeService Clock()
    {
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 16, 9, 0, 0, DateTimeKind.Utc));
        return clock.Object;
    }

    private static IListeningVideoLibrary Library()
    {
        var library = new Mock<IListeningVideoLibrary>();
        library.Setup(l => l.Find(VideoId))
            .Returns(new ListeningLibraryVideo(VideoId, "Why do we dream?", "TED-Ed", "B2", "Science", "Dreams.", 338));
        return library.Object;
    }

    private static SubmitListeningQuizAttemptCommandHandler Submitter(Db db, long studentId = StudentId) =>
        new(db.Context.Object, User(studentId), Clock(), Keys);

    [Fact]
    public async Task Submit_GradesOnTheServerAndCountsSecondTriesSeparately()
    {
        var db = new Db();

        var result = await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, Token(),
        [
            new("q1", 1, null),   // right first time
            new("q2", 0, 1),      // right after listening again
            new("q3", 0, 2),      // wrong twice
            new("q4", 1, 3)       // right first time; the second choice is ignored
        ]), CancellationToken.None);

        Assert.Equal(4, result.TotalQuestions);
        Assert.Equal(2, result.FirstTryCorrect);
        Assert.Equal(3, result.FinalCorrect);
        var saved = Assert.Single(db.Attempts);
        Assert.Equal(StudentId, saved.StudentId);
        Assert.Equal(2, saved.FirstTryCorrect);
    }

    [Fact]
    public async Task Submit_UnansweredQuestionsCountAsWrong()
    {
        var db = new Db();

        var result = await Submitter(db).Handle(
            new SubmitListeningQuizAttemptCommand(VideoId, Token(), [new("q1", 1, null)]), CancellationToken.None);

        Assert.Equal(4, result.TotalQuestions);
        Assert.Equal(1, result.FinalCorrect);
    }

    [Fact]
    public async Task Submit_ReturnsTheBestScoreAcrossAttempts()
    {
        var db = new Db();
        db.Attempts.Add(new ListeningQuizAttempt { Id = 1, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 4, FirstTryCorrect = 3, FinalCorrect = 4 });
        db.Attempts.Add(new ListeningQuizAttempt { Id = 2, StudentId = 99, VideoId = VideoId, TotalQuestions = 4, FirstTryCorrect = 4, FinalCorrect = 4 });

        var result = await Submitter(db).Handle(
            new SubmitListeningQuizAttemptCommand(VideoId, Token(), [new("q1", 1, null)]), CancellationToken.None);

        Assert.Equal(3, result.BestFirstTryCorrect); // another student's 4 does not count
        Assert.Equal(4, result.BestTotalQuestions);
        Assert.Equal(2, result.Attempts);
    }

    [Fact]
    public async Task Submit_WithoutTheQuizIdColumn_SavesTheQuizAsBeforeQuizzesHadAnId()
    {
        // A shared database waiting for the AddListeningQuizAttemptQuizId upgrade: the quiz is still saved and scored.
        var db = new Db { KeepsQuizIds = false };
        db.Attempts.Add(new ListeningQuizAttempt { Id = 1, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 4, FirstTryCorrect = 2, FinalCorrect = 4 });

        var result = await Submitter(db).Handle(
            new SubmitListeningQuizAttemptCommand(VideoId, Token(), [new("q1", 1, null)]), CancellationToken.None);

        var saved = Assert.Single(db.Attempts, a => a.Id != 1);
        Assert.Null(saved.QuizId);
        Assert.Equal(2, result.Attempts);
        // The attempt goes in without the column; only its ledger row is saved through EF.
        db.Context.Verify(c => c.InsertListeningQuizAttemptWithoutQuizIdAsync(It.IsAny<ListeningQuizAttempt>(), It.IsAny<CancellationToken>()),
            Times.Once);
        Assert.Single(db.Ledger);
    }

    [Fact]
    public async Task Submit_TheBestIsPickedByShare_AndKeepsItsOwnTotal()
    {
        // Every quiz has its own number of questions: 7 of 8 earlier, now all 3 of 3.
        var db = new Db();
        db.Attempts.Add(new ListeningQuizAttempt { Id = 1, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 8, FirstTryCorrect = 7, FinalCorrect = 8 });

        var result = await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, Token(3),
            [new("q1", 1, null), new("q2", 1, null), new("q3", 1, null)]), CancellationToken.None);

        Assert.Equal((3, 3), (result.BestFirstTryCorrect, result.BestTotalQuestions));
    }

    [Fact]
    public async Task Submit_AWorseShareOnALongerQuiz_DoesNotBecomeTheBest()
    {
        // 3 of 3 earlier, now 2 of 8: the best stays "3/3", never "3/8" or "2/8".
        var db = new Db();
        db.Attempts.Add(new ListeningQuizAttempt { Id = 1, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 3, FirstTryCorrect = 3, FinalCorrect = 3 });

        var result = await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, Token(8),
            [new("q1", 1, null), new("q2", 1, null)]), CancellationToken.None);

        Assert.Equal((2, 8), (result.FirstTryCorrect, result.TotalQuestions));
        Assert.Equal((3, 3), (result.BestFirstTryCorrect, result.BestTotalQuestions));
    }

    [Fact]
    public async Task Submit_AnOlderTrueFalseKey_HasNoSecondTry()
    {
        // With two options the one left after a wrong first answer is the answer, so it cannot count as right.
        var db = new Db();
        var token = TokenFor(new ListeningAnswerKeyItem("q1", 1, 2), new ListeningAnswerKeyItem("q2", 0, 2));

        var result = await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token,
            [new("q1", 0, 1), new("q2", 0, null)]), CancellationToken.None);

        Assert.Equal(1, result.FirstTryCorrect);
        Assert.Equal(1, result.FinalCorrect);
        Assert.All(Stored(Assert.Single(db.Attempts)), g => Assert.Null(g.Second));
    }

    [Fact]
    public async Task Submit_GapFill_IsGradedOnTheWordsNotOnHowTheyAreWritten()
    {
        var db = new Db();
        var token = TokenFor(GapKey("q1", "Egyptians", "dream"), GapKey("q2", "remember"), GapKey("q3", "thirteen"),
            GapKey("q4", "dream"), GapKey("q5", "answers"));

        var result = await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token,
        [
            Typed("q1", [" egyptians ", "Dream"]),  // capitals and spaces do not matter
            Typed("q2", ["remeber"]),               // one slipped letter in a long word
            Typed("q3", ["thirty"], ["13"]),        // another number is wrong; the right one in figures is right
            Typed("q4", ["dream", "book"]),         // more words than gaps does not answer it
            Typed("q5", ["answer"])                 // the final s is part of what was heard
        ]), CancellationToken.None);

        Assert.Equal(2, result.FirstTryCorrect);
        Assert.Equal(3, result.FinalCorrect);
        var stored = Stored(Assert.Single(db.Attempts));
        Assert.Equal(["egyptians", "Dream"], stored[0].First!.Texts);
        Assert.Equal(ListeningQuizRules.GapFill, stored[0].Kind);
        Assert.Null(stored[3].First);
    }

    [Fact]
    public async Task Submit_Dictation_AllowsOneMistakeInSixWords()
    {
        const string sentence = "We still do not have any definite answers."; // 8 words: one mistake allowed
        var db = new Db();
        var token = TokenFor(DictationKey("q1", sentence), DictationKey("q2", sentence), DictationKey("q3", sentence),
            DictationKey("q4", sentence));

        var result = await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token,
        [
            Typed("q1", ["We still don't have any definite answers"]),   // a contraction is the same words
            Typed("q2", ["we still do not have the definite answers"]),  // one word wrong
            Typed("q3", ["we still have any definite answers"]),         // two words missing
            Typed("q4", ["   "])                                         // nothing typed
        ]), CancellationToken.None);

        Assert.Equal(2, result.FirstTryCorrect);
        Assert.Equal(2, result.FinalCorrect);
    }

    [Fact]
    public async Task Submit_Order_IsRightOnlyInTheSpokenOrder()
    {
        var db = new Db();
        var token = TokenFor(OrderKey("q1", 2, 0, 1), OrderKey("q2", 2, 0, 1), OrderKey("q3", 2, 0, 1));

        var result = await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token,
        [
            Ordered("q1", [2, 0, 1]),
            Ordered("q2", [0, 1, 2], [2, 0, 1]),  // fixed after listening again
            Ordered("q3", [2, 2, 1], [2, 0, 1])   // not an order of the three items: unanswered, so no second try
        ]), CancellationToken.None);

        Assert.Equal(1, result.FirstTryCorrect);
        Assert.Equal(2, result.FinalCorrect);
    }

    [Fact]
    public async Task Submit_TheSameAnswerSentAgain_IsNotASecondTry()
    {
        var db = new Db();
        var token = TokenFor(GapKey("q1", "dream"), OrderKey("q2", 2, 0, 1), DictationKey("q3", "We still do not know."));

        var result = await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token,
        [
            Typed("q1", ["drum"], ["Drum."]),
            Ordered("q2", [0, 1, 2], [0, 1, 2]),
            Typed("q3", ["we still do not go"], ["We still do NOT go!"])
        ]), CancellationToken.None);

        Assert.Equal(0, result.FinalCorrect);
        Assert.All(Stored(Assert.Single(db.Attempts)), g => Assert.Null(g.Second));
    }

    [Fact]
    public async Task Submit_WordChoice_IsGradedLikeMultipleChoice()
    {
        var db = new Db();
        var token = TokenFor(
            new ListeningAnswerKeyItem("q1", 2, 4, ListeningQuizRules.WordChoice),
            new ListeningAnswerKeyItem("q2", 2, 4, ListeningQuizRules.WordChoice));

        var result = await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token,
        [
            new("q1", First: new(Choice: 2)),
            new("q2", First: new(Choice: 0), Second: new(Choice: 2))
        ]), CancellationToken.None);

        Assert.Equal(1, result.FirstTryCorrect);
        Assert.Equal(2, result.FinalCorrect);
    }

    [Fact]
    public void Submit_RejectsTriesOfTheWrongShape()
    {
        var validator = new SubmitListeningQuizAttemptCommandValidator();
        bool Valid(ListeningQuizAnswerInput answer) =>
            validator.Validate(new SubmitListeningQuizAttemptCommand(VideoId, "token", [answer])).IsValid;

        Assert.True(Valid(Typed("q1", ["dream"])));
        Assert.True(Valid(Ordered("q1", [2, 0, 1])));
        Assert.True(Valid(new("q1", First: new(Choice: 3))));
        Assert.False(Valid(new("q1")));                               // no first try at all
        Assert.False(Valid(new("q1", First: new(Choice: 4))));
        Assert.False(Valid(Typed("q1", ["a", "b", "c"])));            // more gaps than any question has
        Assert.False(Valid(Typed("q1", [new string('a', 301)])));
        Assert.False(Valid(Ordered("q1", [0, 1, 2, 3, 0])));
        Assert.False(Valid(Ordered("q1", [0, 5, 1])));
    }

    [Fact]
    public async Task Submit_ASecondTryCountsOnlyAfterAWrongFirstOneOnAnotherOption()
    {
        var db = new Db();
        var token = TokenFor(
            new ListeningAnswerKeyItem("q1", 1, 4),
            new ListeningAnswerKeyItem("q2", 1, 4),
            new ListeningAnswerKeyItem("q3", 1, 2),
            new ListeningAnswerKeyItem("q4", 1, 4));

        var result = await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token,
        [
            new("q1", 0, 0),   // the same wrong option twice: no second try
            new("q2", 0, 1),   // right after listening again
            new("q3", 3, 1),   // a true/false question has no option 3: unanswered, so no second try either
            new("q4", 1, 1)    // right first time
        ]), CancellationToken.None);

        Assert.Equal(1, result.FirstTryCorrect);
        Assert.Equal(2, result.FinalCorrect);
    }

    [Fact]
    public async Task Submit_TheSameQuizTwice_IsSavedOnce_AndReturnsTheFirstResult()
    {
        var db = new Db();
        var token = Token();
        var first = await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token,
            [new("q1", 0, 1), new("q2", 1, null)]), CancellationToken.None);

        // The same questions answered again, now knowing every answer: neither the best score nor the attempts move.
        var again = await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token,
            [new("q1", 1, null), new("q2", 1, null), new("q3", 1, null), new("q4", 1, null)]), CancellationToken.None);

        Assert.Single(db.Attempts);
        Assert.Equal(first, again);
        Assert.Equal(1, again.FirstTryCorrect);
        Assert.Equal(1, again.Attempts);
    }

    [Fact]
    public async Task Submit_TwoSubmitsOfOneQuizAtOnce_ReturnTheOneTheDatabaseKept()
    {
        var db = new Db();
        // The unique index refused this row: the other request saved the same quiz a moment earlier.
        db.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateException("duplicate key value violates unique constraint"));

        var result = await Submitter(db).Handle(
            new SubmitListeningQuizAttemptCommand(VideoId, Token(), [new("q1", 1, null)]), CancellationToken.None);

        Assert.Equal(1, result.FirstTryCorrect);
        Assert.Equal(1, result.Attempts);
    }

    [Fact]
    public async Task Submit_AKeyWrittenBeforeQuizzesHadAnId_IsStillGraded()
    {
        var db = new Db();
        var token = Token(quizId: "");

        await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token, [new("q1", 1, null)]), CancellationToken.None);
        await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token, [new("q1", 1, null)]), CancellationToken.None);

        Assert.Equal(2, db.Attempts.Count);
        Assert.All(db.Attempts, a => Assert.Null(a.QuizId));
    }

    [Fact]
    public void Scores_BestIsTheHighestShare_ThenTheLongerQuiz()
    {
        Assert.Equal(new ListeningScore(3, 3),
            ListeningScores.Best([new(7, 8), new(3, 3), new(2, 8)]));
        Assert.Equal(new ListeningScore(4, 4), ListeningScores.Best([new(2, 2), new(4, 4)]));
        Assert.Equal(new ListeningScore(0, 5), ListeningScores.Best([new(0, 0), new(0, 5)]));
        Assert.Null(ListeningScores.Best([]));
    }

    [Fact]
    public async Task Submit_AChangedOrForeignToken_IsRefusedAndNothingIsSaved()
    {
        var db = new Db();
        var token = Token();

        await Assert.ThrowsAsync<NotFoundException>(() => Submitter(db).Handle(
            new SubmitListeningQuizAttemptCommand(VideoId, token[..^4] + "AAAA", [new("q1", 1, null)]), CancellationToken.None));
        await Assert.ThrowsAsync<NotFoundException>(() => Submitter(db, studentId: 99).Handle(
            new SubmitListeningQuizAttemptCommand(VideoId, token, [new("q1", 1, null)]), CancellationToken.None));
        await Assert.ThrowsAsync<NotFoundException>(() => Submitter(db).Handle(
            new SubmitListeningQuizAttemptCommand("aaaaaaaaaaa", token, [new("q1", 1, null)]), CancellationToken.None));
        Assert.Empty(db.Attempts);
        Assert.Empty(db.Ledger);
    }

    // The ledger hears the first-try score: a second try was helped by the first. The skill state is rebuilt from it.
    [Fact]
    public async Task Submit_WritesTheFirstTryScoreToTheLedgerAsListening()
    {
        var db = new Db();

        await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, Token(),
            [new("q1", 1, null), new("q2", 0, 1), new("q3", 0, 2), new("q4", 1, null)]), CancellationToken.None);

        var row = Assert.Single(db.Ledger);
        Assert.Equal((EvidenceSources.ListeningQuiz, CompanionSkills.Listening, StudentId), (row.Source, row.Skill, row.StudentId));
        Assert.Equal(("Provisional", 0.5m, 0.4m), (row.Finality, row.ScoreRatio!.Value, row.Weight));
        Assert.Equal(row.SourceRef, row.IdempotencyKey);
        Assert.StartsWith("listening-quiz:", row.SourceRef);
        Assert.Contains(VideoId, row.DetailJson);
        Assert.Equal(Assert.Single(db.Attempts).CreatedAt, row.OccurredAt);
        Assert.Contains("\"ledgerRows\":1", Assert.Single(db.Memories).SkillMasteryJson);
    }

    // A quiz is saved once: sending it again returns the first result, with no second attempt and no second ledger row.
    [Fact]
    public async Task Submit_TheSameQuizSentTwice_IsSavedOnceWithOneLedgerRow()
    {
        var db = new Db();
        var token = Token();

        await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token, [new("q1", 0, null)]), CancellationToken.None);
        await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token,
            [new("q1", 1, null), new("q2", 1, null), new("q3", 1, null), new("q4", 1, null)]), CancellationToken.None);

        Assert.Single(db.Attempts);
        Assert.Equal(0m, Assert.Single(db.Ledger).ScoreRatio);
    }

    [Fact]
    public async Task Submit_ANewQuizOnTheSameVideo_IsNewEvidence()
    {
        var db = new Db();

        await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, Token(), [new("q1", 1, null)]), CancellationToken.None);
        await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, Token(), [new("q1", 1, null)]), CancellationToken.None);

        Assert.Equal(2, db.Ledger.Select(row => row.IdempotencyKey).Distinct().Count());
    }

    [Fact]
    public async Task Submit_AQuizTooShortToScore_OnlyShowsTheStudentPractised()
    {
        var db = new Db();

        await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, Token(questionCount: 2), [new("q1", 1, null)]),
            CancellationToken.None);

        var row = Assert.Single(db.Ledger);
        Assert.Equal(("Engagement", (decimal?)null, 0m), (row.Finality, row.ScoreRatio, row.Weight));
    }

    [Fact]
    public void Submit_RejectsChoicesOutsideTheOptionsAndAMissingToken()
    {
        var validator = new SubmitListeningQuizAttemptCommandValidator();

        Assert.False(validator.Validate(new SubmitListeningQuizAttemptCommand(VideoId, Token(), [new("q1", 7, null)])).IsValid);
        Assert.False(validator.Validate(new SubmitListeningQuizAttemptCommand(VideoId, "", [new("q1", 1, null)])).IsValid);
    }

    [Fact]
    public void AnswerKey_CannotBeReadFromTheToken()
    {
        var token = Token();

        // Random ciphertext can contain a short base64 substring such as "q1" by chance.
        // Inspect decoded bytes for complete plaintext fields instead, also detecting a merely encoded key.
        var bytes = Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(token));
        Assert.DoesNotContain("\"correctIndex\":", bytes, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("\"questionId\":\"q1\"", bytes);
        Assert.Equal(4, Keys.Unprotect(token)!.Answers.Count);
        Assert.Null(Keys.Unprotect("not-a-token"));
    }

    [Fact]
    public async Task Results_ShowsTheStudentsOwnBestPerVideo()
    {
        var db = new Db();
        var at = new DateTimeOffset(2026, 11, 16, 9, 0, 0, TimeSpan.Zero);
        db.Attempts.AddRange(
        [
            new() { Id = 1, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 5, FirstTryCorrect = 2, FinalCorrect = 4, CreatedAt = at },
            new() { Id = 2, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 5, FirstTryCorrect = 4, FinalCorrect = 5, CreatedAt = at.AddDays(1) },
            new() { Id = 3, StudentId = 99, VideoId = VideoId, TotalQuestions = 5, FirstTryCorrect = 5, FinalCorrect = 5, CreatedAt = at }
        ]);

        var results = await new GetListeningQuizResultsQueryHandler(db.Context.Object, User(), Library())
            .Handle(new GetListeningQuizResultsQuery(), CancellationToken.None);

        var row = Assert.Single(results);
        Assert.Equal(2, row.Attempts);
        Assert.Equal(4, row.BestFirstTryCorrect);
        Assert.Equal(at.AddDays(1), row.LastAttemptAt);
        Assert.Equal(at.AddDays(1), row.LastOpenedAt);
    }

    [Fact]
    public async Task Results_TheBestScoreAndItsTotalComeFromTheSameAttempt()
    {
        var db = new Db();
        var at = new DateTimeOffset(2026, 11, 16, 9, 0, 0, TimeSpan.Zero);
        db.Attempts.AddRange(
        [
            new() { Id = 1, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 3, FirstTryCorrect = 3, FinalCorrect = 3, CreatedAt = at },
            new() { Id = 2, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 8, FirstTryCorrect = 2, FinalCorrect = 5, CreatedAt = at.AddDays(1) }
        ]);

        var results = await new GetListeningQuizResultsQueryHandler(db.Context.Object, User(), Library())
            .Handle(new GetListeningQuizResultsQuery(), CancellationToken.None);

        var row = Assert.Single(results);
        Assert.Equal((3, 3), (row.BestFirstTryCorrect, row.TotalQuestions)); // not "3/8"
    }

    [Fact]
    public async Task Results_ListAVideoThatWasOpenedButNotFinished_WithNoScore()
    {
        var db = new Db();
        var at = new DateTimeOffset(2026, 11, 16, 9, 0, 0, TimeSpan.Zero);
        db.Opened.AddRange(
        [
            new() { Id = 1, StudentId = StudentId, VideoId = VideoId, LastOpenedAt = at },
            new() { Id = 2, StudentId = 99, VideoId = "bbbbbbbbbbb", LastOpenedAt = at } // someone else's
        ]);

        var results = await new GetListeningQuizResultsQueryHandler(db.Context.Object, User(), Library())
            .Handle(new GetListeningQuizResultsQuery(), CancellationToken.None);

        var row = Assert.Single(results);
        Assert.Equal(VideoId, row.VideoId);
        Assert.Equal(0, row.Attempts);
        Assert.Null(row.LastAttemptAt);
        Assert.Equal(at, row.LastOpenedAt);
        Assert.Equal("Why do we dream?", row.Title);
    }

    [Fact]
    public async Task Results_MergeOpensWithAttempts_NewestVisitFirst()
    {
        var db = new Db();
        var at = new DateTimeOffset(2026, 11, 16, 9, 0, 0, TimeSpan.Zero);
        db.Attempts.Add(new() { Id = 1, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 5, FirstTryCorrect = 3, FinalCorrect = 4, CreatedAt = at });
        // Opened again after finishing, and another video opened in between.
        db.Opened.Add(new() { Id = 1, StudentId = StudentId, VideoId = VideoId, LastOpenedAt = at.AddHours(5) });
        db.Opened.Add(new() { Id = 2, StudentId = StudentId, VideoId = "aaaaaaaaaaa", LastOpenedAt = at.AddHours(2) });

        var results = await new GetListeningQuizResultsQueryHandler(db.Context.Object, User(), Library())
            .Handle(new GetListeningQuizResultsQuery(), CancellationToken.None);

        Assert.Equal([VideoId, "aaaaaaaaaaa"], results.Select(r => r.VideoId));
        Assert.Equal(1, results[0].Attempts);
        Assert.Equal(at, results[0].LastAttemptAt);
        Assert.Equal(at.AddHours(5), results[0].LastOpenedAt);
    }

    [Fact]
    public async Task Results_TakeTitlesFromTheLibrary_AndKeepAVideoThatLeftIt()
    {
        var db = new Db();
        var at = new DateTimeOffset(2026, 11, 16, 9, 0, 0, TimeSpan.Zero);
        db.Attempts.AddRange(
        [
            new() { Id = 1, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 5, FirstTryCorrect = 3, FinalCorrect = 4, CreatedAt = at },
            // A video practised before it left the library keeps its row, with an empty title.
            new() { Id = 2, StudentId = StudentId, VideoId = "aaaaaaaaaaa", TotalQuestions = 4, FirstTryCorrect = 1, FinalCorrect = 2, CreatedAt = at.AddHours(2) }
        ]);

        var results = await new GetListeningQuizResultsQueryHandler(db.Context.Object, User(), Library())
            .Handle(new GetListeningQuizResultsQuery(), CancellationToken.None);

        Assert.Equal(["aaaaaaaaaaa", VideoId], results.Select(r => r.VideoId));
        Assert.Equal(string.Empty, results[0].Title);
        Assert.Equal("Why do we dream?", results[1].Title);
        Assert.Equal("TED-Ed", results[1].ChannelTitle);
    }

    [Fact]
    public async Task Forget_RemovesAnUnfinishedVideoFromTheList()
    {
        var db = new Db();
        db.Opened.Add(new() { Id = 1, StudentId = StudentId, VideoId = VideoId });
        db.Opened.Add(new() { Id = 2, StudentId = 99, VideoId = VideoId });

        await new ForgetListeningVideoCommandHandler(db.Context.Object, User())
            .Handle(new ForgetListeningVideoCommand(VideoId), CancellationToken.None);

        Assert.Equal(99, Assert.Single(db.Opened).StudentId);
    }

    [Fact]
    public async Task Forget_KeepsAFinishedVideo_BecauseItsResultsAreTheStudentsHistory()
    {
        var db = new Db();
        db.Opened.Add(new() { Id = 1, StudentId = StudentId, VideoId = VideoId });
        db.Attempts.Add(new() { Id = 1, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 5, FirstTryCorrect = 3, FinalCorrect = 4 });

        await new ForgetListeningVideoCommandHandler(db.Context.Object, User())
            .Handle(new ForgetListeningVideoCommand(VideoId), CancellationToken.None);

        Assert.Single(db.Opened);
    }

    [Fact]
    public async Task Forget_AVideoThatIsNotInTheList_DoesNothing()
    {
        var db = new Db();

        await new ForgetListeningVideoCommandHandler(db.Context.Object, User())
            .Handle(new ForgetListeningVideoCommand(VideoId), CancellationToken.None);

        Assert.Empty(db.Opened);
    }
}
