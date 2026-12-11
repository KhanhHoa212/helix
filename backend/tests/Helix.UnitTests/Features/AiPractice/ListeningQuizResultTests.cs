using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.ListeningQuizResults;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuizResults;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Helix.Infrastructure.Services;
using Helix.UnitTests.TestSupport;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.WebUtilities;
using System.Text;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class ListeningQuizResultTests
{
    private const string VideoId = "2W85Dwxx218";
    private const long StudentId = 10;

    // The real protector with throw-away keys: tokens open only in this test run.
    private static readonly ListeningAnswerKeyProtector Keys = new(new EphemeralDataProtectionProvider());

    /// <summary>The answer key a quiz of <paramref name="questionCount"/> questions sends to the browser.</summary>
    private static string Token(int questionCount = 4, string videoId = VideoId, long? studentId = StudentId) =>
        Keys.Protect(new ListeningAnswerKey(videoId, studentId, "B1",
            Enumerable.Range(1, questionCount).Select(i => new ListeningAnswerKeyItem($"q{i}", 1)).ToList()));

    private sealed class Db
    {
        public List<ListeningQuizAttempt> Attempts { get; } = [];
        public List<StudentListeningVideo> Opened { get; } = [];
        public List<StudentLearningEvidence> Ledger { get; } = [];
        public List<StudentAiMemory> Memories { get; } = [];
        public Mock<IApplicationDbContext> Context { get; } = new();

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
        Assert.Equal(2, result.Attempts);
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

    // Its answers are known after the first send: the same quiz again is a new attempt on the video, not new evidence.
    [Fact]
    public async Task Submit_TheSameQuizSentTwice_AddsAnAttemptButNoSecondLedgerRow()
    {
        var db = new Db();
        var token = Token();

        await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token, [new("q1", 0, null)]), CancellationToken.None);
        await Submitter(db).Handle(new SubmitListeningQuizAttemptCommand(VideoId, token,
            [new("q1", 1, null), new("q2", 1, null), new("q3", 1, null), new("q4", 1, null)]), CancellationToken.None);

        Assert.Equal(2, db.Attempts.Count);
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
