using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.ListeningQuizResults;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetListeningDictation;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuizResults;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.AiPractice.Queries.GetVideoTranscript;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using MediatR;
using MockQueryable.Moq;
using Moq;
using C = Helix.Application.Features.AiPractice.Common.ListeningDictation.Categories;

namespace Helix.UnitTests.Features.AiPractice;

public class ListeningDictationTests
{
    private const string VideoId = "2W85Dwxx218";
    private const long StudentId = 10;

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
    public void Grade_PairsATypedWordWithItsFirstPlaceInTheSentence()
    {
        var result = ListeningDictation.Grade(
            "d1", "How are you? Yeah, I'm very well as well, thank you.", "how are you yeah i'm very well");

        // "well" is said twice: the typed one is the first, so what was not typed is the end of the sentence.
        Assert.Equal(
            ["as", "well", "thank", "you"],
            result.Words.Where(w => w.Status != C.Correct).Select(w => w.Word));
        Assert.Equal(C.Correct, result.Words[7].Status);
        Assert.Empty(result.Extra);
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

    // ---- The script ----

    private static List<TranscriptSentenceDto> Transcript(int count, Func<int, string>? text = null) =>
        Enumerable.Range(1, count)
            .Select(i => new TranscriptSentenceDto(
                $"s{i}",
                text?.Invoke(i) ?? $"Sentence number {i} has a few more words in it.",
                i * 5.0,
                i * 5.0 + 4))
            .ToList();

    [Fact]
    public void Script_IsTheWholeTranscriptInOrderWithoutSoundLabels()
    {
        var transcript = Transcript(6, i => i switch
        {
            2 => "[Music]",
            3 => "(laughs)  Hello   there. [Applause]",
            5 => "Xin chào các bạn, hôm nay chúng ta học tiếng Anh.",
            _ => $"Sentence {i} is here."
        });

        var script = ListeningDictation.Script(transcript);

        Assert.Equal(["s1", "s3", "s4", "s6"], script.Select(s => s.Id));
        Assert.Equal("Hello there.", script[1].Text);
        Assert.Equal(transcript[0], script[0]);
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

    private static ISender Sender(IReadOnlyList<TranscriptSentenceDto> sentences, bool autoCaptions = false, string level = "B1")
    {
        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetVideoTranscriptQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new VideoTranscriptDto(VideoId, "Why do we dream?", "TED-Ed", autoCaptions, sentences));
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new StudentAiContextSummaryDto([], [], null, null, [], null, PlacementLevel: level));
        return sender.Object;
    }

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

        return new GetListeningDictationQueryHandler(
            context.Object, Sender(sentences ?? Transcript(60), autoCaptions, level), Clock(), User());
    }

    [Fact]
    public async Task Start_GivesEverySentenceOfTheScriptWithItsClip()
    {
        var opened = new List<StudentListeningVideo>();

        var dictation = await Starter(opened, level: "C1").Handle(new GetListeningDictationQuery(VideoId), CancellationToken.None);
        var again = await Starter(level: "C1").Handle(new GetListeningDictationQuery(VideoId), CancellationToken.None);

        Assert.Equal(("Why do we dream?", "C1"), (dictation.Title, dictation.CefrLevel));
        Assert.Equal(Enumerable.Range(1, 60).Select(i => $"s{i}"), dictation.Items.Select(i => i.Id));
        Assert.All(dictation.Items, i => Assert.True(i.EndSeconds > i.StartSeconds));
        // Each start is its own dictation, saved at most once.
        Assert.NotEqual(dictation.DictationId, again.DictationId);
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
        public List<StudentLearningEvidence> Ledger { get; } = [];
        public List<StudentAiMemory> Memories { get; } = [];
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
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 12, 11, 9, 0, 0, DateTimeKind.Utc));
        return clock.Object;
    }

    private static SubmitListeningDictationCommandHandler Submitter(Db db, params string[] script) =>
        new(db.Context.Object, Sender(script.Select((text, i) => new TranscriptSentenceDto($"s{i + 1}", text, i * 5, i * 5 + 4)).ToList()),
            User(), Clock());

    [Fact]
    public async Task Submit_GradesTheWholeScriptOnTheServer()
    {
        var db = new Db();

        var result = await Submitter(db, "Dolphins sleep with one eye open.", "[Music]", "The ocean is very deep.", "Fish swim.")
            .Handle(new SubmitListeningDictationCommand(VideoId, "first",
            [
                new("s1", "dolphins sleep with one eye open", Replays: 2),
                new("s3", "the ocean deep", HintUsed: true),
                new("s9", "not a sentence of this video")
            ]), CancellationToken.None);

        // The sound label is not a sentence; the sentence left out counts, every word of it missed.
        Assert.Equal(["s1", "s3", "s4"], result.Sentences.Select(s => s.Id));
        Assert.Equal((3, 1, 13, 9), (result.TotalSentences, result.CorrectSentences, result.TotalWords, result.CorrectWords));
        Assert.Equal(2, result.Sentences[0].Replays);
        Assert.True(result.Sentences[1].HintUsed);
        Assert.Contains(result.Mistakes, m => m.Category == C.FunctionWord && m.Count == 2);
        Assert.Contains(result.Mistakes, m => m.Category == C.Missed && m.Count == 2);
        Assert.Equal((9, 13, 1), (result.BestCorrectWords, result.BestTotalWords, result.Attempts));

        var saved = Assert.Single(db.Dictations);
        Assert.Equal((StudentId, "first", 9, 13, "B1"), (saved.StudentId, saved.DictationId, saved.CorrectWords, saved.TotalWords, saved.CefrLevel));
    }

    [Fact]
    public async Task Submit_SavesADictationOnceAndKeepsTheBestByShareOfWords()
    {
        var db = new Db();
        db.Dictations.Add(new ListeningDictationAttempt
        {
            Id = 1, StudentId = StudentId, VideoId = VideoId, DictationId = "old", TotalWords = 4, CorrectWords = 4, AnswersJson = "[]"
        });
        var command = new SubmitListeningDictationCommand(VideoId, "new", [new("s1", "the ocean is deep")]);

        var first = await Submitter(db, "The ocean is very deep.").Handle(command, CancellationToken.None);
        var again = await Submitter(db, "The ocean is very deep.").Handle(command, CancellationToken.None);

        Assert.Equal(2, db.Dictations.Count);
        Assert.Equal((4, 4, 2), (first.BestCorrectWords, first.BestTotalWords, first.Attempts));
        Assert.Equal(first.CorrectWords, again.CorrectWords);
        Assert.Equal(first.Sentences.Select(s => s.Typed), again.Sentences.Select(s => s.Typed));
        Assert.Equal(2, again.Attempts);
    }

    // The ledger hears the share of sentences right under the dictation rule, and the skill state is rebuilt from it.
    [Fact]
    public async Task Submit_WritesTheSentenceScoreToTheLedgerAsListening()
    {
        var db = new Db();

        await Submitter(db, "Dolphins sleep.", "The ocean is very deep.", "Fish swim fast.", "Whales sing songs.")
            .Handle(new SubmitListeningDictationCommand(VideoId, "first",
            [
                new("s1", "dolphins sleep"),
                new("s2", "the ocean is very deep"),
                new("s3", "fish swim fast"),
            ]), CancellationToken.None);

        var row = Assert.Single(db.Ledger);
        Assert.Equal((EvidenceSources.ListeningDictation, CompanionSkills.Listening, StudentId), (row.Source, row.Skill, row.StudentId));
        Assert.Equal(("Provisional", 0.75m, 0.4m), (row.Finality, row.ScoreRatio!.Value, row.Weight));
        Assert.Equal(row.SourceRef, row.IdempotencyKey);
        Assert.StartsWith("listening-dictation:", row.SourceRef);
        Assert.Contains(VideoId, row.DetailJson);
        Assert.Equal(Assert.Single(db.Dictations).CreatedAt, row.OccurredAt);
        Assert.Contains("\"ledgerRows\":1", Assert.Single(db.Memories).SkillMasteryJson);
    }

    [Fact]
    public async Task Submit_TheSameDictationSentTwice_HasOneLedgerRow_AndANewDictationIsNewEvidence()
    {
        var db = new Db();
        var first = new SubmitListeningDictationCommand(VideoId, "first", [new("s1", "the ocean is very deep")]);

        await Submitter(db, "The ocean is very deep.").Handle(first, CancellationToken.None);
        await Submitter(db, "The ocean is very deep.").Handle(first, CancellationToken.None);
        var afterRetry = db.Ledger.Count;
        await Submitter(db, "The ocean is very deep.")
            .Handle(new SubmitListeningDictationCommand(VideoId, "second", [new("s1", "the ocean")]), CancellationToken.None);

        Assert.Equal(1, afterRetry);
        Assert.Equal(2, db.Ledger.Select(row => row.IdempotencyKey).Distinct().Count());
    }

    [Fact]
    public async Task Submit_ADictationTooShortToScore_OnlyShowsTheStudentPractised()
    {
        var db = new Db();

        await Submitter(db, "The ocean is very deep.", "Fish swim fast.")
            .Handle(new SubmitListeningDictationCommand(VideoId, "short", [new("s1", "the ocean is very deep")]), CancellationToken.None);

        var row = Assert.Single(db.Ledger);
        Assert.Equal(("Engagement", (decimal?)null, 0m), (row.Finality, row.ScoreRatio, row.Weight));
    }

    // A dictation id is chosen by the browser, so the student is part of the ledger key: two students never share a row.
    [Fact]
    public void Evidence_TheSameDictationIdOfTwoStudents_IsTwoRows()
    {
        ListeningDictationAttempt Attempt(long student) => new()
        {
            StudentId = student, VideoId = VideoId, DictationId = "same", CefrLevel = "A2", TotalSentences = 4, CorrectSentences = 2,
            TotalWords = 20, CorrectWords = 12, CreatedAt = DateTimeOffset.Parse("2026-12-11T09:00:00Z"),
        };

        var mine = Assert.Single(SubmitListeningDictationCommandHandler.Evidence(Attempt(StudentId)));
        var theirs = Assert.Single(SubmitListeningDictationCommandHandler.Evidence(Attempt(99)));

        Assert.NotEqual(mine.IdempotencyKey, theirs.IdempotencyKey);
        Assert.Empty(SubmitListeningDictationCommandHandler.Evidence(new ListeningDictationAttempt { StudentId = StudentId, DictationId = "none" }));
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
