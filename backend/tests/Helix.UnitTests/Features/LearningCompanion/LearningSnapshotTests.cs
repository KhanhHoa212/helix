using System.Text.Json;
using Helix.API.Controllers;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.DailyPlan;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Application.Features.LearningCompanion.Snapshot;
using Helix.Application.Features.SelfStudy;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using Helix.UnitTests.Features.SelfStudy;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Moq;

namespace Helix.UnitTests.Features.LearningCompanion;

/// <summary>The learning snapshot: one read of where the student stands, for the Hub, the overview and the profile (plan, slice 4.1).</summary>
public class LearningSnapshotTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static string Same(object value) => JsonSerializer.Serialize(value, Json);

    private static Task<LearningSnapshotDto> Read(SelfStudyFixture world) =>
        world.Snapshot.Handle(new GetLearningSnapshotQuery(), CancellationToken.None);

    /// <summary>A memory with an open speaking mistake on each topic, each said wrong twice lately (enough to need review).</summary>
    private static StudentAiMemory SaidWrong(params string[] topics)
    {
        var now = SelfStudyFixture.Now;
        return new StudentAiMemory
        {
            StudentId = SelfStudyFixture.StudentId,
            LearningMemoryJson = JsonSerializer.Serialize(new LearningMemoryPayload
            {
                RecordedMistakes = topics.Select((topic, i) => new AiRecordedMistakeItem
                {
                    Id = "m" + i, MistakeType = "Grammar", TopicCode = topic, GrammarRuleTag = topic, MasteryStatus = "Reviewing",
                    // A different count each, so the order by priority is fixed: the first topic is said wrong most often.
                    OccurrenceCount = 2 + topics.Length - i, LastSeenAt = now.AddDays(-1),
                    SeenAt = Enumerable.Range(0, 2 + topics.Length - i).Select(d => now.AddDays(-1 - d % 5)).ToList(),
                }).ToList(),
            }),
        };
    }

    [Fact]
    public async Task Handle_AgreesWithTheEndpointsItReplaces()
    {
        var world = new SelfStudyFixture();
        world.FillBank();
        world.PlacedAt(SelfStudyFixture.Now.AddDays(-3), "A2", "A1", "B1");
        world.AddSession("Grammar", SelfStudyStatuses.Completed, "A2", daysAgo: 1, answers: [true, false, true]);

        var snapshot = await Read(world);
        // Read after the snapshot: today's plan exists by then, so the endpoint only looks at it.
        var plan = await world.DailyPlan.Handle(new GetDailyPlanQuery(), CancellationToken.None);
        var recommendations = await world.Recommendations.Handle(new GetStudentRecommendationsQuery(), CancellationToken.None);
        var placement = await world.Availability.Handle(new GetAdaptivePlacementAvailabilityQuery(), CancellationToken.None);

        Assert.Equal(Same(recommendations), Same(snapshot.Recommendations));
        Assert.Equal(Same(plan), Same(snapshot.DailyPlan));
        Assert.Equal(Same(placement), Same(snapshot.Placement));
        Assert.Equal(SelfStudyFixture.Now, snapshot.GeneratedAt);
    }

    [Fact]
    public async Task Handle_TheFirstReadOfADay_SavesTodaysPlanOnce_AndLaterReadsSaveNothing()
    {
        var world = new SelfStudyFixture();
        world.FillBank();

        var first = await Read(world);
        var savesAfterFirst = world.Saves;
        var second = await Read(world);

        Assert.True(first.DailyPlan.Ready);
        Assert.Single(world.Plans);
        Assert.Equal(1, savesAfterFirst);
        Assert.Equal(savesAfterFirst, world.Saves);
        Assert.Equal(Same(first.DailyPlan), Same(second.DailyPlan));
    }

    [Fact]
    public async Task Handle_ForANewStudent_ListsEverySkillWithNoData_AndNothingToReview()
    {
        var world = new SelfStudyFixture();
        world.FillBank();

        var snapshot = await Read(world);

        Assert.Equal(CompanionSkills.All, snapshot.Skills.Select(s => s.Skill));
        Assert.All(snapshot.Skills, s => Assert.Equal(nameof(MasteryStatus.NoData), s.Status));
        Assert.Empty(snapshot.ReviewTopics);
        Assert.Equal(0, snapshot.StreakDays);
        Assert.Null(snapshot.PlacementEvidence);
        Assert.Equal("A1", snapshot.SpeakingLevel);
    }

    [Fact]
    public async Task Handle_GivesEachSkillItsMeasuredLevel_FromTheSkillState()
    {
        var world = new SelfStudyFixture();
        world.FillBank();
        world.PlacedAt(SelfStudyFixture.Now.AddDays(-3), "A2", "A1", "B1");

        var snapshot = await Read(world);

        Assert.Equal("A2", snapshot.Skills.Single(s => s.Skill == "Grammar").Level);
        Assert.Equal("B1", snapshot.Skills.Single(s => s.Skill == "Reading").Level);
        Assert.Equal("Placement", snapshot.Skills.Single(s => s.Skill == "Reading").Source);
        Assert.Null(snapshot.Skills.Single(s => s.Skill == "Speaking").Level);
    }

    [Fact]
    public async Task Handle_ListsTheTopicsThatNeedReview_HighestPriorityFirst_AtMostSix()
    {
        var world = new SelfStudyFixture();
        world.FillBank();
        string[] topics = ["grammar.past", "grammar.present", "grammar.questions", "grammar.nouns-articles", "grammar.prepositions",
            "grammar.adjectives-comparison", "grammar.modals"];
        world.Memories.Add(SaidWrong(topics));

        var snapshot = await Read(world);

        Assert.Equal(LearningSnapshotPolicy.MaxReviewTopics, snapshot.ReviewTopics.Count);
        Assert.Equal(topics.Take(LearningSnapshotPolicy.MaxReviewTopics), snapshot.ReviewTopics.Select(t => t.Code));
        var first = snapshot.ReviewTopics[0];
        Assert.Equal(("Grammar", ReviewTargets.MistakeReview), (first.Skill, first.Opens));
        Assert.False(string.IsNullOrWhiteSpace(first.NameEn));
        Assert.False(string.IsNullOrWhiteSpace(first.NameVi));
        // The planner's review is the first topic of the list.
        Assert.Equal(first.Code, snapshot.Recommendations.Items.First(i => i.Kind == "Review").DetailTag);
    }

    [Fact]
    public async Task Handle_CountsTheStudyStreak_FromEveryKindOfPractice()
    {
        var world = new SelfStudyFixture();
        world.FillBank();
        world.AddSession("Grammar", SelfStudyStatuses.Completed, daysAgo: 0, answers: [true]);
        world.AddSpeakingSession(daysAgo: 1);
        world.AddListeningAttempt(daysAgo: 2);

        var snapshot = await Read(world);

        Assert.Equal(3, snapshot.StreakDays);
        Assert.Equal(3, snapshot.WeeklyActiveDays.Count);
    }

    // The window is a month, but a streak that reaches its start reads further back: 45 days in a row are 45, not about 32.
    [Fact]
    public async Task Handle_AStreakLongerThanTheWindow_IsCountedInFull()
    {
        var world = new SelfStudyFixture();
        world.FillBank();
        for (var day = 0; day < 45; day++) world.AddListeningAttempt(daysAgo: day);

        var snapshot = await Read(world);

        Assert.Equal(45, snapshot.StreakDays);
    }

    [Fact]
    public async Task Handle_ReadsTheSpeakingLevelFromTheLedger()
    {
        var world = new SelfStudyFixture();
        world.FillBank();
        world.Ledger.Add(new StudentLearningEvidence
        {
            StudentId = SelfStudyFixture.StudentId, Source = EvidenceSources.SpeakingAssessment, SourceRef = "call:1",
            Skill = CompanionSkills.Speaking, Finality = nameof(EvidenceFinality.Final), CefrBand = "A2", Weight = 1m,
            OccurredAt = SelfStudyFixture.Now.AddDays(-1), DetailJson = "{}",
        });

        var snapshot = await Read(world);

        Assert.Equal("A2", snapshot.SpeakingLevel);
    }

    [Fact]
    public async Task Handle_ReadsThePlacementLevelAndTheEvidenceOfTheBestResult()
    {
        var world = new SelfStudyFixture();
        world.FillBank();
        world.PlacementTablesExist();
        world.PlacedAt(SelfStudyFixture.Now.AddDays(-3), "A2", "A1", "B1");
        var estimate = world.Estimates.Single();
        estimate.EstimatedCefr = "B1";
        estimate.EstimationStatus = "Provisional";
        estimate.EvidenceSummaryJson = JsonSerializer.Serialize(new AdaptivePlacementResult(1, SelfStudyFixture.StudentId,
            SelfStudyFixture.Now.AddDays(-3), "Completed", "StableEvidence", "Provisional", "B1", 10, 20, AdaptivePlacementPolicy.AlgorithmV3,
            [new PlacementSkillEvidence(1, "Grammar", 10, 8, 10, "B1", [])]));

        var snapshot = await Read(world);
        var placement = await world.Availability.Handle(new GetAdaptivePlacementAvailabilityQuery(), CancellationToken.None);

        Assert.Equal(Same(placement), Same(snapshot.Placement));
        Assert.Equal(1, snapshot.Placement.LatestResultAttemptId);
        Assert.Equal("B1", snapshot.PlacementEvidence?.EstimatedCefr);
    }

    [Fact]
    public async Task Handle_WithAPlacementTestOpen_OffersToResumeIt_LikeTheAvailabilityEndpoint()
    {
        var world = new SelfStudyFixture();
        world.FillBank();
        world.PlacementTablesExist();
        world.PlacedAt(SelfStudyFixture.Now.AddDays(-30), "A2", "A1", "B1");
        var policy = new PlacementPolicyInput("A2", ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"], 24, 40, 8, 30, 1, 4, 75, 50, 3);
        var skills = AdaptivePlacementPolicy.Skills.Select((skill, i) => (skill, id: i + 1)).ToDictionary(x => x.skill, x => x.id);
        // The open test is judged against the real clock, so it started a few minutes before now.
        var startedAt = DateTimeOffset.UtcNow.AddMinutes(-5);
        world.Attempts.Add(new AssessmentAttempt { Id = 7, StudentId = SelfStudyFixture.StudentId, Status = AttemptStatus.InProgress, StartedAt = startedAt });
        world.Snapshots.Add(new AttemptDeliverySnapshot
        {
            AttemptId = 7, AlgorithmVersion = AdaptivePlacementPolicy.AlgorithmV3, PolicySnapshotJson = AdaptivePlacementPolicy.Snapshot(policy, skills),
        });

        var snapshot = await Read(world);
        var placement = await world.Availability.Handle(new GetAdaptivePlacementAvailabilityQuery(), CancellationToken.None);

        Assert.Equal(Same(placement), Same(snapshot.Placement));
        Assert.Equal(7, snapshot.Placement.ResumeAttemptId);
        Assert.Equal(AdaptivePlacementPolicy.ExpiresAt(startedAt, policy), snapshot.Placement.ResumeExpiresAt);
        Assert.Equal(1, snapshot.Placement.LatestResultAttemptId);
    }

    [Fact]
    public async Task Handle_ReadsTheSpeakingLevelAndTheStreakTogether_IgnoringAnAssessmentAsAStudyDay()
    {
        var world = new SelfStudyFixture();
        world.FillBank();
        // A speaking assessment two days ago gives the level, but only the call (ai_practice_sessions) makes it a study day.
        world.Ledger.Add(new StudentLearningEvidence
        {
            StudentId = SelfStudyFixture.StudentId, Source = EvidenceSources.SpeakingAssessment, SourceRef = "call:2",
            Skill = CompanionSkills.Speaking, Finality = nameof(EvidenceFinality.Final), CefrBand = "B1", Weight = 1m,
            OccurredAt = SelfStudyFixture.Now.AddDays(-2), DetailJson = "{}",
        });
        world.AddSession("Grammar", SelfStudyStatuses.Completed, daysAgo: 0, answers: [true]);

        var snapshot = await Read(world);

        Assert.Equal("B1", snapshot.SpeakingLevel);
        Assert.Equal(1, snapshot.StreakDays);
    }

    private sealed class Owner : IAsyncDisposable
    {
        public static int Released;
        public ValueTask DisposeAsync() { Interlocked.Increment(ref Released); return ValueTask.CompletedTask; }
    }

    [Fact]
    public async Task Handle_WithContextsOfItsOwn_GivesTheSameSnapshot_AndReleasesEveryContext()
    {
        var sequential = new SelfStudyFixture();
        var parallel = new SelfStudyFixture();
        foreach (var world in new[] { sequential, parallel })
        {
            world.FillBank();
            world.PlacementTablesExist();
            world.PlacedAt(SelfStudyFixture.Now.AddDays(-3), "A2", "A1", "B1");
            world.AddSession("Grammar", SelfStudyStatuses.Completed, "A2", daysAgo: 1, answers: [true, false, true]);
            world.Memories.Add(SaidWrong("grammar.past", "grammar.present"));
        }
        var opened = 0;
        Owner.Released = 0;
        var contexts = new LearningSnapshotContexts(() =>
        {
            Interlocked.Increment(ref opened);
            return (parallel.Context.Object, new Owner());
        });

        var expected = await Read(sequential);
        var actual = await parallel.SnapshotWith(contexts).Handle(new GetLearningSnapshotQuery(), CancellationToken.None);

        Assert.Equal(Same(expected), Same(actual));
        Assert.Equal(2, opened);
        Assert.Equal(opened, Owner.Released);
        Assert.Single(parallel.Plans);
    }

    [Fact]
    public async Task Handle_WhenThePlacementCannotBeRead_StillGivesTheRest_WithNoPlacement()
    {
        var world = new SelfStudyFixture();
        world.FillBank();
        world.AddSession("Grammar", SelfStudyStatuses.Completed, daysAgo: 0, answers: [true]);
        world.Context.Setup(c => c.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("placement tables unreadable"));

        var snapshot = await Read(world);

        Assert.Null(snapshot.Placement);
        Assert.Null(snapshot.PlacementEvidence);
        Assert.True(snapshot.DailyPlan.Ready);
        Assert.Equal(1, snapshot.StreakDays);
        Assert.NotEmpty(snapshot.Recommendations.Items);
    }

    [Fact]
    public async Task Handle_WhenTodaysPlanCannotBeRead_ShowsNoPlan_AndTheRest()
    {
        var world = new SelfStudyFixture();
        world.FillBank();
        world.Context.Setup(c => c.HasDailyPlanSchemaAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("plan table unreadable"));

        var snapshot = await Read(world);

        Assert.False(snapshot.DailyPlan.Ready);
        Assert.Empty(snapshot.DailyPlan.Steps);
        Assert.NotEmpty(snapshot.Recommendations.Items);
    }

    [Fact]
    public async Task Handle_RefusesAnyoneButAnActiveStudent()
    {
        var mentor = new SelfStudyFixture();
        mentor.Users[0].Role = UserRole.Mentor;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Read(mentor));

        var inactive = new SelfStudyFixture();
        inactive.Users[0].Status = UserStatus.Inactive;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Read(inactive));
    }

    [Fact]
    public void Controller_IsOneGetForStudentsOnly()
    {
        var authorize = Assert.Single(typeof(StudentLearningSnapshotController).GetCustomAttributes(typeof(AuthorizeAttribute), true)
            .Cast<AuthorizeAttribute>());
        Assert.Equal(Roles.Student, authorize.Roles);
        var route = Assert.Single(typeof(StudentLearningSnapshotController).GetCustomAttributes(typeof(RouteAttribute), true)
            .Cast<RouteAttribute>());
        Assert.Equal("api/student/learning-snapshot", route.Template);
        var action = typeof(StudentLearningSnapshotController).GetMethod(nameof(StudentLearningSnapshotController.Get))!;
        Assert.Single(action.GetCustomAttributes(typeof(HttpGetAttribute), true));
    }
}
