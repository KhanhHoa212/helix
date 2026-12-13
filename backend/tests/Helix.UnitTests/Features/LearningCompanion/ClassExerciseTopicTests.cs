using System.Text.Json;
using Helix.Application.Common.Notifications;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.Grades.Commands.ReturnGrade;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.ClassExercises;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.LearningCompanion;

/// <summary>
/// Class exercises in the learning profile (slice 4.3): a published exercise is tagged with topics automatically, and a returned grade
/// records the graded questions that carry a topic, never the mentor's total.
/// </summary>
public class ClassExerciseTopicTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 20, 3, 0, 0, TimeSpan.Zero);
    private const long AssignmentId = 20;
    private const long StudentId = 3;

    private static ExerciseQuestionDto Choice(string id, string prompt = "She ___ to school yesterday.", string answer = "b") =>
        new(id, "SingleChoice", prompt, "", [new("a", "go"), new("b", "went"), new("c", "goes")], [answer], 1m, 1);

    private static ExerciseQuestionDto Essay(string id) => new(id, "Essay", "Write about your weekend.", "", [], [], 5m, 1);

    private static ExerciseQuestionTopic Tag(ExerciseQuestionDto question, string? topic, DateTimeOffset? checkedAt = null) => new()
    {
        AssignmentId = AssignmentId, QuestionId = question.Id, QuestionHash = QuestionHasher.ComputeHash(question), TopicCode = topic,
        Model = "gemini-test", CheckedAt = checkedAt ?? Now.AddDays(-1),
    };

    // ---- What the tagger sees and what is kept of its answer ----

    [Fact]
    public void Taggable_HoldsOnlySpecificGrammarVocabularyAndReadingTopics()
    {
        Assert.NotEmpty(ClassExerciseTopics.Taggable);
        Assert.All(ClassExerciseTopics.Taggable, topic =>
        {
            Assert.Contains(topic.Skill, new[] { CompanionSkills.Grammar, CompanionSkills.Vocabulary, CompanionSkills.Reading });
            Assert.True(LearningTopics.IsSpecific(topic.Code));
        });
        Assert.Contains("grammar.past", ClassExerciseTopics.AnswerCodes);
        Assert.Contains(ClassExerciseTopics.NoTopic, ClassExerciseTopics.AnswerCodes);
        Assert.DoesNotContain(LearningTopics.GrammarOther, ClassExerciseTopics.AnswerCodes);
    }

    [Fact]
    public void Read_CodesThatAreNotTaggable_LeaveTheQuestionWithoutATopic()
    {
        var questions = new[] { "q1", "q2", "q3", "q4", "q5" }.Select(id => ClassExerciseTopics.ForTagger(Choice(id))).ToList();
        var reply = new ExerciseTopicReply([
            new("q1", "grammar.past"), new("q2", "grammar.other"), new("q3", ClassExerciseTopics.NoTopic), new("q4", "sound./θ/"),
            new("q5", " GRAMMAR.PAST "), new("ghost", "grammar.future")]);

        var topics = ClassExerciseTopics.Read(reply, questions);

        Assert.Equal(["q1", "q2", "q3", "q4", "q5"], topics.Keys.Order());
        Assert.Equal("grammar.past", topics["q1"]);
        Assert.Null(topics["q2"]);
        Assert.Null(topics["q3"]);
        Assert.Null(topics["q4"]);
        Assert.Equal("grammar.past", topics["q5"]);
    }

    [Fact]
    public void Read_QuestionNamedTwiceOrLeftOut_HasNoTopic()
    {
        var questions = new[] { "q1", "q2" }.Select(id => ClassExerciseTopics.ForTagger(Choice(id))).ToList();

        var topics = ClassExerciseTopics.Read(new ExerciseTopicReply([new("q1", "grammar.past"), new("q1", "grammar.future")]), questions);

        Assert.Null(topics["q1"]);
        Assert.Null(topics["q2"]);
        Assert.All(ClassExerciseTopics.Read(null, questions).Values, Assert.Null);
    }

    [Fact]
    public void ForTagger_ChoiceQuestion_GivesTheAcceptedOptionInWordsAndCutsLongTexts()
    {
        var question = Choice("q1") with { Context = new string('x', 2000) };

        var seen = ClassExerciseTopics.ForTagger(question);

        Assert.Equal(["went"], seen.Answers);
        Assert.Equal(["go", "went", "goes"], seen.Options);
        Assert.True(seen.Context!.Length <= 501);
        var prompt = ClassExerciseTopics.Prompt([seen]);
        Assert.Contains("[id q1]", prompt);
        Assert.Contains("grammar.past", prompt);
        Assert.DoesNotContain("grammar.other", prompt);
    }

    // ---- Tagging a published exercise ----

    private sealed class TagFixture
    {
        public List<AssignmentExercise> Exercises { get; } = [];
        public List<ExerciseQuestionTopic> Topics { get; } = [];
        public Mock<IApplicationDbContext> Context { get; } = MockDbSetFactory.CreateContext();
        public Mock<IExerciseTopicTagger> Tagger { get; } = new();
        public List<IReadOnlyList<ExerciseTopicQuestion>> Calls { get; } = [];
        public int Saves { get; private set; }

        public TagFixture(IReadOnlyList<ExerciseQuestionDto> questions, AssignmentStatus status = AssignmentStatus.Published,
            bool schema = true, Func<ExerciseTopicQuestion, string?>? topicOf = null, bool fail = false)
        {
            var assignment = new Assignment { Id = AssignmentId, Status = status, UpdatedAt = Now.AddHours(-1) };
            Exercises.Add(new AssignmentExercise
            {
                AssignmentId = AssignmentId, Assignment = assignment, Status = "approved", UpdatedAt = Now.AddHours(-1),
                DraftJson = ExerciseJson.Write(new ExerciseDraftDto(questions)),
            });
            var topics = MockDbSetFactory.Create(Topics);
            topics.Setup(s => s.Remove(It.IsAny<ExerciseQuestionTopic>())).Callback<ExerciseQuestionTopic>(row => Topics.Remove(row));
            Context.SetupGet(c => c.AssignmentExercises).Returns(MockDbSetFactory.Create(Exercises).Object);
            Context.SetupGet(c => c.ExerciseQuestionTopics).Returns(topics.Object);
            Context.Setup(c => c.HasExerciseTopicSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(schema);
            Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).Callback(() => Saves++).ReturnsAsync(1);
            Tagger.Setup(t => t.TagAsync(It.IsAny<IReadOnlyList<ExerciseTopicQuestion>>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync((IReadOnlyList<ExerciseTopicQuestion> sent, CancellationToken _) =>
                {
                    Calls.Add(sent);
                    return fail
                        ? ExerciseTopicTagging.Failed("gemini-test", "AI_UNAVAILABLE")
                        : new ExerciseTopicTagging("gemini-test",
                            sent.ToDictionary(q => q.Id, q => topicOf is null ? "grammar.past" : topicOf(q)), null);
                });
        }

        public Task<ExerciseTopicTagOutcome> Tag()
        {
            var clock = new Mock<IDateTimeService>();
            clock.SetupGet(c => c.UtcNow).Returns(Now.UtcDateTime);
            return new TagExerciseTopicsCommandHandler(Context.Object, Tagger.Object, clock.Object)
                .Handle(new TagExerciseTopicsCommand(AssignmentId), CancellationToken.None);
        }
    }

    [Fact]
    public async Task Tag_NewExercise_SendsTheGradedQuestionsInOneCallAndKeepsEssaysWithoutATopic()
    {
        var fixture = new TagFixture([Choice("q1"), Choice("q2"), Essay("q3")],
            topicOf: q => q.Id == "q2" ? null : "grammar.past");

        var outcome = await fixture.Tag();

        Assert.Equal(ExerciseTopicTagOutcome.Tagged, outcome);
        Assert.Equal(["q1", "q2"], Assert.Single(fixture.Calls).Select(q => q.Id));
        Assert.Equal(1, fixture.Saves);
        Assert.Equal(3, fixture.Topics.Count);
        Assert.Equal("grammar.past", fixture.Topics.Single(t => t.QuestionId == "q1").TopicCode);
        Assert.Null(fixture.Topics.Single(t => t.QuestionId == "q2").TopicCode);
        var essay = fixture.Topics.Single(t => t.QuestionId == "q3");
        Assert.Null(essay.TopicCode);
        Assert.Null(essay.Model);
        Assert.All(fixture.Topics, t => Assert.Equal(Now, t.CheckedAt));
    }

    [Fact]
    public async Task Tag_QuestionsTaggedAsTheyAreNow_AreNotSentAgainAndOnlyConfirmed()
    {
        var q1 = Choice("q1");
        var fixture = new TagFixture([q1]);
        fixture.Topics.Add(Tag(q1, "grammar.future"));

        var outcome = await fixture.Tag();

        Assert.Equal(ExerciseTopicTagOutcome.Unchanged, outcome);
        Assert.Empty(fixture.Calls);
        var row = Assert.Single(fixture.Topics);
        Assert.Equal("grammar.future", row.TopicCode);
        Assert.Equal(Now, row.CheckedAt);
    }

    [Fact]
    public async Task Tag_EditedQuestion_IsTaggedAgainAndARemovedQuestionLosesItsRow()
    {
        var before = Choice("q1", prompt: "I ___ a student.");
        var after = Choice("q1", prompt: "They ___ football tomorrow.");
        var fixture = new TagFixture([after], topicOf: _ => "grammar.future");
        fixture.Topics.Add(Tag(before, "grammar.be-have-there"));
        fixture.Topics.Add(Tag(Choice("gone"), "grammar.past"));

        var outcome = await fixture.Tag();

        Assert.Equal(ExerciseTopicTagOutcome.Tagged, outcome);
        Assert.Equal(["q1"], Assert.Single(fixture.Calls).Select(q => q.Id));
        var row = Assert.Single(fixture.Topics);
        Assert.Equal("grammar.future", row.TopicCode);
        Assert.Equal(QuestionHasher.ComputeHash(after), row.QuestionHash);
    }

    [Fact]
    public async Task Tag_AiCallFails_SavesNothingSoTheNextPassTriesAgain()
    {
        var fixture = new TagFixture([Choice("q1")], fail: true);

        var outcome = await fixture.Tag();

        Assert.Equal(ExerciseTopicTagOutcome.Failed, outcome);
        Assert.Empty(fixture.Topics);
        Assert.Equal(0, fixture.Saves);
    }

    [Fact]
    public async Task Tag_LongExercise_IsSentInSeveralCalls()
    {
        var questions = Enumerable.Range(1, ClassExerciseTopics.MaxQuestionsPerCall + 1).Select(i => Choice($"q{i}", $"Question {i} ___.")).ToList();
        var fixture = new TagFixture(questions);

        await fixture.Tag();

        Assert.Equal([ClassExerciseTopics.MaxQuestionsPerCall, 1], fixture.Calls.Select(c => c.Count));
        Assert.Equal(questions.Count, fixture.Topics.Count);
    }

    [Theory]
    [InlineData(AssignmentStatus.Draft, true)]
    [InlineData(AssignmentStatus.Published, false)]
    public async Task Tag_DraftExerciseOrMissingTable_DoesNothing(AssignmentStatus status, bool schema)
    {
        var fixture = new TagFixture([Choice("q1")], status, schema);

        var outcome = await fixture.Tag();

        Assert.Equal(ExerciseTopicTagOutcome.Skipped, outcome);
        Assert.Empty(fixture.Calls);
        Assert.Empty(fixture.Topics);
    }

    // The user decided on 13 Dec 2026 (Vietnam) that exercises from then on are tagged; PostgreSQL takes the instant only in UTC.
    [Fact]
    public void TaggingSince_IsTheStartOf13DecemberInVietnamInUtc()
    {
        Assert.Equal(TimeSpan.Zero, ClassExerciseTopics.TaggingSince.Offset);
        Assert.Equal(new DateTimeOffset(2026, 12, 13, 0, 0, 0, TimeSpan.FromHours(7)), ClassExerciseTopics.TaggingSince);
    }

    [Fact]
    public async Task PendingAsync_FindsPublishedExercisesNotCheckedSinceTheyLastChanged()
    {
        var since = ClassExerciseTopics.TaggingSince;
        AssignmentExercise Exercise(long id, AssignmentStatus status, DateTimeOffset changed) => new()
        {
            AssignmentId = id, Status = "approved", DraftJson = "{}", UpdatedAt = changed,
            Assignment = new Assignment { Id = id, Status = status, UpdatedAt = changed },
        };
        var exercises = new List<AssignmentExercise>
        {
            Exercise(1, AssignmentStatus.Published, since.AddDays(2)),   // never tagged
            Exercise(2, AssignmentStatus.Draft, since.AddDays(2)),       // not published
            Exercise(3, AssignmentStatus.Published, since.AddDays(-1)),  // published before tagging started
            Exercise(4, AssignmentStatus.Closed, since.AddDays(3)),      // edited after it was tagged
            Exercise(5, AssignmentStatus.Published, since.AddDays(3)),   // tagged as it is
        };
        var topics = new List<ExerciseQuestionTopic>
        {
            new() { AssignmentId = 4, QuestionId = "q1", QuestionHash = "h", CheckedAt = since.AddDays(1) },
            new() { AssignmentId = 5, QuestionId = "q1", QuestionHash = "h", CheckedAt = since.AddDays(4) },
        };
        var context = MockDbSetFactory.CreateContext();
        context.SetupGet(c => c.AssignmentExercises).Returns(MockDbSetFactory.Create(exercises).Object);
        context.SetupGet(c => c.ExerciseQuestionTopics).Returns(MockDbSetFactory.Create(topics).Object);

        var pending = await ClassExerciseTopics.PendingAsync(context.Object, since, 10, CancellationToken.None);

        Assert.Equal([1L, 4L], pending);
    }

    // ---- Returning a grade ----

    private sealed class ReturnFixture
    {
        public List<StudentLearningEvidence> Ledger { get; } = [];
        public List<ExerciseQuestionTopic> Topics { get; } = [];
        public Submission Submission { get; }
        public Mock<IApplicationDbContext> Context { get; } = MockDbSetFactory.CreateContext();

        public ReturnFixture(IReadOnlyList<ExerciseQuestionDto>? questions, IReadOnlyList<ExerciseAnswerDto> answers, bool topicSchema = true)
        {
            var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
            var assignment = new Assignment
            {
                Id = AssignmentId, ClassId = 10, Class = new Class { Id = 10, MentorId = mentor.Id }, MaxScore = 10, Title = "Unit 3 homework",
            };
            var exercises = questions is null ? new List<AssignmentExercise>() :
            [
                new AssignmentExercise { AssignmentId = AssignmentId, Status = "approved", DraftJson = ExerciseJson.Write(new ExerciseDraftDto(questions)) },
            ];
            var grades = new List<Grade>();
            Submission = new Submission
            {
                Id = 1, AssignmentId = AssignmentId, Assignment = assignment, StudentId = StudentId, Status = SubmissionStatus.Graded,
                SubmittedAt = Now.AddDays(-2), UpdatedAt = Now.AddHours(-3), Grades = grades,
                ExerciseAnswersJson = ExerciseJson.Write(answers.ToList()),
            };
            grades.Add(new Grade { Id = 5, SubmissionId = 1, Submission = Submission, Score = 9, Feedback = "Good", IsCurrent = true, GradedBy = 2 });

            Context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
            Context.SetupGet(c => c.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> { Submission }).Object);
            Context.SetupGet(c => c.Grades).Returns(MockDbSetFactory.Create(grades).Object);
            Context.SetupGet(c => c.Notifications).Returns(MockDbSetFactory.Create(new List<Notification>()).Object);
            Context.SetupGet(c => c.ExerciseQuestionTopics).Returns(MockDbSetFactory.Create(Topics).Object);
            Context.SetupGet(c => c.AssignmentExercises).Returns(MockDbSetFactory.Create(exercises).Object);
            Context.SetupGet(c => c.LearningEvidenceLedger).Returns(MockDbSetFactory.Create(Ledger).Object);
            Context.SetupGet(c => c.StudentAiMemories).Returns(MockDbSetFactory.Create(new List<StudentAiMemory>()).Object);
            Context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea>()).Object);
            Context.Setup(c => c.HasExerciseTopicSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(topicSchema);
            Context.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
            Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }

        public async Task Return()
        {
            var user = new Mock<ICurrentUserService>();
            user.SetupGet(u => u.IsAuthenticated).Returns(true);
            user.SetupGet(u => u.UserId).Returns("2");
            var clock = new Mock<IDateTimeService>();
            clock.SetupGet(c => c.UtcNow).Returns(Now.UtcDateTime);
            await new ReturnGradeCommandHandler(Context.Object, user.Object, clock.Object,
                    new AppNotificationPublisher(Context.Object, clock.Object, NullLogger<AppNotificationPublisher>.Instance))
                .Handle(new ReturnGradeCommand(Submission.Id, Submission.UpdatedAt), CancellationToken.None);
        }

        public IEnumerable<StudentLearningEvidence> Skills => Ledger.Where(e => e.DetailTag is null);
        public StudentLearningEvidence TopicRow(string code) => Ledger.Single(e => e.DetailTag == code);
    }

    private static (int Answered, int Correct) Counts(StudentLearningEvidence row)
    {
        using var doc = JsonDocument.Parse(row.DetailJson!);
        return (doc.RootElement.GetProperty("answered").GetInt32(), doc.RootElement.GetProperty("correct").GetInt32());
    }

    [Fact]
    public async Task Return_TaggedExercise_RecordsEachSkillAndTopicFromTheGradedQuestionsNeverTheTotal()
    {
        var past = new[] { Choice("p1", "I ___ there.", "b"), Choice("p2", "We ___ late.", "b"), Choice("p3", "He ___ it.", "b"), Choice("p4", "You ___ up.", "b") };
        var word = Choice("v1", "Pick the word for a place to sleep.", "a");
        var fixture = new ReturnFixture([.. past, word],
            [new("p1", "a"), new("p2", "a"), new("p3", "c"), new("p4", "b"), new("v1", "a")]);
        fixture.Topics.AddRange(past.Select(q => Tag(q, "grammar.past")));
        fixture.Topics.Add(Tag(word, "vocab.theme.home-school"));

        await fixture.Return();

        Assert.Equal(SubmissionStatus.Returned, fixture.Submission.Status);
        Assert.All(fixture.Ledger, e =>
        {
            Assert.Equal(EvidenceSources.ClassExercise, e.Source);
            Assert.Equal(StudentId, e.StudentId);
            Assert.Equal(Now.AddDays(-2), e.OccurredAt);
        });
        var grammar = fixture.Skills.Single(e => e.Skill == CompanionSkills.Grammar);
        Assert.Equal(nameof(EvidenceFinality.Provisional), grammar.Finality);
        Assert.Equal(0.25m, grammar.ScoreRatio);   // 1 of 4 right, whatever the mentor's 9/10 says
        Assert.Equal(0.6m, grammar.Weight);
        var vocabulary = fixture.Skills.Single(e => e.Skill == CompanionSkills.Vocabulary);
        Assert.Equal(nameof(EvidenceFinality.Engagement), vocabulary.Finality);   // one answer is too few to score
        Assert.Equal((4, 1), Counts(fixture.TopicRow("grammar.past")));
        Assert.Equal((1, 1), Counts(fixture.TopicRow("vocab.theme.home-school")));
        Assert.Equal(4, fixture.Ledger.Count);
    }

    [Fact]
    public async Task Return_UntaggedEditedAndEssayQuestions_AreLeftOut()
    {
        var tagged = Choice("t1");
        var edited = Choice("e1", "Old prompt ___.");
        var untagged = Choice("u1");
        var essay = Essay("s1");
        var fixture = new ReturnFixture([tagged, edited with { Prompt = "New prompt ___." }, untagged, essay],
            [new("t1", "a"), new("e1", "a"), new("u1", "a"), new("s1", "My weekend was fine.")]);
        fixture.Topics.Add(Tag(tagged, "grammar.past"));
        fixture.Topics.Add(Tag(edited, "grammar.past"));
        fixture.Topics.Add(Tag(untagged, null));

        await fixture.Return();

        Assert.Equal((1, 0), Counts(fixture.TopicRow("grammar.past")));
        Assert.Equal(nameof(EvidenceFinality.Engagement), Assert.Single(fixture.Skills).Finality);
    }

    [Fact]
    public async Task Return_SameSubmissionReturnedAgainAfterARegrade_RecordsNothingNew()
    {
        var questions = new[] { Choice("q1"), Choice("q2", "B ___."), Choice("q3", "C ___.") };
        var fixture = new ReturnFixture(questions, [new("q1", "b"), new("q2", "b"), new("q3", "a")]);
        fixture.Topics.AddRange(questions.Select(q => Tag(q, "grammar.past")));
        await fixture.Return();
        var first = fixture.Ledger.Count;

        fixture.Submission.Status = SubmissionStatus.Graded;
        await fixture.Return();

        Assert.Equal(2, first);
        Assert.Equal(first, fixture.Ledger.Count);
    }

    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task Return_NoExerciseOrNoTopicTable_ReturnsTheGradeWithoutEvidence(bool exercise, bool topicSchema)
    {
        var question = Choice("q1");
        var fixture = new ReturnFixture(exercise ? [question] : null, [new("q1", "b")], topicSchema);
        fixture.Topics.Add(Tag(question, "grammar.past"));

        await fixture.Return();

        Assert.Equal(SubmissionStatus.Returned, fixture.Submission.Status);
        Assert.Empty(fixture.Ledger);
    }

    // ---- The topics and the policy ----

    [Fact]
    public void WeakTopics_ThreeOfFourWrongInAClassExercise_NeedsReview()
    {
        var topics = WeakTopicReader.Build([], [new TopicResult(EvidenceSources.ClassExercise, "grammar.past", 4, 1, Now.AddDays(-1))], Now);

        var past = Assert.Single(topics);
        Assert.True(past.NeedsReview);
        Assert.Equal((4, 1), (past.ClassExercise.Answered, past.ClassExercise.Correct));
        Assert.Equal(4, past.Answered);
        Assert.True(past.Priority > 0);
    }

    [Fact]
    public async Task WeakTopicAnswers_ReadTheTopicRowsOfReturnedClassExercises()
    {
        var context = MockDbSetFactory.CreateContext();
        context.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        context.SetupGet(c => c.LearningEvidenceLedger).Returns(MockDbSetFactory.Create(new List<StudentLearningEvidence>
        {
            new()
            {
                StudentId = StudentId, Source = EvidenceSources.ClassExercise, SourceRef = "exercise:1:grammar.past", Skill = CompanionSkills.Grammar,
                Finality = nameof(EvidenceFinality.Engagement), DetailTag = "grammar.past", DetailJson = "{\"answered\":4,\"correct\":1}",
                OccurredAt = Now.AddDays(-2), IdempotencyKey = "class-exercise:1:topic:grammar.past",
            },
        }).Object);

        var read = await WeakTopicReader.AnswersAsync(context.Object, StudentId, Now, null, new Dictionary<int, string?>(), CancellationToken.None);

        var result = Assert.Single(read.Results);
        Assert.Equal((EvidenceSources.ClassExercise, "grammar.past", 4, 1), (result.Source, result.Topic, result.Answered, result.Correct));
    }

    [Fact]
    public void Policy_ClassExerciseCountsLikePracticeAndAMentorTotalCanNoLongerBeRecorded()
    {
        Assert.Equal(0.6m, CompanionEvidencePolicy.Default.WeightFor(EvidenceSources.ClassExercise, EvidenceFinality.Provisional));
        Assert.Null(CompanionEvidencePolicy.Default.WeightFor(EvidenceSources.ClassExercise, EvidenceFinality.Final));
        Assert.Null(CompanionEvidencePolicy.Default.WeightFor("MentorGrade", EvidenceFinality.Final));
        Assert.True(LearningEvidence.IsTopicDetailRow(EvidenceSources.ClassExercise, "grammar.past", EvidenceFinality.Engagement));
        Assert.False(LearningEvidence.IsTopicDetailRow(EvidenceSources.ClassExercise, null, EvidenceFinality.Engagement));
    }
}
