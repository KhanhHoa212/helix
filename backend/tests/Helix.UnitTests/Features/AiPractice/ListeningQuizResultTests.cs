using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.ListeningQuizResults;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuizResults;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class ListeningQuizResultTests
{
    private const string VideoId = "2W85Dwxx218";
    private const long StudentId = 10;

    private static ListeningQuizQuestionDto Question(string id, int correct) =>
        new(id, "multiple_choice", $"Question {id}?", ["A", "B", "C", "D"], correct, "Vì...", "Evidence.", 10, 15);

    private static ListeningQuiz Quiz(int questionCount = 4) => new()
    {
        Id = 7,
        VideoId = VideoId,
        Title = "Why do we dream?",
        ChannelTitle = "TED-Ed",
        QuestionsJson = JsonSerializer.Serialize(
            Enumerable.Range(1, questionCount).Select(i => Question($"q{i}", correct: 1)).ToList(),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)),
        CreatedAt = DateTimeOffset.UnixEpoch
    };

    private sealed class Db
    {
        public List<ListeningQuiz> Quizzes { get; } = [];
        public List<ListeningQuizAttempt> Attempts { get; } = [];
        public List<ListeningQuestionReport> Reports { get; } = [];
        public List<StudentListeningVideo> Opened { get; } = [];
        public Mock<IApplicationDbContext> Context { get; } = new();

        public Db(params ListeningQuiz[] quizzes)
        {
            Quizzes.AddRange(quizzes);
            var quizSet = Quizzes.BuildMockDbSet();
            quizSet.Setup(s => s.Remove(It.IsAny<ListeningQuiz>())).Callback<ListeningQuiz>(q =>
            {
                Quizzes.Remove(q);
                Reports.RemoveAll(r => r.QuizId == q.Id); // the database cascades
            });
            var attemptSet = Attempts.BuildMockDbSet();
            attemptSet.Setup(s => s.Add(It.IsAny<ListeningQuizAttempt>())).Callback<ListeningQuizAttempt>(a =>
            {
                a.Id = Attempts.Count + 100;
                Attempts.Add(a);
            });
            var reportSet = Reports.BuildMockDbSet();
            reportSet.Setup(s => s.Add(It.IsAny<ListeningQuestionReport>())).Callback<ListeningQuestionReport>(Reports.Add);

            var openedSet = Opened.BuildMockDbSet();
            openedSet.Setup(s => s.Remove(It.IsAny<StudentListeningVideo>())).Callback<StudentListeningVideo>(v => Opened.Remove(v));
            Context.Setup(c => c.StudentListeningVideos).Returns(openedSet.Object);
            Context.Setup(c => c.ListeningQuizzes).Returns(quizSet.Object);
            Context.Setup(c => c.ListeningQuizAttempts).Returns(attemptSet.Object);
            Context.Setup(c => c.ListeningQuestionReports).Returns(reportSet.Object);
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

    [Fact]
    public async Task Submit_GradesOnTheServerAndCountsSecondTriesSeparately()
    {
        var db = new Db(Quiz());
        var handler = new SubmitListeningQuizAttemptCommandHandler(db.Context.Object, User(), Clock());

        var result = await handler.Handle(new SubmitListeningQuizAttemptCommand(VideoId,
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
        var db = new Db(Quiz());
        var handler = new SubmitListeningQuizAttemptCommandHandler(db.Context.Object, User(), Clock());

        var result = await handler.Handle(
            new SubmitListeningQuizAttemptCommand(VideoId, [new("q1", 1, null)]), CancellationToken.None);

        Assert.Equal(4, result.TotalQuestions);
        Assert.Equal(1, result.FinalCorrect);
    }

    [Fact]
    public async Task Submit_ReturnsTheBestScoreAcrossAttempts()
    {
        var db = new Db(Quiz());
        db.Attempts.Add(new ListeningQuizAttempt { Id = 1, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 4, FirstTryCorrect = 3, FinalCorrect = 4 });
        db.Attempts.Add(new ListeningQuizAttempt { Id = 2, StudentId = 99, VideoId = VideoId, TotalQuestions = 4, FirstTryCorrect = 4, FinalCorrect = 4 });
        var handler = new SubmitListeningQuizAttemptCommandHandler(db.Context.Object, User(), Clock());

        var result = await handler.Handle(
            new SubmitListeningQuizAttemptCommand(VideoId, [new("q1", 1, null)]), CancellationToken.None);

        Assert.Equal(3, result.BestFirstTryCorrect); // another student's 4 does not count
        Assert.Equal(2, result.Attempts);
    }

    [Fact]
    public async Task Submit_WithoutASavedQuiz_IsNotFound()
    {
        var db = new Db();
        var handler = new SubmitListeningQuizAttemptCommandHandler(db.Context.Object, User(), Clock());

        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(
            new SubmitListeningQuizAttemptCommand(VideoId, [new("q1", 1, null)]), CancellationToken.None));
    }

    [Fact]
    public void Submit_RejectsChoicesOutsideTheOptions()
    {
        var result = new SubmitListeningQuizAttemptCommandValidator()
            .Validate(new SubmitListeningQuizAttemptCommand(VideoId, [new("q1", 7, null)]));

        Assert.False(result.IsValid);
    }

    private static ReportListeningQuestionCommandHandler Reporter(Db db, long studentId) =>
        new(db.Context.Object, User(studentId), Clock());

    [Fact]
    public async Task Report_OneStudentCannotHideAQuestionAlone()
    {
        var db = new Db(Quiz());
        var command = new ReportListeningQuestionCommand(VideoId, "q2", "wrong_answer");

        await Reporter(db, 1).Handle(command, CancellationToken.None);
        var again = await Reporter(db, 1).Handle(command, CancellationToken.None);

        Assert.False(again.Hidden);
        Assert.Single(db.Reports);
    }

    [Fact]
    public async Task Report_ThreeStudentsHideTheQuestion()
    {
        var db = new Db(Quiz());
        var command = new ReportListeningQuestionCommand(VideoId, "q2", "not_in_video");

        await Reporter(db, 1).Handle(command, CancellationToken.None);
        await Reporter(db, 2).Handle(command, CancellationToken.None);
        var third = await Reporter(db, 3).Handle(command, CancellationToken.None);

        Assert.True(third.Hidden);
        Assert.Single(db.Quizzes); // 3 good questions are still left
    }

    [Fact]
    public async Task Report_WhenTooFewQuestionsAreLeft_TheQuizIsWrittenAgainNextTime()
    {
        var db = new Db(Quiz(questionCount: 3));
        var command = new ReportListeningQuestionCommand(VideoId, "q1", "unclear");

        for (var student = 1; student <= ListeningQuizRulesThreshold; student++)
            await Reporter(db, student).Handle(command, CancellationToken.None);

        Assert.Empty(db.Quizzes);
        Assert.Empty(db.Reports);
    }

    private const int ListeningQuizRulesThreshold =
        Helix.Application.Features.AiPractice.Queries.GetListeningQuiz.ListeningQuizRules.ReportsToHide;

    [Fact]
    public async Task Report_UnknownQuestion_IsNotFound()
    {
        var db = new Db(Quiz());

        await Assert.ThrowsAsync<NotFoundException>(() => Reporter(db, 1).Handle(
            new ReportListeningQuestionCommand(VideoId, "q99", "unclear"), CancellationToken.None));
    }

    [Theory]
    [InlineData("rude")]
    [InlineData("")]
    public void Report_OnlyAcceptsKnownReasons(string reason)
    {
        var result = new ReportListeningQuestionCommandValidator()
            .Validate(new ReportListeningQuestionCommand(VideoId, "q1", reason));

        Assert.False(result.IsValid);
    }

    [Fact]
    public async Task Results_ShowsTheStudentsOwnBestPerVideo()
    {
        var db = new Db(Quiz());
        var at = new DateTimeOffset(2026, 11, 16, 9, 0, 0, TimeSpan.Zero);
        db.Attempts.AddRange(
        [
            new() { Id = 1, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 5, FirstTryCorrect = 2, FinalCorrect = 4, CreatedAt = at },
            new() { Id = 2, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 5, FirstTryCorrect = 4, FinalCorrect = 5, CreatedAt = at.AddDays(1) },
            new() { Id = 3, StudentId = 99, VideoId = VideoId, TotalQuestions = 5, FirstTryCorrect = 5, FinalCorrect = 5, CreatedAt = at }
        ]);

        var results = await new GetListeningQuizResultsQueryHandler(db.Context.Object, User())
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
        var db = new Db(Quiz());
        var at = new DateTimeOffset(2026, 11, 16, 9, 0, 0, TimeSpan.Zero);
        db.Opened.AddRange(
        [
            new() { Id = 1, StudentId = StudentId, VideoId = VideoId, LastOpenedAt = at },
            new() { Id = 2, StudentId = 99, VideoId = "bbbbbbbbbbb", LastOpenedAt = at } // someone else's
        ]);

        var results = await new GetListeningQuizResultsQueryHandler(db.Context.Object, User())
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
        var db = new Db(Quiz());
        var at = new DateTimeOffset(2026, 11, 16, 9, 0, 0, TimeSpan.Zero);
        db.Attempts.Add(new() { Id = 1, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 5, FirstTryCorrect = 3, FinalCorrect = 4, CreatedAt = at });
        // Opened again after finishing, and another video opened in between.
        db.Opened.Add(new() { Id = 1, StudentId = StudentId, VideoId = VideoId, LastOpenedAt = at.AddHours(5) });
        db.Opened.Add(new() { Id = 2, StudentId = StudentId, VideoId = "aaaaaaaaaaa", LastOpenedAt = at.AddHours(2) });

        var results = await new GetListeningQuizResultsQueryHandler(db.Context.Object, User())
            .Handle(new GetListeningQuizResultsQuery(), CancellationToken.None);

        Assert.Equal([VideoId, "aaaaaaaaaaa"], results.Select(r => r.VideoId));
        Assert.Equal(1, results[0].Attempts);
        Assert.Equal(at, results[0].LastAttemptAt);
        Assert.Equal(at.AddHours(5), results[0].LastOpenedAt);
    }

    [Fact]
    public async Task Forget_RemovesAnUnfinishedVideoFromTheList()
    {
        var db = new Db(Quiz());
        db.Opened.Add(new() { Id = 1, StudentId = StudentId, VideoId = VideoId });
        db.Opened.Add(new() { Id = 2, StudentId = 99, VideoId = VideoId });

        await new ForgetListeningVideoCommandHandler(db.Context.Object, User())
            .Handle(new ForgetListeningVideoCommand(VideoId), CancellationToken.None);

        Assert.Equal(99, Assert.Single(db.Opened).StudentId);
    }

    [Fact]
    public async Task Forget_KeepsAFinishedVideo_BecauseItsResultsAreTheStudentsHistory()
    {
        var db = new Db(Quiz());
        db.Opened.Add(new() { Id = 1, StudentId = StudentId, VideoId = VideoId });
        db.Attempts.Add(new() { Id = 1, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 5, FirstTryCorrect = 3, FinalCorrect = 4 });

        await new ForgetListeningVideoCommandHandler(db.Context.Object, User())
            .Handle(new ForgetListeningVideoCommand(VideoId), CancellationToken.None);

        Assert.Single(db.Opened);
    }

    [Fact]
    public async Task Forget_AVideoThatIsNotInTheList_DoesNothing()
    {
        var db = new Db(Quiz());

        await new ForgetListeningVideoCommandHandler(db.Context.Object, User())
            .Handle(new ForgetListeningVideoCommand(VideoId), CancellationToken.None);

        Assert.Empty(db.Opened);
    }

    [Fact]
    public async Task Results_CarryTheVideoTitleSoAPastedVideoCanBeListed_NewestFirst()
    {
        var db = new Db(Quiz());
        var at = new DateTimeOffset(2026, 11, 16, 9, 0, 0, TimeSpan.Zero);
        db.Attempts.AddRange(
        [
            new() { Id = 1, StudentId = StudentId, VideoId = VideoId, TotalQuestions = 5, FirstTryCorrect = 3, FinalCorrect = 4, CreatedAt = at },
            // A video whose quiz is gone keeps its row, with an empty title.
            new() { Id = 2, StudentId = StudentId, VideoId = "aaaaaaaaaaa", TotalQuestions = 4, FirstTryCorrect = 1, FinalCorrect = 2, CreatedAt = at.AddHours(2) }
        ]);

        var results = await new GetListeningQuizResultsQueryHandler(db.Context.Object, User())
            .Handle(new GetListeningQuizResultsQuery(), CancellationToken.None);

        Assert.Equal(["aaaaaaaaaaa", VideoId], results.Select(r => r.VideoId));
        Assert.Equal(string.Empty, results[0].Title);
        Assert.Equal("Why do we dream?", results[1].Title);
        Assert.Equal("TED-Ed", results[1].ChannelTitle);
    }
}
