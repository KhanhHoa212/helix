using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.ListeningQuizResults;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetListeningDictation;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuiz;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuizResults;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.AiPractice.Queries.GetVideoTranscript;
using Helix.Domain.Entities;
using Helix.Infrastructure.Services;
using MediatR;
using Microsoft.AspNetCore.DataProtection;
using MockQueryable.Moq;
using Moq;
using C = Helix.Application.Features.AiPractice.Common.ListeningDictation.Categories;

namespace Helix.UnitTests.Features.AiPractice;

public class ListeningDictationTests
{
    private const string VideoId = "2W85Dwxx218";
    private const long StudentId = 10;

    // The real protector with throw-away keys: tokens open only in this test run.
    private static readonly ListeningAnswerKeyProtector Keys = new(new EphemeralDataProtectionProvider());

    private static string Status(ListeningDictationSentenceResultDto result, string word) =>
        result.Words.First(w => w.Word == word).Status;

    // ---- Grading word by word ----

    [Fact]
    public void Grade_ExactTypingIsRightWithEveryWordCorrect()
    {
        var result = ListeningDictation.Grade("d1", "I don't think it's thirteen, Neil.", "i dont think its 13 neil");

        Assert.True(result.Correct);
        Assert.Equal(result.TotalWords, result.CorrectWords);
        Assert.All(result.Words, w => Assert.Equal(C.Correct, w.Status));
        Assert.Empty(result.Extra);
    }

    [Fact]
    public void Grade_NamesWhatKindOfListeningWentWrong()
    {
        var result = ListeningDictation.Grade(
            "d1",
            "She watched thirty videos about the ocean yesterday afternoon",
            "she watch thirteen videos about ocean yesterday afternon really");

        Assert.Equal(C.Ending, Status(result, "watched"));
        Assert.Equal(C.Number, Status(result, "30"));
        Assert.Equal(C.FunctionWord, Status(result, "the"));
        // One slipped letter in a long word is let through, as in the quiz.
        Assert.Equal(C.Correct, Status(result, "afternoon"));
        Assert.Equal(["really"], result.Extra);
        Assert.Equal(6, result.CorrectWords);
        Assert.Equal(9, result.TotalWords);
        Assert.False(result.Correct);
    }

    [Fact]
    public void Grade_TellsAMisspellingFromAMissedOrDifferentWord()
    {
        var spelt = ListeningDictation.Grade("d1", "The government announced it today", "the goverment anounced it today");
        Assert.Equal(C.Correct, Status(spelt, "government"));
        Assert.Equal(C.Correct, Status(spelt, "announced"));

        var wrong = ListeningDictation.Grade("d1", "The scientists studied dolphins", "the scientists studied penguins");
        Assert.Equal(C.WrongWord, Status(wrong, "dolphins"));

        var close = ListeningDictation.Grade("d1", "We need more research", "we need more reserch");
        Assert.Equal(C.Correct, Status(close, "research"));
        var far = ListeningDictation.Grade("d1", "We need more research", "we need more resarc");
        Assert.Equal(C.Spelling, Status(far, "research"));

        var missed = ListeningDictation.Grade("d1", "Dolphins sleep with one eye open", "sleep with one eye open");
        Assert.Equal(C.Missed, Status(missed, "dolphins"));
        Assert.True(missed.Correct, "one mistake in six words is allowed");
    }

    [Fact]
    public void Grade_NothingTypedMissesEveryWord()
    {
        var result = ListeningDictation.Grade("d1", "Let's talk about sleep", null);

        Assert.False(result.Correct);
        Assert.Equal(0, result.CorrectWords);
        Assert.All(result.Words, w => Assert.Null(w.Typed));
        Assert.Equal(string.Empty, result.Typed);
    }

    [Fact]
    public void Summarize_CountsMistakesByCategoryMostFirstWithExamples()
    {
        var summary = ListeningDictation.Summarize(
        [
            ListeningDictation.Grade("d1", "He walks to the station", "he walk to station"),
            ListeningDictation.Grade("d2", "They visited the museum and the park", "they visit museum and park too")
        ]);

        Assert.Equal(C.FunctionWord, summary[0].Category);
        Assert.Equal(3, summary[0].Count);
        var ending = Assert.Single(summary, m => m.Category == C.Ending);
        Assert.Equal(2, ending.Count);
        Assert.Contains("walks → walk", ending.Examples);
        Assert.Equal(1, Assert.Single(summary, m => m.Category == "extra").Count);
    }

    // ---- Picking sentences ----

    private static List<TranscriptSentenceDto> Transcript(int count, Func<int, string>? text = null) =>
        Enumerable.Range(1, count)
            .Select(i => new TranscriptSentenceDto(
                $"s{i}",
                text?.Invoke(i) ?? $"Sentence number {i} has a few more words in it.",
                i * 5.0,
                i * 5.0 + 4))
            .ToList();

    [Fact]
    public void Pick_SpreadsSentencesOverTheVideoInOrderAndDiffersBetweenTries()
    {
        var transcript = Transcript(60);
        var profile = ListeningDictation.ProfileFor("B1");

        var picked = ListeningDictation.Pick(transcript, profile, new Random(1));

        Assert.Equal(profile.Sentences, picked.Count);
        Assert.Equal(picked.OrderBy(s => s.StartSeconds), picked);
        // One from each eighth of the video.
        for (var part = 0; part < picked.Count; part++)
        {
            var index = transcript.IndexOf(picked[part]);
            Assert.InRange(index, part * 60 / picked.Count, (part + 1) * 60 / picked.Count - 1);
        }
        var tries = Enumerable.Range(0, 20)
            .Select(seed => string.Join(',', ListeningDictation.Pick(transcript, profile, new Random(seed)).Select(s => s.Id)))
            .Distinct()
            .Count();
        Assert.True(tries > 10);
    }

    [Fact]
    public void Pick_KeepsSentencesOfTheLevelsLengthAndNeverSoundsOrLongOnes()
    {
        var transcript = Transcript(40, i => i switch
        {
            _ when i % 4 == 0 => "[Music]",
            _ when i % 4 == 1 => "Hi there.",
            _ when i % 4 == 2 => string.Join(' ', Enumerable.Repeat("word", 30)),
            _ => "This sentence is just the right length."
        });
        transcript[38] = transcript[38] with { EndSeconds = transcript[38].StartSeconds + 20 };

        var picked = ListeningDictation.Pick(transcript, ListeningDictation.ProfileFor("A2"), new Random(4));

        Assert.NotEmpty(picked);
        Assert.All(picked, s => Assert.Equal("This sentence is just the right length.", s.Text));
        Assert.DoesNotContain(picked, s => s.Id == "s39");
    }

    [Fact]
    public void Pick_LowerLevelsGetFewerShorterSentencesAndMoreReplays()
    {
        var a1 = ListeningDictation.ProfileFor("A1");
        var c1 = ListeningDictation.ProfileFor("C1");

        Assert.True(a1.Sentences < c1.Sentences);
        Assert.True(a1.MaxWords < c1.MaxWords);
        Assert.True(a1.MaxReplays > c1.MaxReplays);
        Assert.Equal(a1, ListeningDictation.ProfileFor(null));
    }

    [Fact]
    public void ClipOf_WidensTheSentenceButNeverIntoItsNeighbours()
    {
        List<TranscriptSentenceDto> all =
        [
            new("s1", "One.", 1.0, 3.0),
            new("s2", "Two.", 3.1, 6.0),
            new("s3", "Three.", 7.0, 9.0)
        ];

        Assert.Equal((3.0, 6.3), ListeningDictation.ClipOf(all, all[1]));
        Assert.Equal((0.8, 3.1), ListeningDictation.ClipOf(all, all[0]));
        Assert.Equal((6.8, 9.3), ListeningDictation.ClipOf(all, all[2]));
    }

    // ---- Starting a dictation ----

    private static GetListeningDictationQueryHandler Starter(
        List<StudentListeningVideo>? opened = null, bool autoCaptions = false, string level = "B1",
        IReadOnlyList<TranscriptSentenceDto>? sentences = null)
    {
        var context = new Mock<IApplicationDbContext>();
        opened ??= [];
        var openedSet = opened.BuildMockDbSet();
        openedSet.Setup(s => s.Add(It.IsAny<StudentListeningVideo>())).Callback<StudentListeningVideo>(opened.Add);
        context.Setup(c => c.StudentListeningVideos).Returns(openedSet.Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetVideoTranscriptQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new VideoTranscriptDto(VideoId, "Why do we dream?", "TED-Ed", autoCaptions, sentences ?? Transcript(60)));
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new StudentAiContextSummaryDto(level, "Intermediate", [], [], null, null, [], null));

        var library = new Mock<IListeningVideoLibrary>();
        library.Setup(l => l.Find(VideoId))
            .Returns(new ListeningLibraryVideo(VideoId, "Why do we dream?", "TED-Ed", "B2", "Science", "Dreams.", 338));

        return new GetListeningDictationQueryHandler(
            context.Object, sender.Object, library.Object, Keys, Clock(), User(), new Random(7));
    }

    [Fact]
    public async Task Start_GivesClipsOfRealSentencesAndATokenThatOnlyTheServerCanRead()
    {
        var opened = new List<StudentListeningVideo>();

        var dictation = await Starter(opened, level: "C1").Handle(new GetListeningDictationQuery(VideoId), CancellationToken.None);

        Assert.Equal("C1", dictation.CefrLevel);
        Assert.Equal(ListeningDictation.ProfileFor("C1").MaxReplays, dictation.MaxReplays);
        Assert.Equal(ListeningDictation.ProfileFor("C1").Sentences, dictation.Items.Count);
        Assert.Equal(Enumerable.Range(1, dictation.Items.Count).Select(i => $"d{i}"), dictation.Items.Select(i => i.Id));
        Assert.All(dictation.Items, i => Assert.True(i.EndSeconds > i.StartSeconds));

        var key = Keys.Unprotect(dictation.Token);
        Assert.NotNull(key);
        Assert.Equal(ListeningAnswerKey.DictationMode, key.Mode);
        Assert.Equal(StudentId, key.StudentId);
        Assert.NotNull(key.QuizId);
        Assert.Equal(dictation.Items.Select(i => i.Text), key.Answers.Select(a => a.Answers![0]));
        // The video goes on the student's "recent" list.
        Assert.Equal(VideoId, Assert.Single(opened).VideoId);
    }

    [Fact]
    public async Task Start_RefusesAutomaticCaptionsAndVideosWithoutClearSentences()
    {
        await Assert.ThrowsAsync<ConflictException>(() =>
            Starter(autoCaptions: true).Handle(new GetListeningDictationQuery(VideoId), CancellationToken.None));
        await Assert.ThrowsAsync<ConflictException>(() =>
            Starter(sentences: Transcript(10, _ => "[Applause]")).Handle(new GetListeningDictationQuery(VideoId), CancellationToken.None));
    }

    // ---- Saving a dictation ----

    private sealed class Db
    {
        public List<ListeningDictationAttempt> Dictations { get; } = [];
        public List<ListeningQuizAttempt> Quizzes { get; } = [];
        public Mock<IApplicationDbContext> Context { get; } = new();

        public Db()
        {
            var dictationSet = Dictations.BuildMockDbSet();
            dictationSet.Setup(s => s.Add(It.IsAny<ListeningDictationAttempt>())).Callback<ListeningDictationAttempt>(a =>
            {
                a.Id = Dictations.Count + 100;
                Dictations.Add(a);
            });
            Context.Setup(c => c.ListeningDictationAttempts).Returns(dictationSet.Object);
            Context.Setup(c => c.HasListeningDictationSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
            Context.Setup(c => c.ListeningQuizAttempts).Returns(Quizzes.BuildMockDbSet().Object);
            Context.Setup(c => c.StudentListeningVideos).Returns(new List<StudentListeningVideo>().BuildMockDbSet().Object);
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
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 12, 11, 9, 0, 0, DateTimeKind.Utc));
        return clock.Object;
    }

    private static string DictationToken(params string[] sentences) =>
        Keys.Protect(new ListeningAnswerKey(VideoId, StudentId, "B1",
            sentences.Select((s, i) => new ListeningAnswerKeyItem($"d{i + 1}", -1, 0, ListeningQuizRules.Dictation, [s])).ToList(),
            Guid.NewGuid().ToString("N"),
            ListeningAnswerKey.DictationMode));

    private static SubmitListeningDictationCommandHandler Submitter(Db db, long studentId = StudentId) =>
        new(db.Context.Object, User(studentId), Clock(), Keys);

    [Fact]
    public async Task Submit_GradesFromTheTokenNotFromTheBrowser()
    {
        var db = new Db();
        var token = DictationToken("Dolphins sleep with one eye open.", "The ocean is very deep.");

        var result = await Submitter(db).Handle(new SubmitListeningDictationCommand(VideoId, token,
        [
            new("d1", "dolphins sleep with one eye open", Replays: 2),
            new("d2", "the ocean deep", HintUsed: true),
            new("d9", "not a sentence of this dictation")
        ]), CancellationToken.None);

        Assert.Equal(2, result.TotalSentences);
        Assert.Equal(1, result.CorrectSentences);
        Assert.Equal(11, result.TotalWords);
        Assert.Equal(9, result.CorrectWords);
        Assert.Equal(2, result.Sentences[0].Replays);
        Assert.True(result.Sentences[1].HintUsed);
        Assert.Contains(result.Mistakes, m => m.Category == C.FunctionWord && m.Count == 2);
        Assert.Equal((9, 11, 1), (result.BestCorrectWords, result.BestTotalWords, result.Attempts));

        var saved = Assert.Single(db.Dictations);
        Assert.Equal((StudentId, 9, 11, "B1"), (saved.StudentId, saved.CorrectWords, saved.TotalWords, saved.CefrLevel));
    }

    [Fact]
    public async Task Submit_SavesADictationOnceAndKeepsTheBestByShareOfWords()
    {
        var db = new Db();
        db.Dictations.Add(new ListeningDictationAttempt
        {
            Id = 1, StudentId = StudentId, VideoId = VideoId, DictationId = "old", TotalWords = 4, CorrectWords = 4, AnswersJson = "[]"
        });
        var token = DictationToken("The ocean is very deep.");
        var command = new SubmitListeningDictationCommand(VideoId, token, [new("d1", "the ocean is deep")]);

        var first = await Submitter(db).Handle(command, CancellationToken.None);
        var again = await Submitter(db).Handle(command, CancellationToken.None);

        Assert.Equal(2, db.Dictations.Count);
        Assert.Equal((4, 4, 2), (first.BestCorrectWords, first.BestTotalWords, first.Attempts));
        Assert.Equal(first.CorrectWords, again.CorrectWords);
        Assert.Equal(first.Sentences.Select(s => s.Typed), again.Sentences.Select(s => s.Typed));
        Assert.Equal(2, again.Attempts);
    }

    [Fact]
    public async Task Submit_TokensOfTheOtherModeOrAnotherStudentAreRefused()
    {
        var db = new Db();
        var quizToken = Keys.Protect(new ListeningAnswerKey(
            VideoId, StudentId, "B1", [new ListeningAnswerKeyItem("q1", 1, 4)], Guid.NewGuid().ToString("N")));
        var dictationToken = DictationToken("The ocean is very deep.");

        await Assert.ThrowsAsync<NotFoundException>(() => Submitter(db).Handle(
            new SubmitListeningDictationCommand(VideoId, quizToken, []), CancellationToken.None));
        await Assert.ThrowsAsync<NotFoundException>(() => Submitter(db, studentId: 99).Handle(
            new SubmitListeningDictationCommand(VideoId, dictationToken, []), CancellationToken.None));
        // Nor can a dictation be saved as a quiz.
        await Assert.ThrowsAsync<NotFoundException>(() =>
            new SubmitListeningQuizAttemptCommandHandler(db.Context.Object, User(), Clock(), Keys).Handle(
                new SubmitListeningQuizAttemptCommand(VideoId, dictationToken, []), CancellationToken.None));
        Assert.Empty(db.Dictations);
        Assert.Empty(db.Quizzes);
    }

    [Fact]
    public async Task Results_ShowTheBestDictationNextToTheQuiz()
    {
        var db = new Db();
        db.Dictations.AddRange(
            new ListeningDictationAttempt { Id = 1, StudentId = StudentId, VideoId = VideoId, DictationId = "a", TotalWords = 40, CorrectWords = 30, CreatedAt = DateTimeOffset.Parse("2026-12-01T10:00:00Z") },
            new ListeningDictationAttempt { Id = 2, StudentId = StudentId, VideoId = VideoId, DictationId = "b", TotalWords = 50, CorrectWords = 45, CreatedAt = DateTimeOffset.Parse("2026-12-02T10:00:00Z") },
            new ListeningDictationAttempt { Id = 3, StudentId = 99, VideoId = VideoId, DictationId = "c", TotalWords = 10, CorrectWords = 10 });
        var library = new Mock<IListeningVideoLibrary>();
        library.Setup(l => l.Find(VideoId))
            .Returns(new ListeningLibraryVideo(VideoId, "Why do we dream?", "TED-Ed", "B2", "Science", "Dreams.", 338));

        var results = await new GetListeningQuizResultsQueryHandler(db.Context.Object, User(), library.Object)
            .Handle(new GetListeningQuizResultsQuery(), CancellationToken.None);

        var row = Assert.Single(results);
        Assert.Equal(0, row.Attempts);
        Assert.Equal((2, 45, 50), (row.DictationAttempts, row.BestDictationCorrectWords, row.BestDictationTotalWords));
        Assert.Equal(DateTimeOffset.Parse("2026-12-02T10:00:00Z"), row.LastOpenedAt);
    }
}
