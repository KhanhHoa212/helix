using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuiz;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.AiPractice.Queries.GetVideoTranscript;
using Helix.Domain.Entities;
using Helix.Infrastructure.Services;
using MediatR;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class ListeningQuizTests
{
    private const string VideoId = "2W85Dwxx218";

    private static readonly IReadOnlyList<TranscriptSentenceDto> Sentences =
    [
        new("s1", "In the third millenium BCE, kings recorded their dreams on wax tablets.", 6.6, 13.8),
        new("s2", "A thousand years later, Egyptians wrote a dream book.", 13.8, 20.7),
        new("s3", "We still do not have any definite answers.", 20.7, 25.6),
        new("s4", "Freud said dreams fulfil our hidden wishes.", 36.4, 46.5),
        new("s5", "Other scientists think dreams help us remember.", 46.5, 55.5)
    ];

    private static GeneratedListeningQuestion Mcq(string question, string evidence = "s2", int correct = 0) => new(
        "multiple_choice", question, ["A dream book", "A map", "A song", "A calendar"], correct, [evidence], "Vì người nói nói vậy.");

    private static GeneratedListeningQuestion TrueFalse(string question, string answer, string evidence = "s3") => new(
        "true_false", question, ["True", "False"], answer == "True" ? 0 : 1, [evidence], "Người nói nói chưa có câu trả lời.");

    [Fact]
    public void Check_KeepsGoodQuestionsWithTheirEvidenceTime()
    {
        var questions = ListeningQuizRules.Check([Mcq("What did the Egyptians write?")], Sentences, VideoId, 8);

        var q = Assert.Single(questions);
        Assert.Equal("q1", q.Id);
        Assert.Equal("A dream book", q.Options[q.CorrectIndex]);
        Assert.Equal(13.8, q.StartSeconds);
        Assert.Equal(20.7, q.EndSeconds);
        Assert.Equal(Sentences[1].Text, q.EvidenceText);
    }

    [Fact]
    public void Check_DropsQuestionsThatCannotBeTrusted()
    {
        var questions = ListeningQuizRules.Check(
        [
            Mcq("Evidence is not a sentence of the video?", evidence: "s99"),
            Mcq("Answer outside the options?", correct: 4),
            Mcq("Answer outside the options?", correct: -1),
            new("multiple_choice", "Only three options?", ["A", "B", "C"], 0, ["s2"], "x"),
            new("multiple_choice", "Same option twice?", ["A", "a", "B", "C"], 0, ["s2"], "x"),
            new("essay", "Unknown kind?", ["A", "B", "C", "D"], 0, ["s2"], "x"),
            new("multiple_choice", "", ["A", "B", "C", "D"], 0, ["s2"], "x"),
            new("multiple_choice", "No explanation?", ["A", "B", "C", "D"], 0, ["s2"], ""),
            new("true_false", "Not a true or false answer?", ["Yes", "No"], 0, ["s3"], "x")
        ], Sentences, VideoId, 8);

        Assert.Empty(questions);
    }

    [Fact]
    public void Check_UsesFixedWordingForTrueFalse()
    {
        var questions = ListeningQuizRules.Check(
            [new("true_false", "Scientists know exactly why we dream.", ["false", "true"], 0, ["s3"], "Chưa có câu trả lời.")],
            Sentences, VideoId, 8);

        var q = Assert.Single(questions);
        Assert.Equal(["True", "False"], q.Options);
        Assert.Equal(1, q.CorrectIndex);
    }

    [Fact]
    public void Check_SkipsRepeatsAndStopsAtTheLimit()
    {
        var questions = ListeningQuizRules.Check(
        [
            Mcq("What did the Egyptians write?"),
            Mcq("what did the egyptians write?"),
            TrueFalse("There is a final answer.", "False"),
            TrueFalse("Freud talked about wishes.", "True", "s4")
        ], Sentences, VideoId, 2);

        Assert.Equal(2, questions.Count);
        Assert.Equal(["q1", "q2"], questions.Select(q => q.Id));
    }

    [Fact]
    public void Check_ShufflesOptionsTheSameWayEveryTime()
    {
        var first = ListeningQuizRules.Check([Mcq("What did the Egyptians write?")], Sentences, VideoId, 8)[0];
        var second = ListeningQuizRules.Check([Mcq("What did the Egyptians write?")], Sentences, VideoId, 8)[0];

        Assert.Equal(first.Options, second.Options);
        Assert.Equal("A dream book", first.Options[first.CorrectIndex]);
    }

    [Theory]
    [InlineData(90, 3)]      // short clip: still enough to be worth it
    [InlineData(240, 5)]     // 4 minutes
    [InlineData(300, 6)]     // 5 minutes
    [InlineData(1200, 8)]    // long video: capped so it does not drag on
    public void QuestionCountFor_GivesAboutOneQuestionPerFiftySeconds(double seconds, int expected)
    {
        Assert.Equal(expected, ListeningQuizRules.QuestionCountFor(seconds));
    }

    [Fact]
    public void Check_UsesEachSentenceOnceAndPutsQuestionsInVideoOrder()
    {
        var questions = ListeningQuizRules.Check(
        [
            TrueFalse("Freud talked about wishes.", "True", "s4"),
            Mcq("What did the Egyptians write?", evidence: "s2"),
            TrueFalse("Another question on the same sentence.", "True", "s4")
        ], Sentences, VideoId, 8);

        Assert.Equal(["s2", "s4"], questions.Select(q => Sentences.First(s => s.Text == q.EvidenceText).Id));
        Assert.Equal(["q1", "q2"], questions.Select(q => q.Id));
        Assert.True(questions[0].StartSeconds < questions[1].StartSeconds);
    }


    private static GeneratedListeningQuestion Window(string question, params string[] ids) => new(
        "multiple_choice", question, ["A dream book", "A map", "A song", "A calendar"], 0, [.. ids], "Vì người nói nói vậy.");

    [Fact]
    public void Check_EvidenceCanSpanSeveralConsecutiveSentences()
    {
        var questions = ListeningQuizRules.Check([Window("What did the Egyptians write?", "s1", "s2")], Sentences, VideoId, 8);

        var q = Assert.Single(questions);
        Assert.Equal($"{Sentences[0].Text} {Sentences[1].Text}", q.EvidenceText);
        Assert.Equal(6.6, q.StartSeconds);
        Assert.Equal(20.7, q.EndSeconds);
        Assert.Equal(2, q.EvidenceSentenceCount);
    }

    [Fact]
    public void Check_DropsEvidenceThatSkipsASentenceRepeatsOneOrIsTooLong()
    {
        var questions = ListeningQuizRules.Check(
        [
            Window("Skips one?", "s1", "s3"),
            Window("Out of order?", "s3", "s2"),
            Window("Same twice?", "s2", "s2"),
            Window("Four sentences?", "s1", "s2", "s3", "s4"),
            Window("Nothing at all?")
        ], Sentences, VideoId, 8);

        Assert.Empty(questions);
    }

    [Fact]
    public void Check_DropsEvidenceLongerThanTheWordCap()
    {
        var wordy = Enumerable.Range(1, 3)
            .Select(i => new TranscriptSentenceDto($"s{i}", string.Join(' ', Enumerable.Repeat("word", 25)), i * 10, i * 10 + 9))
            .ToList();

        var questions = ListeningQuizRules.Check([Window("Too long to replay?", "s1", "s2", "s3")], wordy, VideoId, 8);

        Assert.Empty(questions);
    }

    [Fact]
    public void Check_AQuestionCannotShareASentenceWithAnotherQuestionsWindow()
    {
        var questions = ListeningQuizRules.Check(
        [
            Window("What did the Egyptians write?", "s1", "s2"),
            TrueFalse("There is a final answer.", "False", "s2"),
            TrueFalse("Freud talked about wishes.", "True", "s4")
        ], Sentences, VideoId, 8);

        Assert.Equal(2, questions.Count);
        Assert.Equal([2, 1], questions.Select(q => q.EvidenceSentenceCount));
    }

    [Fact]
    public void Cover_StopsLongVideosAtTheWordLimit()
    {
        var longText = string.Join(' ', Enumerable.Repeat("word", 100));
        var sentences = Enumerable.Range(1, 40)
            .Select(i => new TranscriptSentenceDto($"s{i}", longText, i * 10, i * 10 + 9))
            .ToList();

        var covered = ListeningQuizRules.Cover(sentences);

        Assert.Equal(ListeningQuizRules.MaxTranscriptWords / 100, covered.Count);
    }

    private sealed record Setup(
        GetListeningQuizQueryHandler Handler,
        Mock<IListeningQuizWriter> Ai,
        Mock<ISender> Sender,
        List<StudentListeningVideo> Opened);

    // The real protector with throw-away keys, so a test can open the answer key the handler sent.
    private static readonly ListeningAnswerKeyProtector Keys = new(new EphemeralDataProtectionProvider());

    /// <summary>A student whose overall placement level is <paramref name="level"/> (null: never measured).</summary>
    private static StudentAiContextSummaryDto StudentAt(string? level) =>
        new([], [], null, null, [], null, PlacementLevel: level);

    private static Setup Create(
        IReadOnlyList<GeneratedListeningQuestion> generated,
        Func<IReadOnlyList<ListeningQuizQuestionDto>, IReadOnlyList<ListeningQuestionReview>>? review = null,
        List<StudentListeningVideo>? opened = null,
        bool signedIn = true,
        bool failToRemember = false,
        string studentLevel = "B1",
        bool inLibrary = true,
        Random? random = null)
    {
        // By default the reviewer approves every question it is shown.
        review ??= qs => qs.Select(q => new ListeningQuestionReview(q.Id, true, "ok")).ToList();
        var context = new Mock<IApplicationDbContext>();
        opened ??= [];
        var openedSet = opened.BuildMockDbSet();
        openedSet.Setup(s => s.Add(It.IsAny<StudentListeningVideo>())).Callback<StudentListeningVideo>(opened.Add);
        context.Setup(c => c.StudentListeningVideos).Returns(openedSet.Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(() => failToRemember ? throw new DbUpdateException("down") : 1);

        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(signedIn);
        user.SetupGet(u => u.UserId).Returns("10");

        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetVideoTranscriptQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new VideoTranscriptDto(VideoId, "Why do we dream?", "TED-Ed", false, Sentences));
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(StudentAt(studentLevel));

        var ai = new Mock<IListeningQuizWriter>();
        ai.Setup(a => a.GenerateAsync(
                It.IsAny<string>(), It.IsAny<IReadOnlyList<TranscriptSentenceDto>>(), It.IsAny<int>(), It.IsAny<string>(),
                It.IsAny<ListeningDifficultyMix>(), It.IsAny<IReadOnlyList<string>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(generated);
        ai.Setup(a => a.ReviewAsync(
                It.IsAny<string>(), It.IsAny<IReadOnlyList<TranscriptSentenceDto>>(),
                It.IsAny<IReadOnlyList<ListeningQuizQuestionDto>>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((string _, IReadOnlyList<TranscriptSentenceDto> _, IReadOnlyList<ListeningQuizQuestionDto> qs, string _, CancellationToken _) => review(qs));

        var library = new Mock<IListeningVideoLibrary>();
        library.Setup(l => l.Find(VideoId)).Returns(inLibrary
            ? new ListeningLibraryVideo(VideoId, "Why do we dream?", "TED-Ed", "B2", "Science", "Dreams.", 338)
            : null);

        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 16, 9, 0, 0, DateTimeKind.Utc));

        return new Setup(
            new GetListeningQuizQueryHandler(
                context.Object, sender.Object, ai.Object, library.Object, Keys, clock.Object, user.Object, random),
            ai, sender, opened);
    }

    [Fact]
    public async Task Handle_WritesTheQuizForTheStudentsLevel()
    {
        var setup = Create(GoodQuestions, studentLevel: "A2");

        var quiz = await setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None);

        Assert.Equal("A2", quiz.CefrLevel);
        setup.Ai.Verify(a => a.GenerateAsync(
            It.IsAny<string>(), It.IsAny<IReadOnlyList<TranscriptSentenceDto>>(), It.IsAny<int>(), "A2", It.IsAny<ListeningDifficultyMix>(),
            It.IsAny<IReadOnlyList<string>>(), It.IsAny<CancellationToken>()));
        setup.Ai.Verify(a => a.ReviewAsync(
            It.IsAny<string>(), It.IsAny<IReadOnlyList<TranscriptSentenceDto>>(),
            It.IsAny<IReadOnlyList<ListeningQuizQuestionDto>>(), "A2", It.IsAny<CancellationToken>()));
    }

    [Fact]
    public async Task Handle_EveryStartAsksTheAiForNewQuestions()
    {
        var setup = Create(GoodQuestions);

        await setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None);
        await setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None);

        setup.Ai.Verify(a => a.GenerateAsync(
            It.IsAny<string>(), It.IsAny<IReadOnlyList<TranscriptSentenceDto>>(), It.IsAny<int>(), It.IsAny<string>(),
            It.IsAny<ListeningDifficultyMix>(), It.IsAny<IReadOnlyList<string>>(), It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Fact]
    public async Task Handle_PassesTheLastTrysQuestionsToTheAi()
    {
        var setup = Create(GoodQuestions);

        await setup.Handler.Handle(
            new GetListeningQuizQuery(VideoId, ["Old question one?", " old question one? ", "Old question two?", ""]),
            CancellationToken.None);

        setup.Ai.Verify(a => a.GenerateAsync(
            It.IsAny<string>(), It.IsAny<IReadOnlyList<TranscriptSentenceDto>>(), It.IsAny<int>(), It.IsAny<string>(),
            It.IsAny<ListeningDifficultyMix>(), It.Is<IReadOnlyList<string>>(q => q.SequenceEqual(new[] { "Old question one?", "Old question two?" })),
            It.IsAny<CancellationToken>()));
    }

    [Fact]
    public async Task Handle_DropsAQuestionAskedWordForWordLastTime()
    {
        var setup = Create([.. GoodQuestions, TrueFalse("Some scientists link dreams to memory.", "True", "s5")]);

        var quiz = await setup.Handler.Handle(
            new GetListeningQuizQuery(VideoId, ["what did the EGYPTIANS write"]), CancellationToken.None);

        Assert.DoesNotContain(quiz.Questions, q => q.Question.Contains("Egyptians"));
        Assert.Equal(3, quiz.Questions.Count);
    }

    [Fact]
    public void Validator_LimitsTheLastTrysQuestions()
    {
        var validator = new GetListeningQuizQueryValidator();

        Assert.True(validator.Validate(new GetListeningQuizQuery(VideoId, ["Why?"])).IsValid);
        Assert.False(validator.Validate(new GetListeningQuizQuery(VideoId, Enumerable.Repeat("Why?", 11).ToList())).IsValid);
        Assert.False(validator.Validate(new GetListeningQuizQuery(VideoId, [new string('a', 301)])).IsValid);
    }

    [Fact]
    public async Task Handle_SendsTheAnswerKeyForThisStudentAsAProtectedToken()
    {
        var setup = Create(GoodQuestions);

        var quiz = await setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None);

        var key = Keys.Unprotect(quiz.QuizToken);
        Assert.NotNull(key);
        Assert.Equal(VideoId, key.VideoId);
        Assert.Equal(10, key.StudentId);
        Assert.Equal("B1", key.CefrLevel);
        Assert.Equal(quiz.Questions.Select(q => (q.Id, q.CorrectIndex)), key.Answers.Select(a => (a.QuestionId, a.CorrectIndex)));
    }

    [Fact]
    public async Task Handle_AVideoOutsideTheLibrary_IsNotFound()
    {
        var setup = Create(GoodQuestions, inLibrary: false);

        await Assert.ThrowsAsync<NotFoundException>(() =>
            setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None));
        setup.Ai.VerifyNoOtherCalls();
        Assert.Empty(setup.Opened);
    }

    [Fact]
    public void Level_PrefersThePlacementListeningResult()
    {
        var placement = new AdaptivePlacementResult(1, 10, DateTimeOffset.UnixEpoch, "Completed", "Done", "Estimated", "B1",
            null, null, "v1", [new PlacementSkillEvidence(2, "Listening", 8, 6, 8, "B2", [])]);

        Assert.Equal("B2", ListeningLevel.For(StudentAt("A2") with { PlacementEvidence = placement }));
    }

    [Fact]
    public void Level_UsesTheLatestTestsResultWhenNoLevelIsConfirmed()
    {
        var placement = new AdaptivePlacementResult(1, 10, DateTimeOffset.UnixEpoch, "Completed", "Done", "Estimated", "b1+",
            null, null, "v1", []);

        Assert.Equal("B1", ListeningLevel.For(StudentAt(null) with { PlacementEvidence = placement }));
        Assert.Equal("C1", ListeningLevel.For(StudentAt("C1 (Advanced)")));
    }

    [Fact]
    public void Level_TheConfirmedPlacementLevelBeatsTheLatestTestsOverallResult()
    {
        var placement = new AdaptivePlacementResult(1, 10, DateTimeOffset.UnixEpoch, "Completed", "Done", "Estimated", "A2",
            null, null, "v3", []);

        Assert.Equal("B2", ListeningLevel.For(StudentAt("A1") with { PlacementEvidence = placement, PlacementLevel = "B2" }));
    }

    [Fact]
    public void Level_AnUnmeasuredStudentStartsAtA2()
    {
        // No placement and no ledger level: nobody measured the student.
        Assert.Equal("A2", ListeningLevel.For(StudentAt(null)));
    }

    private static readonly IReadOnlyList<GeneratedListeningQuestion> GoodQuestions =
    [
        Mcq("What did the Egyptians write?"),
        TrueFalse("There is a final answer.", "False"),
        TrueFalse("Freud talked about wishes.", "True", "s4")
    ];

    [Fact]
    public async Task Handle_ReturnsTheCheckedQuizWithTheLibraryTitle()
    {
        var setup = Create(GoodQuestions);

        var quiz = await setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None);

        Assert.Equal(3, quiz.Questions.Count);
        Assert.True(quiz.CoversWholeVideo);
        Assert.Equal(55.5, quiz.CoveredUntilSeconds);
        Assert.Equal("Why do we dream?", quiz.Title);
        Assert.Equal("A dream book", quiz.Questions[0].Options[quiz.Questions[0].CorrectIndex]);
    }

    [Fact]
    public async Task Handle_KeepsTheVideoInTheStudentsRecentListAsSoonAsTheQuizIsReady()
    {
        var setup = Create(GoodQuestions);

        await setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None);

        var row = Assert.Single(setup.Opened);
        Assert.Equal(10, row.StudentId);
        Assert.Equal(VideoId, row.VideoId);
        Assert.Equal(new DateTimeOffset(2026, 11, 16, 9, 0, 0, TimeSpan.Zero), row.LastOpenedAt);
    }

    [Fact]
    public async Task Handle_OpeningTheSameVideoAgainOnlyMovesItsTime()
    {
        var earlier = new DateTimeOffset(2026, 11, 1, 9, 0, 0, TimeSpan.Zero);
        var existing = new StudentListeningVideo { Id = 1, StudentId = 10, VideoId = VideoId, LastOpenedAt = earlier };
        var setup = Create(GoodQuestions, opened: [existing]);

        await setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None);

        Assert.Same(existing, Assert.Single(setup.Opened));
        Assert.True(existing.LastOpenedAt > earlier);
    }

    [Fact]
    public async Task Handle_AnotherStudentsOpenedVideoIsNotReused()
    {
        var other = new StudentListeningVideo { Id = 1, StudentId = 99, VideoId = VideoId, LastOpenedAt = DateTimeOffset.UnixEpoch };
        var setup = Create(GoodQuestions, opened: [other]);

        await setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None);

        Assert.Equal(2, setup.Opened.Count);
        Assert.Equal(DateTimeOffset.UnixEpoch, other.LastOpenedAt);
    }

    [Fact]
    public async Task Handle_WithoutASignedInStudent_RemembersNothingButStillServesTheQuiz()
    {
        var setup = Create(GoodQuestions, signedIn: false);

        var quiz = await setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None);

        Assert.Equal(3, quiz.Questions.Count);
        Assert.Empty(setup.Opened);
    }

    [Fact]
    public async Task Handle_WhenRememberingTheVideoFails_TheQuizIsStillServed()
    {
        var setup = Create(GoodQuestions, failToRemember: true);

        var quiz = await setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None);

        Assert.Equal(3, quiz.Questions.Count);
    }

    [Fact]
    public async Task Handle_TooFewGoodQuestions_FailsAndRemembersNothing()
    {
        var setup = Create([Mcq("Only one good question?"), Mcq("Bad evidence", evidence: "s42")]);

        await Assert.ThrowsAsync<ConflictException>(() =>
            setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None));
        Assert.Empty(setup.Opened);
    }

    [Fact]
    public async Task Handle_QuestionsTheReviewerRejects_NeverReachStudents()
    {
        var setup = Create(
            [.. GoodQuestions, TrueFalse("Some scientists link dreams to memory.", "True", "s5")],
            review: qs => qs
                .Select(q => new ListeningQuestionReview(q.Id, !q.Question.Contains("Freud"), "trivia"))
                .ToList());

        var quiz = await setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None);

        Assert.Equal(3, quiz.Questions.Count);
        Assert.DoesNotContain(quiz.Questions, q => q.Question.Contains("Freud"));
    }

    [Fact]
    public async Task Handle_ReviewerLeavesTooFew_FailsAndRemembersNothing()
    {
        var setup = Create(GoodQuestions, review: qs => [new ListeningQuestionReview(qs[0].Id, true, "ok")]);

        await Assert.ThrowsAsync<ConflictException>(() =>
            setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None));
        Assert.Empty(setup.Opened);
    }

    [Fact]
    public async Task Handle_AsksForExtraQuestionsSoWeakOnesCanBeDropped()
    {
        var setup = Create(GoodQuestions);

        await setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None);

        // 49 s of video at B1 -> 3 or 4 questions needed (the level moves the count), always 3 more asked for.
        var asked = Assert.Single(setup.Ai.Invocations, i => i.Method.Name == nameof(IListeningQuizWriter.GenerateAsync));
        var candidates = (int)asked.Arguments[2];
        Assert.Contains(candidates, new[] { 6, 7 });
        Assert.Equal(candidates, ((ListeningDifficultyMix)asked.Arguments[4]).Total);
    }

    [Fact]
    public async Task Handle_PassesTheDrawnDifficultyMixToTheAi()
    {
        var setup = Create(GoodQuestions, studentLevel: "C1", random: new Random(7));

        await setup.Handler.Handle(new GetListeningQuizQuery(VideoId), CancellationToken.None);

        var asked = Assert.Single(setup.Ai.Invocations, i => i.Method.Name == nameof(IListeningQuizWriter.GenerateAsync));
        var mix = (ListeningDifficultyMix)asked.Arguments[4];
        Assert.Equal((int)asked.Arguments[2], mix.Total);
        Assert.True(mix.Hard >= mix.Easy, "an advanced student gets mostly harder questions");
    }

    [Fact]
    public void Plan_CountFollowsTheVideoLengthAndMovesWithTheLevel()
    {
        for (var seed = 0; seed < 200; seed++)
        {
            // 5 minutes of video -> 6 by length alone.
            var beginner = ListeningQuizPlanner.Create("A2", 300, new Random(seed));
            var intermediate = ListeningQuizPlanner.Create("B1", 300, new Random(seed));
            var advanced = ListeningQuizPlanner.Create("C1", 300, new Random(seed));

            Assert.InRange(beginner.QuestionCount, 3, 5);        // capped: beginners tire sooner
            Assert.InRange(intermediate.QuestionCount, 5, 7);
            Assert.InRange(advanced.QuestionCount, 6, 7);
            Assert.All(new[] { beginner, intermediate, advanced }, p =>
            {
                Assert.Equal(p.QuestionCount + 3, p.CandidateCount);
                Assert.Equal(p.CandidateCount, p.Mix.Total);
            });
        }
    }

    [Fact]
    public void Plan_NeverGoesBelowTheMinimumOrAboveTheMaximum()
    {
        for (var seed = 0; seed < 200; seed++)
        {
            Assert.Equal(ListeningQuizRules.MinQuestions, ListeningQuizPlanner.Create("A1", 20, new Random(seed)).QuestionCount);
            Assert.Equal(ListeningQuizRules.MaxQuestions, ListeningQuizPlanner.Create("C2", 3600, new Random(seed)).QuestionCount);
        }
    }

    [Fact]
    public void Plan_IsRandomButTheSameForTheSameSeed()
    {
        var first = ListeningQuizPlanner.Create("B1", 300, new Random(3));
        var again = ListeningQuizPlanner.Create("B1", 300, new Random(3));
        var differentPlans = Enumerable.Range(0, 50).Select(s => ListeningQuizPlanner.Create("B1", 300, new Random(s))).Distinct().Count();

        Assert.Equal(first, again);
        Assert.True(differentPlans > 1, "the plan must vary between starts");
    }

    [Fact]
    public void Plan_DifficultyShiftsFromEasyToHardAsTheLevelRises()
    {
        static (double Easy, double Hard) Share(string level)
        {
            var mixes = Enumerable.Range(0, 2000).Select(s => ListeningQuizPlanner.Create(level, 300, new Random(s)).Mix).ToList();
            var total = (double)mixes.Sum(m => m.Total);
            return (mixes.Sum(m => m.Easy) / total, mixes.Sum(m => m.Hard) / total);
        }

        var a2 = Share("A2");
        var b1 = Share("B1");
        var b2 = Share("B2");
        var c1 = Share("C1");

        Assert.True(a2.Easy > b1.Easy && b1.Easy > b2.Easy && b2.Easy > c1.Easy);
        Assert.True(a2.Hard < b1.Hard && b1.Hard < b2.Hard && b2.Hard < c1.Hard);
        Assert.True(a2.Easy > 0.5, "a beginner's quiz is mostly easy");
        Assert.True(c1.Hard > 0.4, "an advanced student's quiz is mostly hard");
    }

    [Fact]
    public void Level_IsTheListeningSkillLevelNotTheOverallOne()
    {
        var student = StudentAt("C1") with
        {
            PlacementLevel = "C1",
            SkillLevels =
            [
                new("Speaking", "C1", null, "Solid", 0.9m, 1m, "SpeakingAssessment", null),
                new("Listening", "B1", null, "Developing", 0.5m, 0.6m, "Placement", null)
            ]
        };

        Assert.Equal("B1", ListeningLevel.For(student));
    }

    [Fact]
    public void Level_TheLedgersListeningLevelBeatsThePlacementTestsListeningPart()
    {
        var placement = new AdaptivePlacementResult(1, 10, DateTimeOffset.UnixEpoch, "Completed", "Done", "Estimated", "B1",
            null, null, "v1", [new PlacementSkillEvidence(2, "Listening", 8, 6, 8, "B2", [])]);
        var student = StudentAt("A2") with
        {
            PlacementEvidence = placement,
            SkillLevels = [new("Listening", "C1", null, "Solid", 0.9m, 1m, "MentorGrade", null)]
        };

        Assert.Equal("C1", ListeningLevel.For(student));
    }

    [Fact]
    public void Level_AListeningSkillWithoutALevelFallsBackToTheOverallLevel()
    {
        var student = StudentAt("B2") with { SkillLevels = [new("Listening", null, null, "NoData", null, 0m, null, null)] };

        Assert.Equal("B2", ListeningLevel.For(student));
    }

    [Fact]
    public void KeepApproved_DropsRejectedAndUnmentionedQuestions()
    {
        var checkedQs = ListeningQuizRules.Check(GoodQuestions, Sentences, VideoId, 8);

        var kept = ListeningQuizRules.KeepApproved(checkedQs,
        [
            new("q1", true, "ok"),
            new("q2", false, "trivia")
            // q3 not mentioned at all
        ]);

        Assert.Equal(["q1"], kept.Select(q => q.Id));
    }

    [Fact]
    public void PickSpread_KeepsQuestionsEvenlyOverTheVideo()
    {
        var many = Enumerable.Range(0, 9)
            .Select(i => new ListeningQuizQuestionDto($"x{i}", "true_false", $"Q{i}", ["True", "False"], 0, "why", "e", i * 30, i * 30 + 5))
            .ToList();

        var picked = ListeningQuizRules.PickSpread(many, 3);

        Assert.Equal([0d, 120d, 240d], picked.Select(q => q.StartSeconds));
        Assert.Equal(["q1", "q2", "q3"], picked.Select(q => q.Id));
    }

    [Fact]
    public void Check_DropsQuestionsTheAiWroteInVietnamese()
    {
        // Seen live at A2: the whole quiz came back in Vietnamese, options included.
        var questions = ListeningQuizRules.Check(
        [
            TrueFalse("Người Ai Cập đã viết một cuốn sách về giấc mơ.", "True"),
            new GeneratedListeningQuestion("multiple_choice", "What did the Egyptians write?",
                ["Một cuốn sách", "A map", "A song", "A calendar"], 0, ["s2"], "Vì..."),
            Mcq("What did the Egyptians write?")
        ], Sentences, VideoId, 8);

        Assert.Equal(["What did the Egyptians write?"], questions.Select(q => q.Question));
        Assert.Equal("A dream book", questions[0].Options[questions[0].CorrectIndex]);
        Assert.False(ListeningQuizRules.LooksVietnamese("I'd like a café au lait, please."));
    }

    [Fact]
    public void Check_DropsMultipleChoiceThatContainsItsOwnAnswer()
    {
        var questions = ListeningQuizRules.Check(
            [Mcq("The Egyptians wrote a dream book: what did they write?")], Sentences, VideoId, 8);

        Assert.Empty(questions);
    }

    [Theory]
    [InlineData("")]
    [InlineData("not-a-video-id")]
    public void Validator_RejectsAnythingThatIsNotAVideoId(string id)
    {
        Assert.False(new GetListeningQuizQueryValidator().Validate(new GetListeningQuizQuery(id)).IsValid);
    }
}
