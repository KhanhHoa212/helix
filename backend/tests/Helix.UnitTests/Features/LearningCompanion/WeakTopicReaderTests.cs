using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.SelfStudy;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;
using System.Text.Json;

namespace Helix.UnitTests.Features.LearningCompanion;

/// <summary>
/// One reading of how the student does on each topic, from everything that names one: self-study, the latest placement test, the open
/// speaking mistakes and the mistake reviews (learning-profile plan 3.6, slice 2.4).
/// </summary>
public class WeakTopicReaderTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 12, 3, 0, 0, TimeSpan.Zero);

    private static AiRecordedMistakeItem Said(string topic, int times, int daysAgo, string status = "Reviewing") => new()
    {
        Id = $"{topic}-{times}-{daysAgo}", MistakeType = "Grammar", GrammarRuleTag = "tag", TopicCode = topic, MasteryStatus = status,
        OccurrenceCount = times, LastSeenAt = Now.AddDays(-daysAgo), CreatedAt = Now.AddDays(-daysAgo),
    };

    private static TopicResult Answer(string source, bool correct, int daysAgo = 0, string topic = "grammar.past") =>
        new(source, topic, 1, correct ? 1 : 0, Now.AddDays(-daysAgo));

    private static List<WeakTopic> Build(IEnumerable<AiRecordedMistakeItem> said, params TopicResult[] results) =>
        WeakTopicReader.Build(said, results, Now);

    private static WeakTopic Only(IEnumerable<AiRecordedMistakeItem> said, params TopicResult[] results) => Assert.Single(Build(said, results));

    // ---- when a topic needs review

    [Fact]
    public void Build_TopicSaidWrongTwiceInTheLast30Days_NeedsReview()
    {
        var topic = Only([Said("grammar.past", 2, daysAgo: 3)]);

        Assert.Equal(LearningTopics.Find("grammar.past"), topic.Topic);
        Assert.Equal(new TopicSpeaking(2, 2, Now.AddDays(-3)), topic.Speaking);
        Assert.True(topic.NeedsReview);
    }

    [Fact]
    public void Build_TopicSaidWrongOnce_DoesNotNeedReviewYet() =>
        Assert.False(Only([Said("grammar.past", 1, daysAgo: 0)]).NeedsReview);

    [Fact]
    public void Build_TopicLastSaidWrongMoreThan30DaysAgo_DoesNotNeedReview()
    {
        var topic = Only([Said("grammar.past", 3, daysAgo: 31)]);

        Assert.Equal(new TopicSpeaking(3, 0, Now.AddDays(-31)), topic.Speaking);
        Assert.False(topic.NeedsReview);
    }

    // The times it was made are kept: only those of the last 30 days count, not every time a mistake made again lately was ever made.
    [Fact]
    public void Build_OnlyTheTimesOfTheLast30DaysCount_WhenTheyAreKept()
    {
        var said = Said("grammar.past", 3, daysAgo: 2);
        said.SeenAt = [Now.AddDays(-2), Now.AddDays(-40), Now.AddDays(-60)];

        var topic = Only([said]);

        Assert.Equal(new TopicSpeaking(3, 1, Now.AddDays(-2)), topic.Speaking);
        Assert.False(topic.NeedsReview);
    }

    [Fact]
    public void Build_TwoKeptTimesInTheLast30Days_NeedReview()
    {
        var said = Said("grammar.past", 2, daysAgo: 1);
        said.SeenAt = [Now.AddDays(-1), Now.AddDays(-29)];

        Assert.True(Only([said]).NeedsReview);
    }

    [Fact]
    public void Build_MasteredMistake_SaysNothingAboutItsTopic() =>
        Assert.Empty(Build([Said("grammar.past", 5, daysAgo: 0, status: "Mastered")]));

    [Fact]
    public void Build_ThreeAnswersFromAnySourceUnder60PercentRight_NeedReview()
    {
        var topic = Only([],
            Answer(EvidenceSources.SelfStudy, correct: true), Answer(EvidenceSources.Placement, correct: false),
            new TopicResult(EvidenceSources.Workout, "grammar.past", 1, 0, Now));

        Assert.Equal((1, 1), (topic.SelfStudy.Answered, topic.SelfStudy.Correct));
        Assert.Equal((1, 0), (topic.Placement.Answered, topic.Placement.Correct));
        Assert.Equal((1, 0), (topic.Workout.Answered, topic.Workout.Correct));
        Assert.Equal((3, 1), (topic.Answered, topic.Correct));
        Assert.True(topic.NeedsReview);
    }

    [Fact]
    public void Build_TwoOfThreeRight_DoesNotNeedReview() =>
        Assert.False(Only([],
            Answer(EvidenceSources.SelfStudy, true), Answer(EvidenceSources.SelfStudy, true), Answer(EvidenceSources.SelfStudy, false)).NeedsReview);

    [Fact]
    public void Build_TwoWrongAnswers_AreTooFewToJudge() =>
        Assert.False(Only([], Answer(EvidenceSources.Placement, false), Answer(EvidenceSources.Placement, false)).NeedsReview);

    // ---- priority

    // Times said × 0.5^(days/21), plus each wrong answer × its source's weight (self-study 0.4, placement 1.0, review 0.4) × 0.5^(days/21).
    [Fact]
    public void Build_Priority_AddsTimesSaidAndWrongAnswers_FadingByHalfEvery21Days()
    {
        var topic = Only([Said("grammar.past", 2, daysAgo: 0)],
            Answer(EvidenceSources.Placement, correct: false),
            Answer(EvidenceSources.SelfStudy, correct: false, daysAgo: 21),
            new TopicResult(EvidenceSources.Workout, "grammar.past", 2, 1, Now));

        Assert.Equal(2 + 1.0 + 0.2 + 0.4, topic.Priority, precision: 9);
    }

    // D7: a right answer in self-study shows the student recognises the point, not that they say it right, so it lowers the topic but
    // never takes away more than half of what the student said wrong, and the topic still needs review.
    [Fact]
    public void Build_RightSelfStudyAnswers_LowerATopicSaidWrong_ByHalfAtMost()
    {
        var topic = Only([Said("grammar.past", 2, daysAgo: 0)],
            Enumerable.Range(0, 10).Select(_ => Answer(EvidenceSources.SelfStudy, correct: true)).ToArray());

        Assert.Equal(1.0, topic.Priority, precision: 9);
        Assert.True(topic.NeedsReview);
    }

    [Fact]
    public void Build_RightSelfStudyAnswers_OffsetWrongOnes_ButOtherRightAnswersDoNot()
    {
        Assert.Equal(0, Only([], Answer(EvidenceSources.SelfStudy, false), Answer(EvidenceSources.SelfStudy, true)).Priority, precision: 9);
        Assert.Equal(1.0, Only([], Answer(EvidenceSources.Placement, false), Answer(EvidenceSources.Placement, true)).Priority, precision: 9);
    }

    [Fact]
    public void Build_TopicsThatNeedReviewComeFirst_ThenTheHigherPriority()
    {
        // future: three wrong answers (needs review, 3); past: said twice three weeks ago (needs review, 1); modals: two wrong answers
        // (too few to judge, 2); collocations: said once (1).
        var topics = Build(
            [Said("grammar.past", 2, daysAgo: 21), Said("vocab.collocations", 1, daysAgo: 0)],
            [
                .. Enumerable.Range(0, 3).Select(_ => Answer(EvidenceSources.Placement, false, topic: "grammar.future")),
                .. Enumerable.Range(0, 2).Select(_ => Answer(EvidenceSources.Placement, false, topic: "grammar.modals")),
            ]);

        Assert.Equal(["grammar.future", "grammar.past", "grammar.modals", "vocab.collocations"], topics.Select(t => t.Topic.Code));
    }

    [Fact]
    public void Build_ResultOfACodeNotOnTheList_IsLeftOut() =>
        Assert.Empty(Build([], new TopicResult(EvidenceSources.Workout, "made-up", 3, 0, Now)));

    // ---- reading the database

    [Fact]
    public async Task ReadAsync_GathersTheFourSources_OfThisStudentOnly()
    {
        const long student = 10;
        var db = new Mock<IApplicationDbContext>();
        db.Setup(c => c.HasSelfStudySchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        db.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        db.Setup(c => c.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);

        // Speaking: one open mistake of the topic, said twice; a mastered one says nothing.
        db.Setup(c => c.StudentAiMemories).Returns(new List<StudentAiMemory>
        {
            new()
            {
                StudentId = student,
                LearningMemoryJson = JsonSerializer.Serialize(new LearningMemoryPayload
                {
                    RecordedMistakes = [Said("grammar.past", 2, daysAgo: 2), Said("vocab.collocations", 4, daysAgo: 1, status: "Mastered")],
                }),
            },
            new() { StudentId = 11, LearningMemoryJson = JsonSerializer.Serialize(new LearningMemoryPayload { RecordedMistakes = [Said("grammar.future", 3, 0)] }) },
        }.BuildMockDbSet().Object);

        // Self-study: approved questions of the last 90 days only.
        var mine = new SelfStudySession { Id = 1, StudentId = student, Skill = CompanionSkills.Grammar };
        var theirs = new SelfStudySession { Id = 2, StudentId = 11, Skill = CompanionSkills.Grammar };
        SelfStudyItem Item(long id, SelfStudySession session, string source, int daysAgo, bool correct) => new()
        {
            Id = id, SessionId = session.Id, Session = session, Source = source, DetailLabel = "Past simple: regular verbs",
            DetailLabelKey = "pastsimpleregularverbs", IsCorrect = correct, AnsweredAt = Now.AddDays(-daysAgo),
        };
        db.Setup(c => c.SelfStudyItems).Returns(new List<SelfStudyItem>
        {
            Item(1, mine, SelfStudySources.Approved, 5, correct: false),
            Item(2, mine, SelfStudySources.AiDraft, 5, correct: false),
            Item(3, mine, SelfStudySources.Approved, 91, correct: false),
            Item(4, theirs, SelfStudySources.Approved, 5, correct: false),
        }.BuildMockDbSet().Object);

        // Placement: the latest graded test only (the older one got the question right).
        var attempts = new List<AssessmentAttempt>();
        var estimates = new List<ResultEstimate>();
        var blocks = new List<DeliveryBlock>();
        var items = new List<DeliveryItem>();
        var responses = new List<DeliveryResponse>();
        var evaluations = new List<ResponseEvaluation>();
        void Test(long id, long who, int daysAgo, bool correct)
        {
            attempts.Add(new AssessmentAttempt { Id = id, StudentId = who, Status = AttemptStatus.Graded });
            estimates.Add(new ResultEstimate { Id = id, AttemptId = id, IsCurrent = true, MethodVersion = AdaptivePlacementPolicy.AlgorithmV3, CreatedAt = Now.AddDays(-daysAgo) });
            blocks.Add(new DeliveryBlock { Id = id, AssessmentAttemptId = id });
            items.Add(new DeliveryItem { Id = id, BlockId = id, QuestionVersionId = 1, MaxPointsSnapshot = 1m });
            responses.Add(new DeliveryResponse { Id = id, DeliveryItemId = id });
            evaluations.Add(new ResponseEvaluation { Id = id, ResponseId = id, IsCurrent = true, State = "Published", EarnedPoints = correct ? 1m : 0m });
        }
        Test(1, student, daysAgo: 40, correct: true);
        Test(2, student, daysAgo: 6, correct: false);
        Test(3, 11, daysAgo: 1, correct: false);
        db.Setup(c => c.AssessmentAttempts).Returns(attempts.BuildMockDbSet().Object);
        db.Setup(c => c.ResultEstimates).Returns(estimates.BuildMockDbSet().Object);
        db.Setup(c => c.DeliveryBlocks).Returns(blocks.BuildMockDbSet().Object);
        db.Setup(c => c.DeliveryItems).Returns(items.BuildMockDbSet().Object);
        db.Setup(c => c.DeliveryResponses).Returns(responses.BuildMockDbSet().Object);
        db.Setup(c => c.ResponseEvaluations).Returns(evaluations.BuildMockDbSet().Object);
        db.Setup(c => c.QuestionContentVersions).Returns(new List<QuestionContentVersion>
            { new() { Id = 1, QuestionId = 7, SkillAreaId = 4, TargetCefr = "A2" } }.BuildMockDbSet().Object);
        db.Setup(c => c.QuestionDetailLabels).Returns(new List<QuestionDetailLabel>
            { new() { QuestionId = 7, Label = "Past simple: irregular verbs" } }.BuildMockDbSet().Object);
        db.Setup(c => c.SkillAreas).Returns(new List<SkillArea> { new() { Id = 4, Name = "Grammar" } }.BuildMockDbSet().Object);

        // Reviews: the topic rows of the last 90 days. A skill row, another source's tag and an old row are not read.
        StudentLearningEvidence Row(long id, long who, string source, string? tag, int daysAgo, string detail) => new()
        {
            Id = id, StudentId = who, Source = source, SourceRef = $"r{id}", Skill = CompanionSkills.Grammar, DetailTag = tag,
            Finality = "Engagement", DetailJson = detail, OccurredAt = Now.AddDays(-daysAgo), IdempotencyKey = $"k{id}",
        };
        db.Setup(c => c.LearningEvidenceLedger).Returns(new List<StudentLearningEvidence>
        {
            Row(1, student, EvidenceSources.Workout, "grammar.past", 3, """{"answered":2,"correct":1}"""),
            Row(2, student, EvidenceSources.Workout, null, 3, """{"answered":9,"correct":0}"""),
            Row(3, student, EvidenceSources.FixIt, "grammar.past", 3, """{"answered":9,"correct":0}"""),
            Row(4, student, EvidenceSources.Workout, "grammar.past", 91, """{"answered":9,"correct":0}"""),
            Row(5, 11, EvidenceSources.Workout, "grammar.past", 3, """{"answered":9,"correct":0}"""),
        }.BuildMockDbSet().Object);

        var topic = Assert.Single(await WeakTopicReader.ReadAsync(db.Object, student, Now, CancellationToken.None));

        Assert.Equal("grammar.past", topic.Topic.Code);
        Assert.Equal(new TopicSpeaking(2, 2, Now.AddDays(-2)), topic.Speaking);
        Assert.Equal(new TopicAnswers(1, 0, Now.AddDays(-5)), topic.SelfStudy);
        Assert.Equal(new TopicAnswers(1, 0, Now.AddDays(-6)), topic.Placement);
        Assert.Equal(new TopicAnswers(2, 1, Now.AddDays(-3)), topic.Workout);
        Assert.True(topic.NeedsReview);
    }

    [Fact]
    public async Task ReadAsync_WithoutTheOptionalTables_ReadsTheSpeakingMistakesOnly()
    {
        var db = new Mock<IApplicationDbContext>();
        db.Setup(c => c.StudentAiMemories).Returns(new List<StudentAiMemory>
        {
            new() { StudentId = 10, LearningMemoryJson = JsonSerializer.Serialize(new LearningMemoryPayload { RecordedMistakes = [Said("grammar.past", 1, 0)] }) },
        }.BuildMockDbSet().Object);

        var topic = Assert.Single(await WeakTopicReader.ReadAsync(db.Object, 10, Now, CancellationToken.None));

        Assert.Equal(("grammar.past", TopicAnswers.None), (topic.Topic.Code, topic.Placement));
    }
}
