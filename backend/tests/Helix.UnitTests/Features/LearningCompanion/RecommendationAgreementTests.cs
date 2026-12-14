using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Application.Features.ProficiencySummary;
using Helix.Application.Features.SelfStudy.Commands;
using Helix.Domain.Entities;
using Helix.UnitTests.Features.SelfStudy;
using Helix.UnitTests.TestSupport;

namespace Helix.UnitTests.Features.LearningCompanion;

/// <summary>
/// "What to do today" is decided once. The Learning Hub, the proficiency profile (the focus its AI review is told about) and a
/// "Start" with no skill chosen all read the same input and plan with the same planner, so for the same student they name the same
/// first step.
/// </summary>
public class RecommendationAgreementTests
{
    private static readonly TimeSpan FiveDays = TimeSpan.FromDays(5);
    private static DateTimeOffset Now => SelfStudyFixture.Now;

    private static SelfStudyFixture World(params int[] skillAreasWithoutQuestions)
    {
        var world = new SelfStudyFixture();
        world.FillBank(skillAreasWithoutQuestions);
        // What the proficiency profile reads besides the recommendations: none of it is under test here.
        var context = world.Context;
        context.Setup(c => c.DeliveryBlocks).Returns(MockDbSetFactory.Create(new List<DeliveryBlock>()).Object);
        context.Setup(c => c.DeliveryItems).Returns(MockDbSetFactory.Create(new List<DeliveryItem>()).Object);
        context.Setup(c => c.DeliveryResponses).Returns(MockDbSetFactory.Create(new List<DeliveryResponse>()).Object);
        context.Setup(c => c.ResponseEvaluations).Returns(MockDbSetFactory.Create(new List<ResponseEvaluation>()).Object);
        context.Setup(c => c.QuestionVersionOptions).Returns(MockDbSetFactory.Create(new List<QuestionVersionOption>()).Object);
        context.Setup(c => c.Grades).Returns(MockDbSetFactory.Create(new List<Grade>()).Object);
        context.Setup(c => c.AiPracticeSessions).Returns(MockDbSetFactory.Create(new List<AiPracticeSession>()).Object);
        context.Setup(c => c.ListeningQuizAttempts).Returns(MockDbSetFactory.Create(new List<ListeningQuizAttempt>()).Object);
        context.Setup(c => c.ListeningDictationAttempts).Returns(MockDbSetFactory.Create(new List<ListeningDictationAttempt>()).Object);
        context.Setup(c => c.DictationGameAttempts).Returns(MockDbSetFactory.Create(new List<DictationGameAttempt>()).Object);
        return world;
    }

    /// <summary>The first step the Learning Hub shows and the focus the proficiency profile hands its AI review, which must be the same.</summary>
    private static async Task<RecommendationDto> BothAgree(SelfStudyFixture world, TimeSpan wait)
    {
        var hub = await world.Hub(wait).Handle(new GetStudentRecommendationsQuery(), CancellationToken.None);
        var evidence = await ProficiencyEvidenceReader.ReadAsync(
            world.Context.Object, SelfStudyFixture.StudentId, Now, CancellationToken.None, bankCache: null, retakeCooldown: wait);

        var first = Assert.Single(hub.Items.Take(1));
        var focus = Assert.IsType<RecommendedFocusEvidence>(evidence.RecommendedFocus);
        Assert.Equal((first.Kind, first.Reason, first.Skill, first.DetailTag), (focus.Kind, focus.Reason, focus.Skill, focus.DetailTopic));
        return first;
    }

    [Fact]
    public async Task FirstStep_WhenAPlacementTestIsOpen_IsToContinueItEverywhere()
    {
        var world = World();
        world.OpenPlacement();

        var first = await BothAgree(world, FiveDays);

        Assert.Equal(("Placement", "PlacementInProgress"), (first.Kind, first.Reason));
    }

    [Fact]
    public async Task FirstStep_WhenASkillHasTooFewQuestions_NeverSendsTheStudentToIt()
    {
        // Vocabulary is the lowest level, but the bank has no Vocabulary questions: the first step is the next lowest.
        var world = World(skillAreasWithoutQuestions: 2);
        world.PlacedAt(Now.AddDays(-10), grammar: "A2", vocabulary: "A1", reading: "B1");

        var first = await BothAgree(world, FiveDays);

        Assert.Equal(("Practice", "Grammar"), (first.Kind, first.Skill));
    }

    [Fact]
    public async Task FirstStep_WhenAPracticeCeilingIsReachedAndTheWaitIsOver_IsToRetakeThePlacement()
    {
        var world = World();
        world.PlacedAt(Now.AddDays(-10), grammar: "A1", vocabulary: "A1", reading: "A1");
        world.PassedBarAt("Grammar", "B1"); // two levels above the measured one: the ceiling

        var first = await BothAgree(world, FiveDays);

        Assert.Equal(("Placement", "PracticeCeilingReached", "Grammar"), (first.Kind, first.Reason, first.DetailTag));
    }

    [Fact]
    public async Task FirstStep_WhenAPracticeCeilingIsReachedButTheWaitRuns_IsAnotherSkill()
    {
        var world = World();
        world.PlacedAt(Now.AddDays(-3), grammar: "A1", vocabulary: "A1", reading: "A1");
        world.PassedBarAt("Grammar", "B1");

        var first = await BothAgree(world, FiveDays);

        Assert.Equal("Practice", first.Kind);
        Assert.NotEqual("Grammar", first.Skill);
    }

    [Fact]
    public async Task FirstStep_FollowsTheConfiguredWait_NotTheBuiltInFiveDays()
    {
        // The same student: five days after a test that was three days ago is not yet, no wait at all is now.
        var waiting = World();
        waiting.PlacedAt(Now.AddDays(-3), grammar: "A1", vocabulary: "A1", reading: "A1");
        waiting.PassedBarAt("Grammar", "B1");
        var open = World();
        open.PlacedAt(Now.AddDays(-3), grammar: "A1", vocabulary: "A1", reading: "A1");
        open.PassedBarAt("Grammar", "B1");

        var whileWaiting = await BothAgree(waiting, FiveDays);
        var withoutWait = await BothAgree(open, TimeSpan.Zero);

        Assert.Equal("Practice", whileWaiting.Kind);
        Assert.Equal(("Placement", "PracticeCeilingReached"), (withoutWait.Kind, withoutWait.Reason));
    }

    [Fact]
    public async Task Start_WithoutASkill_OpensTheSkillTheHubRecommends_NotACappedOne()
    {
        // Grammar has reached its ceiling and the wait runs, so the Hub points away from it. All three skills are measured the same,
        // which is what used to send a bare "Start" to Grammar, the first of them.
        var world = World();
        world.PlacedAt(Now.AddDays(-3), grammar: "A1", vocabulary: "A1", reading: "A1");
        world.PassedBarAt("Grammar", "B1");
        var hubFirst = await BothAgree(world, FiveDays);

        var session = await world.StartWithRetakeWait(FiveDays).Handle(new StartSelfStudySessionCommand(), CancellationToken.None);

        Assert.Equal(hubFirst.Skill, session.Skill);
        Assert.NotEqual("Grammar", session.Skill);
    }

    [Fact]
    public async Task Start_WithoutASkill_WhenTheHubFirstStepIsAPlacement_OpensTheFirstPracticeStep()
    {
        // No wait: the Hub's first step is the placement retake, and the first practice step after it is what Start can open.
        var world = World();
        world.PlacedAt(Now.AddDays(-3), grammar: "A1", vocabulary: "A1", reading: "A1");
        world.PassedBarAt("Grammar", "B1");
        var hub = await world.Hub(TimeSpan.Zero).Handle(new GetStudentRecommendationsQuery(), CancellationToken.None);
        var firstPractice = hub.Items.First(i => i.Target == "self-study");

        var session = await world.StartWithRetakeWait(TimeSpan.Zero).Handle(new StartSelfStudySessionCommand(), CancellationToken.None);

        Assert.Equal("Placement", hub.Items[0].Kind);
        Assert.Equal(firstPractice.Skill, session.Skill);
        Assert.Equal(firstPractice.Reason, session.Reason);
    }

    [Fact]
    public async Task FirstStep_WhenOneSkillIsAtALowerCefrLevel_HubAndProfileBothChooseIt()
    {
        var world = World();
        world.PlacedAt(Now.AddDays(-2), grammar: "PreA1", vocabulary: "A1", reading: "A1");
        // Reading has recent self-study with lower accuracy, but Grammar is still at a strictly lower measured band (PreA1).
        world.AddSession("Reading", Helix.Application.Features.SelfStudy.SelfStudyStatuses.Completed, "A1", daysAgo: 0,
            answers: [true, false, false, true, false]);

        var first = await BothAgree(world, FiveDays);

        Assert.Equal(("Practice", "Grammar"), (first.Kind, first.Skill));
    }
}
