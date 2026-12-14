using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.ProficiencySummary;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.ProficiencySummary;

public class ProficiencyEvidenceTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 24, 3, 0, 0, TimeSpan.Zero);

    private static ProficiencyEvidenceInput Input(
        IReadOnlyList<AnsweredItem>? answers = null, IReadOnlyList<DateTimeOffset>? tests = null, CompanionState? state = null,
        IReadOnlyList<string>? weaknesses = null, string? feedback = null, DateTimeOffset? feedbackAt = null, IReadOnlyList<string>? goals = null) =>
        new(state, tests ?? [Now.AddDays(-1)], answers ?? [], weaknesses ?? [], feedback, feedbackAt, new ActivityEvidence(0, 0, 0),
            goals ?? [], [], Now);

    private static IEnumerable<AnsweredItem> Many(string skill, string? cefr, string? label, int right, int wrong) =>
        Enumerable.Repeat(new AnsweredItem(skill, cefr, label, true), right).Concat(Enumerable.Repeat(new AnsweredItem(skill, cefr, label, false), wrong));

    [Fact]
    public void Build_WithoutAFinishedTest_IsNotEnough()
    {
        var evidence = ProficiencyEvidenceRules.Build(Input(answers: [new("Grammar", "A2", null, true)], tests: []));
        Assert.False(evidence.Enough);
        Assert.False(ProficiencyEvidenceRules.Build(Input(answers: [])).Enough);
        Assert.True(ProficiencyEvidenceRules.Build(Input(answers: [new("Grammar", "A2", null, true)])).Enough);
    }

    [Fact]
    public void Build_GroupsAnswersByQuestionLevel_AndSkipsLevelsWithASingleAnswer()
    {
        var answers = Many("Grammar", "B1", null, 1, 2).Concat(Many("Grammar", "A2", null, 2, 0))
            .Concat(Many("Grammar", "C1", null, 0, 1)).Concat(Many("Reading", "A2", null, 1, 1)).Concat(Many("Grammar", null, null, 3, 0)).ToList();

        var bands = ProficiencyEvidenceRules.Build(Input(answers)).Bands;

        // Skills in the companion's order (Grammar before Reading), levels in CEFR order; C1 has one answer and an unknown level none.
        Assert.Equal(["band:Grammar:A2", "band:Grammar:B1", "band:Reading:A2"], bands.Select(b => b.Id));
        Assert.Equal((1, 3), (bands[1].Correct, bands[1].Total));
    }

    [Fact]
    public void Build_ListsTopicsWithEnoughAnswers_AndMarksStrongAndWeakOnes()
    {
        var answers = Many("Vocabulary", "B1", "Phrasal verbs", 1, 3)                  // 25%: weak
            .Concat(Many("Grammar", "B1", "Inversion", 4, 1))                           // 80%: strong
            .Concat(Many("Reading", "B1", "Detail: reason", 1, 0))                      // Detail: reason and Detail are one topic
            .Concat(Many("Reading", "B1", "detail", 1, 1))                              // 2 of 3 = 67%: mixed
            .Concat(Many("Grammar", "B1", "Articles", 2, 0))                            // two answers only: not listed
            .Concat(Many("Grammar", "B1", "  ", 5, 0))                                  // no label
            .ToList();

        var topics = ProficiencyEvidenceRules.Build(Input(answers)).Topics;

        Assert.Equal(["topic:Grammar:inversion", "topic:Vocabulary:phrasal verbs", "topic:Reading:detail"], topics.Select(t => t.Id));
        Assert.Equal([TopicSignal.Strong, TopicSignal.Weak, TopicSignal.Mixed], topics.Select(t => t.Signal));
        Assert.Equal(("Detail", 2, 3), (topics[2].Topic, topics[2].Correct, topics[2].Total));
    }

    [Fact]
    public void Build_KeepsRecentMentorFeedbackOnly_AndFiveSpeakingPatterns()
    {
        var recent = ProficiencyEvidenceRules.Build(Input(feedback: "  " + new string('a', 400), feedbackAt: Now.AddDays(-10),
            weaknesses: ["past-simple", "Past-Simple", "", "articles", "a", "b", "c", "d"]));
        var old = ProficiencyEvidenceRules.Build(Input(feedback: "Good work", feedbackAt: Now.AddDays(-61)));

        Assert.Equal(301, recent.Mentor!.Text.Length);
        Assert.Null(old.Mentor);
        Assert.Equal(["past-simple", "articles", "a", "b", "c"], recent.SpeakingPatterns.Select(p => p.Tag));
        Assert.Equal("speaking:1", recent.SpeakingPatterns[0].Id);
        Assert.Contains("mentor", recent.Ids());
    }

    [Fact]
    public void Build_ListsOnlySkillsWithEvidence_FromTheSkillState()
    {
        var rows = new[]
        {
            new LearningEvidence(EvidenceSources.Placement, "1", "Grammar", null, 0.8m, EvidenceFinality.Final, 1.0m, "B1", Now.AddDays(-2))
        };
        var state = SkillMasteryProjector.Project(rows, Now);

        var skills = ProficiencyEvidenceRules.Build(Input(state: state)).Skills;

        var grammar = Assert.Single(skills);
        Assert.Equal(("skill:Grammar", "B1"), (grammar.Id, grammar.Level));
    }

    [Fact]
    public void Build_FingerprintFollowsTheEvidence_ButNotTheActivityCounts()
    {
        var answers = Many("Grammar", "B1", "Inversion", 2, 1).ToList();
        var first = ProficiencyEvidenceRules.Build(Input(answers));
        var busier = ProficiencyEvidenceRules.Build(Input(answers) with { Activity = new ActivityEvidence(5, 2, 1) });
        var moreAnswers = ProficiencyEvidenceRules.Build(Input([.. answers, new("Grammar", "B1", "Inversion", false)]));
        var newGoal = ProficiencyEvidenceRules.Build(Input(answers, goals: ["Pass the exam"]));

        Assert.Equal(64, first.Fingerprint.Length);
        Assert.Equal(first.Fingerprint, busier.Fingerprint);
        Assert.NotEqual(first.Fingerprint, moreAnswers.Fingerprint);
        Assert.NotEqual(first.Fingerprint, newGoal.Fingerprint);
    }

    [Fact]
    public void Build_FingerprintIgnoresHowManyRowsASkillHas()
    {
        var placed = new LearningEvidence(EvidenceSources.Placement, "1", "Grammar", null, 0.8m, EvidenceFinality.Final, 1.0m, "B1", Now.AddDays(-2));
        // A short practice session only shows the student studied: one more row, nothing the summary would say differently.
        var studied = new LearningEvidence(EvidenceSources.SelfStudy, "self-study:1", "Grammar", null, null, EvidenceFinality.Engagement, 0m, null,
            Now.AddHours(-1));
        var answers = Many("Grammar", "B1", "Inversion", 2, 1).ToList();

        var before = ProficiencyEvidenceRules.Build(Input(answers, state: SkillMasteryProjector.Project([placed], Now)));
        var after = ProficiencyEvidenceRules.Build(Input(answers, state: SkillMasteryProjector.Project([placed, studied], Now)));

        Assert.NotEqual(Assert.Single(before.Skills).EvidenceCount, Assert.Single(after.Skills).EvidenceCount);
        Assert.Equal(before.Fingerprint, after.Fingerprint);
    }

    // ---- the recommended focus and the fingerprint

    private static string FingerprintWith(RecommendedFocusEvidence? focus) =>
        ProficiencyEvidenceRules.Build(Input([new("Grammar", "A2", null, true)]) with { RecommendedFocus = focus }).Fingerprint;

    [Fact]
    public void Fingerprint_WhenOnlyTheReasonOrTheKnowledgePointOfTheFocusChanges_StaysTheSame()
    {
        var baseline = FingerprintWith(new("Practice", "LowestLevel", "Grammar", null));

        // The planner may reword why, or name another weak point, of the same step: the summary is not written again for that.
        Assert.Equal(baseline, FingerprintWith(new("Practice", "WeakestSkill", "Grammar", null)));
        Assert.Equal(baseline, FingerprintWith(new("Practice", "LowestLevel", "Grammar", "Articles")));
        Assert.Equal(baseline, FingerprintWith(new("Practice", "SkillIdle", "Grammar", "Inversion")));
    }

    [Fact]
    public void Fingerprint_WhenTheSkillOrTheKindOfTheFocusChanges_Changes()
    {
        var baseline = FingerprintWith(new("Practice", "LowestLevel", "Grammar", null));

        Assert.NotEqual(baseline, FingerprintWith(new("Practice", "LowestLevel", "Reading", null)));
        Assert.NotEqual(baseline, FingerprintWith(new("Placement", "LowestLevel", "Grammar", null)));
        Assert.NotEqual(baseline, FingerprintWith(null));
    }

    [Fact]
    public void Prompt_StillGetsTheWholeFocus_EvenThoughTheFingerprintDoesNot()
    {
        var evidence = ProficiencyEvidenceRules.Build(
            Input([new("Grammar", "A2", null, true)]) with { RecommendedFocus = new("Practice", "WeakestSkill", "Grammar", "Articles") });

        var prompt = ProficiencySummaryPrompt.Build(evidence, "en");

        Assert.Contains("\"reason\":\"WeakestSkill\"", prompt);
        Assert.Contains("\"detailTopic\":\"Articles\"", prompt);
    }

    // ---- reading the database

    [Fact]
    public async Task ReadAsync_ReadsTheNewestThreeTestsOfTheStudent_AndTheirPublishedGrades()
    {
        // Arrange: four graded tests of student 10, one of another student, one cancelled.
        var attempts = new List<AssessmentAttempt>();
        var estimates = new List<ResultEstimate>();
        var blocks = new List<DeliveryBlock>();
        var items = new List<DeliveryItem>();
        var responses = new List<DeliveryResponse>();
        var evaluations = new List<ResponseEvaluation>();
        void Test(long id, long student, AttemptStatus status, int daysAgo, bool correct)
        {
            attempts.Add(new AssessmentAttempt { Id = id, StudentId = student, Status = status });
            estimates.Add(new ResultEstimate { Id = id, AttemptId = id, IsCurrent = true, MethodVersion = AdaptivePlacementPolicy.AlgorithmV3, CreatedAt = Now.AddDays(-daysAgo) });
            blocks.Add(new DeliveryBlock { Id = id, AssessmentAttemptId = id });
            items.Add(new DeliveryItem { Id = id, BlockId = id, QuestionVersionId = 1, MaxPointsSnapshot = 1m });
            responses.Add(new DeliveryResponse { Id = id, DeliveryItemId = id });
            evaluations.Add(new ResponseEvaluation { Id = id, ResponseId = id, IsCurrent = true, State = "Published", EarnedPoints = correct ? 1m : 0m });
        }
        Test(1, 10, AttemptStatus.Graded, 30, correct: true);   // the oldest of four: outside the window
        Test(2, 10, AttemptStatus.Graded, 20, correct: false);
        Test(3, 10, AttemptStatus.Graded, 10, correct: false);
        Test(4, 10, AttemptStatus.Graded, 1, correct: true);
        Test(5, 11, AttemptStatus.Graded, 1, correct: true);
        Test(6, 10, AttemptStatus.Cancelled, 0, correct: true);
        evaluations.Add(new ResponseEvaluation { Id = 99, ResponseId = 4, IsCurrent = false, State = "Published", EarnedPoints = 0m });

        var db = new Mock<IApplicationDbContext>();
        // The student's own small rows are read in one statement that starts from the account.
        db.Setup(c => c.Users).Returns(new List<User> { new() { Id = 10, Role = UserRole.Student, Status = UserStatus.Active } }
            .BuildMockDbSet().Object);
        db.Setup(c => c.AssessmentAttempts).Returns(attempts.BuildMockDbSet().Object);
        db.Setup(c => c.ResultEstimates).Returns(estimates.BuildMockDbSet().Object);
        db.Setup(c => c.DeliveryBlocks).Returns(blocks.BuildMockDbSet().Object);
        db.Setup(c => c.DeliveryItems).Returns(items.BuildMockDbSet().Object);
        db.Setup(c => c.DeliveryResponses).Returns(responses.BuildMockDbSet().Object);
        db.Setup(c => c.ResponseEvaluations).Returns(evaluations.BuildMockDbSet().Object);
        db.Setup(c => c.QuestionContentVersions).Returns(new List<QuestionContentVersion>
            { new() { Id = 1, QuestionId = 7, SkillAreaId = 2, TargetCefr = "B1" } }.BuildMockDbSet().Object);
        db.Setup(c => c.QuestionDetailLabels).Returns(new List<QuestionDetailLabel>
            { new() { QuestionId = 7, Label = "Phrasal verbs" } }.BuildMockDbSet().Object);
        db.Setup(c => c.QuestionVersionOptions).Returns(new List<QuestionVersionOption>().BuildMockDbSet().Object);
        db.Setup(c => c.SkillAreas).Returns(new List<SkillArea>
            { new() { Id = 2, Name = "Vocabulary" }, new() { Id = 3, Name = "Reading" } }.BuildMockDbSet().Object);
        db.Setup(c => c.StudentAiMemories).Returns(new List<StudentAiMemory>
        {
            // The speaking patterns are the open mistakes; a free-text list left over from before topics is not read.
            new()
            {
                StudentId = 10,
                LearningMemoryJson = JsonSerializer.Serialize(new
                {
                    ActiveWeaknesses = new[] { "left over" },
                    RecordedMistakes = new[]
                    {
                        new
                        {
                            Id = "m1", GrammarRuleTag = "articles", Explanation = "a/an", MasteryStatus = "New", OccurrenceCount = 1,
                            LastSeenAt = Now.AddDays(-2),
                        },
                    },
                }),
            }
        }.BuildMockDbSet().Object);
        db.Setup(c => c.Grades).Returns(new List<Grade>().BuildMockDbSet().Object);
        db.Setup(c => c.AiPracticeSessions).Returns(new List<AiPracticeSession>
            { new() { StudentId = 10, CreatedAt = Now.AddDays(-3) }, new() { StudentId = 10, CreatedAt = Now.AddDays(-40) } }.BuildMockDbSet().Object);
        db.Setup(c => c.ListeningQuizAttempts).Returns(new List<ListeningQuizAttempt>().BuildMockDbSet().Object);
        db.Setup(c => c.ListeningDictationAttempts).Returns(new List<ListeningDictationAttempt>().BuildMockDbSet().Object);
        db.Setup(c => c.DictationGameAttempts).Returns(new List<DictationGameAttempt>().BuildMockDbSet().Object);
        db.Setup(c => c.LearningProfiles).Returns(new List<LearningProfile>
            { new() { StudentId = 10, LearningGoals = "Pass the exam", TargetSkills = "[3]" } }.BuildMockDbSet().Object);
        // The main recommendation is planned the way the Learning Hub plans it, which also looks at an open test and the bank.
        db.Setup(c => c.AttemptDeliverySnapshots).Returns(new List<AttemptDeliverySnapshot>().BuildMockDbSet().Object);
        db.Setup(c => c.QuestionSetVersions).Returns(new List<QuestionSetVersion>().BuildMockDbSet().Object);
        db.Setup(c => c.CatalogBanks).Returns(new List<CatalogBank>().BuildMockDbSet().Object);

        // Act
        var evidence = await ProficiencyEvidenceReader.ReadAsync(db.Object, 10, Now, CancellationToken.None);

        // Assert: four tests counted, answers from the newest three (one right, two wrong), the replaced grade ignored.
        Assert.True(evidence.Enough);
        Assert.Equal((4, 3), (evidence.Tests, evidence.AnswersRead));
        Assert.Equal(Now.AddDays(-1), evidence.LatestTestAt);
        var topic = Assert.Single(evidence.Topics);
        Assert.Equal(("Vocabulary", "Phrasal verbs", 1, 3, TopicSignal.Weak), (topic.Skill, topic.Topic, topic.Correct, topic.Total, topic.Signal));
        Assert.Equal(["articles: a/an"], evidence.SpeakingPatterns.Select(p => p.Tag));
        Assert.Equal(1, evidence.Activity.SpeakingSessions);
        Assert.Equal(["Pass the exam"], evidence.Goals);
        Assert.Equal(["Reading"], evidence.FocusSkills);
    }
}
