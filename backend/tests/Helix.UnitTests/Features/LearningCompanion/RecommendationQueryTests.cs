using System.Text.Json;
using Helix.API.Controllers;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.LearningCompanion;

/// <summary>Gathering what the planner looks at, and the read-only query around it.</summary>
public class RecommendationQueryTests
{
    private static readonly DateTime NowUtc = new(2026, 11, 19, 10, 0, 0, DateTimeKind.Utc);
    private const long StudentId = 10;

    // ---- the profile's goals

    [Theory]
    [InlineData("[1,3]", new[] { 1, 3 })]
    [InlineData("[\"2\",\"4\"]", new[] { 2, 4 })]
    [InlineData("[5,\"6\"]", new[] { 5, 6 })]
    [InlineData("[\"Listening\"]", new int[0])]
    [InlineData("[]", new int[0])]
    [InlineData("{\"a\":1}", new int[0])]
    [InlineData("not json", new int[0])]
    [InlineData("", new int[0])]
    [InlineData(null, new int[0])]
    public void TargetSkillIds_ReadsTheIdsTheProfileKeeps_AndNothingElse(string? json, int[] expected) =>
        Assert.Equal(expected.Order(), RecommendationInputReader.TargetSkillIds(json).Order());

    // ---- which skills can be studied

    [Fact]
    public void Studiable_NeedsEnoughSets_AndACombinedAreaCountsForBothSkills()
    {
        var areas = new[] { (1, "Grammar & Vocabulary"), (2, "Reading"), (3, "Listening"), (4, "Writing") };
        var sets = new Dictionary<int, int> { [1] = 5, [2] = 2, [3] = 9 };

        var studiable = RecommendationInputReader.Studiable(areas, sets, minimumSets: 3);

        // Reading has too few sets; Listening has plenty, so it is studiable when the bank holds it.
        Assert.Equal(["Grammar", "Vocabulary", "Listening"], studiable.Order(StringComparer.Ordinal).OrderBy(s => Array.IndexOf(new[] { "Grammar", "Vocabulary", "Listening" }, s)));
        Assert.DoesNotContain("Reading", studiable);
        Assert.DoesNotContain("Writing", studiable);
    }

    // ---- the self-study bank filter

    private static QuestionSetVersion Set(long id, int skillArea = 1, long bank = 5, string review = "Approved", string eligibility = "Eligible", bool current = true,
        bool sealedSet = true, string protectedPurpose = "None", string questionReview = "Approved", bool secondSkill = false, string grading = "objective-v1")
    {
        QuestionSetItem Item(int area) => new()
        {
            BankId = bank,
            QuestionVersion = new QuestionContentVersion
            {
                SkillAreaId = area, ReviewStatus = questionReview, EligibilityStatus = "Eligible", SealedAt = DateTimeOffset.UtcNow, Type = "SingleChoice",
                GradingPolicyVersion = grading, Family = new QuestionFamily { ProtectedPurpose = protectedPurpose },
            },
        };
        return new QuestionSetVersion
        {
            Id = id, BankId = bank, ReviewStatus = review, EligibilityStatus = eligibility, IsCurrentForSelection = current,
            SealedAt = sealedSet ? DateTimeOffset.UtcNow : null, Items = secondSkill ? [Item(skillArea), Item(skillArea + 1)] : [Item(skillArea)],
        };
    }

    private static Mock<IApplicationDbContext> Bank(IEnumerable<QuestionSetVersion> sets)
    {
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.QuestionSetVersions).Returns(sets.ToList().BuildMockDbSet().Object);
        context.Setup(c => c.CatalogBanks).Returns(new List<CatalogBank>
        {
            new() { BankId = 5, Status = "Active", Bank = new QuestionBank { Type = BankType.Practice } },
            new() { BankId = 4, Status = "Active", Bank = new QuestionBank { Type = BankType.Placement } },
            new() { BankId = 6, Status = "Draft", Bank = new QuestionBank { Type = BankType.Practice } },
        }.BuildMockDbSet().Object);
        return context;
    }

    [Fact]
    public async Task SetCounts_CountOnlyWhatASessionCanBeServedFrom()
    {
        var sets = new[]
        {
            Set(1, skillArea: 1), Set(2, skillArea: 1), Set(3, skillArea: 2),
            Set(10, protectedPurpose: "Placement"), // reserved for the placement test: never practised on
            Set(11, bank: 4),                       // a placement bank
            Set(12, bank: 6),                       // a practice bank that is not active
            Set(13, review: "Draft"), Set(14, eligibility: "Unvalidated"), Set(15, current: false), Set(16, sealedSet: false),
            Set(17, questionReview: "Draft"), Set(18, grading: "rubric-v1"),
            Set(19, skillArea: 3, secondSkill: true), // questions of two skills in one set
        };

        var counts = await SelfStudyCatalog.SetCountsBySkillAreaAsync(Bank(sets).Object, CancellationToken.None);

        Assert.Equal(new Dictionary<int, int> { [1] = 2, [2] = 1 }, counts);
    }

    // ---- the query

    private sealed class Fixture
    {
        public List<StudentAiMemory> Memories { get; } = [];
        public List<ResultEstimate> Estimates { get; } = [];
        public List<AssessmentAttempt> Attempts { get; } = [];
        public List<AttemptDeliverySnapshot> Snapshots { get; } = [];
        public List<LearningProfile> Profiles { get; } = [];
        public List<QuestionSetVersion> Sets { get; } = [];
        public List<User> Users { get; } = [new() { Id = StudentId, FullName = "Student", Email = "s@helix.local", Role = UserRole.Student, Status = UserStatus.Active }];
        public Mock<IApplicationDbContext> Context { get; } = new();
        public GetStudentRecommendationsQueryHandler Handler { get; }

        public Fixture(bool authenticated = true)
        {
            var areas = new List<SkillArea> { new() { Id = 1, Name = "Grammar" }, new() { Id = 2, Name = "Vocabulary" }, new() { Id = 3, Name = "Reading" }, new() { Id = 4, Name = "Listening" } };
            Context.Setup(c => c.Users).Returns(Users.BuildMockDbSet().Object);
            Context.Setup(c => c.StudentAiMemories).Returns(Memories.BuildMockDbSet().Object);
            Context.Setup(c => c.ResultEstimates).Returns(Estimates.BuildMockDbSet().Object);
            Context.Setup(c => c.AssessmentAttempts).Returns(Attempts.BuildMockDbSet().Object);
            Context.Setup(c => c.AttemptDeliverySnapshots).Returns(Snapshots.BuildMockDbSet().Object);
            Context.Setup(c => c.LearningProfiles).Returns(Profiles.BuildMockDbSet().Object);
            Context.Setup(c => c.SkillAreas).Returns(areas.BuildMockDbSet().Object);
            Context.Setup(c => c.QuestionSetVersions).Returns(Sets.BuildMockDbSet().Object);
            Context.Setup(c => c.CatalogBanks).Returns(new List<CatalogBank> { new() { BankId = 5, Status = "Active", Bank = new QuestionBank { Type = BankType.Practice } } }.BuildMockDbSet().Object);
            Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            var user = new Mock<ICurrentUserService>();
            user.SetupGet(u => u.IsAuthenticated).Returns(authenticated);
            user.SetupGet(u => u.UserId).Returns(StudentId.ToString());
            var clock = new Mock<IDateTimeService>();
            clock.SetupGet(c => c.UtcNow).Returns(NowUtc);
            Handler = new GetStudentRecommendationsQueryHandler(Context.Object, user.Object, clock.Object);
            // Enough sets for Grammar, Vocabulary and Reading (three each); none for Listening.
            for (var area = 1; area <= 3; area++)
                for (var n = 0; n < 3; n++) Sets.Add(Set(area * 100 + n, skillArea: area));
        }

        /// <summary>A finished placement test whose result was saved at that moment.</summary>
        public void Placed(DateTime savedAt)
        {
            Attempts.Add(new AssessmentAttempt { Id = 1, StudentId = StudentId, Status = AttemptStatus.Graded });
            Estimates.Add(new ResultEstimate
            {
                AttemptId = 1, IsCurrent = true, MethodVersion = AdaptivePlacementPolicy.AlgorithmV3, CreatedAt = new DateTimeOffset(savedAt, TimeSpan.Zero),
            });
        }
    }

    [Fact]
    public async Task Handle_ForANewStudent_OffersPlacementAndAnEasyWarmup()
    {
        var f = new Fixture();

        var result = await f.Handler.Handle(new GetStudentRecommendationsQuery(), CancellationToken.None);

        Assert.True(result.SelfStudyAvailable);
        Assert.Equal(new DateTimeOffset(NowUtc, TimeSpan.Zero), result.GeneratedAt);
        Assert.Equal([("Placement", "PlacementNeeded", (string?)null, "placement"), ("Warmup", "FirstSteps", "Grammar", "self-study")],
            result.Items.Select(i => (i.Kind, i.Reason, i.Skill, i.Target)));
    }

    [Fact]
    public async Task Handle_ReadsTheGoalsAndTheOpenTestAndTheWait()
    {
        var f = new Fixture();
        f.Profiles.Add(new LearningProfile { StudentId = StudentId, TargetSkills = "[3]" });
        f.Attempts.Add(new AssessmentAttempt { Id = 1, StudentId = StudentId, Status = AttemptStatus.InProgress });
        f.Snapshots.Add(new AttemptDeliverySnapshot { AttemptId = 1, AlgorithmVersion = AdaptivePlacementPolicy.AlgorithmV3 });

        var result = await f.Handler.Handle(new GetStudentRecommendationsQuery(), CancellationToken.None);

        Assert.Equal("PlacementInProgress", result.Items[0].Reason);
        // The goal skill has never been touched.
        Assert.Contains(result.Items, i => i.Reason == "SkillIdle" && i.Skill == "Reading");
    }

    [Fact]
    public async Task Handle_WhenSelfStudyHasNothingToOffer_SaysSo()
    {
        var f = new Fixture();
        f.Sets.Clear();

        var result = await f.Handler.Handle(new GetStudentRecommendationsQuery(), CancellationToken.None);

        Assert.False(result.SelfStudyAvailable);
        Assert.Equal(["Placement"], result.Items.Select(i => i.Kind));
    }

    [Fact]
    public async Task Handle_UsesTheStoredSkillState()
    {
        var f = new Fixture();
        f.Placed(NowUtc.AddDays(-1));
        var rows = new[]
        {
            new LearningEvidence("Placement", "1", "Grammar", null, 0.9m, EvidenceFinality.Final, 1.0m, "C1", NowUtc.AddDays(-1)),
            new LearningEvidence("Placement", "1", "Vocabulary", null, 0.9m, EvidenceFinality.Final, 1.0m, "B1", NowUtc.AddDays(-1)),
            new LearningEvidence("Placement", "1", "Reading", null, 0.9m, EvidenceFinality.Final, 1.0m, "C1", NowUtc.AddDays(-1)),
        };
        var state = SkillMasteryProjector.Project(rows, new DateTimeOffset(NowUtc, TimeSpan.Zero));
        f.Memories.Add(new StudentAiMemory
        {
            StudentId = StudentId,
            SkillMasteryJson = JsonSerializer.Serialize(LearningStateWriter.Document.From(state, 3, DateTimeOffset.UtcNow, new Dictionary<string, long>()), LearningStateWriter.Json),
        });

        var result = await f.Handler.Handle(new GetStudentRecommendationsQuery(), CancellationToken.None);

        var main = result.Items[0];
        Assert.Equal(("Practice", "LowestLevel", "Vocabulary"), (main.Kind, main.Reason, main.Skill));
    }

    [Fact]
    public async Task Handle_WithSelfStudyHistory_NamesTheWeakPoint_TheLevels_TheOpenSession_AndTheMistakes()
    {
        var f = new Fixture();
        f.Placed(NowUtc.AddDays(-1));
        var now = new DateTimeOffset(NowUtc, TimeSpan.Zero);
        var rows = new[]
        {
            new LearningEvidence("Placement", "1", "Grammar", null, 0.9m, EvidenceFinality.Final, 1.0m, "A2", now.AddDays(-1)),
            new LearningEvidence("Placement", "1", "Vocabulary", null, 0.9m, EvidenceFinality.Final, 1.0m, "B1", now.AddDays(-1)),
            new LearningEvidence("Placement", "1", "Reading", null, 0.9m, EvidenceFinality.Final, 1.0m, "B1", now.AddDays(-1)),
        };
        var state = SkillMasteryProjector.Project(rows, now);
        f.Memories.Add(new StudentAiMemory
        {
            StudentId = StudentId,
            SkillMasteryJson = JsonSerializer.Serialize(LearningStateWriter.Document.From(state, 3, now, new Dictionary<string, long>()), LearningStateWriter.Json),
            LearningMemoryJson = "{\"recordedMistakes\":[{\"id\":\"a\",\"masteryStatus\":\"New\"},{\"id\":\"b\",\"masteryStatus\":\"Reviewing\"}," +
                "{\"id\":\"c\",\"masteryStatus\":\"Mastered\"},{\"id\":\"d\",\"mistakeType\":\"Pronunciation\"}]}",
        });
        var finished = new SelfStudySession
        {
            Id = 54, StudentId = StudentId, Skill = "Grammar", PracticeLevel = "A2", Status = "Completed", EndedAt = now.AddDays(-2),
        };
        finished.Items = Enumerable.Range(1, 4).Select(i => new SelfStudyItem
        {
            Id = i, Session = finished, Source = "Approved", DetailLabel = "Articles", DetailLabelKey = "articles",
            IsCorrect = i == 1, AnsweredAt = now.AddDays(-2), QuestionVersionId = 700 + i,
        }).ToList();
        // The questions were at the session's level, so the session counts toward the practice level.
        f.Context.Setup(c => c.QuestionContentVersions).Returns(Enumerable.Range(1, 4)
            .Select(i => new QuestionContentVersion { Id = 700 + i, TargetCefr = "A2" }).ToList().BuildMockDbSet().Object);
        var open = new SelfStudySession { Id = 55, StudentId = StudentId, Skill = "Reading", PracticeLevel = "B1", Status = "InProgress" };
        f.Context.Setup(c => c.HasSelfStudySchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        f.Context.Setup(c => c.SelfStudySessions).Returns(new List<SelfStudySession> { finished, open }.BuildMockDbSet().Object);
        f.Context.Setup(c => c.SelfStudyItems).Returns(finished.Items.ToList().BuildMockDbSet().Object);

        var result = await f.Handler.Handle(new GetStudentRecommendationsQuery(), CancellationToken.None);

        Assert.True(result.SessionsReady);
        Assert.Equal(2, result.OpenMistakeCount);
        // One right out of four on articles: the topic needs review, and with no speaking mistake on it, self-study practises it.
        var review = result.Items[0];
        Assert.Equal(("Review", "RecurringMistake", "Grammar", "grammar.nouns-articles", "self-study"),
            (review.Kind, review.Reason, review.Skill, review.DetailTag, review.Target));
        Assert.Equal((0, 4, 3), (review.Topic!.SpeakingTimes, review.Topic.Answered, review.Topic.Wrong));
        Assert.Equal(("Grammar", "Articles"), (result.Items[1].Skill, result.Items[1].DetailTag));
        Assert.Equal(
            [("Grammar", true, "A2", (long?)null), ("Vocabulary", true, "B1", null), ("Reading", true, "B1", 55L)],
            result.Skills.Select(s => (s.Skill, s.Available, s.PracticeLevel, s.OpenSessionId)));
    }

    // A topic said wrong again and again in calls is reviewed first, through the mistake review, and the reason carries the numbers.
    [Fact]
    public async Task Handle_ATopicSaidWrongAgainAndAgain_IsReviewedThroughTheMistakeReview()
    {
        var f = new Fixture();
        f.Placed(NowUtc.AddDays(-1));
        var now = new DateTimeOffset(NowUtc, TimeSpan.Zero);
        f.Memories.Add(new StudentAiMemory
        {
            StudentId = StudentId,
            LearningMemoryJson = JsonSerializer.Serialize(new Helix.Application.Features.AiPractice.DTOs.LearningMemoryPayload
            {
                RecordedMistakes =
                [
                    new() { Id = "past", MistakeType = "Grammar", TopicCode = "grammar.past", GrammarRuleTag = "past-simple", MasteryStatus = "Reviewing",
                        OccurrenceCount = 3, LastSeenAt = now.AddDays(-2), SeenAt = [now.AddDays(-2), now.AddDays(-5), now.AddDays(-9)] },
                ],
            }),
        });

        var result = await f.Handler.Handle(new GetStudentRecommendationsQuery(), CancellationToken.None);

        var review = Assert.Single(result.Items, i => i.Kind == "Review");
        Assert.Equal(("RecurringMistake", "Grammar", "grammar.past", "mistake-review", 5), (review.Reason, review.Skill, review.DetailTag, review.Target, review.Minutes));
        Assert.Equal(("grammar.past", 3, 0, now.AddDays(-2)), (review.Topic!.Code, review.Topic.SpeakingTimes, review.Topic.Answered, review.Topic.LastAt));
        Assert.False(string.IsNullOrWhiteSpace(review.Topic.NameEn));
    }

    [Fact]
    public async Task Handle_BeforeTheTablesExist_SaysSessionsAreNotReady_AndOffersOnlySelfStudySkills()
    {
        var f = new Fixture();
        for (var n = 0; n < 3; n++) f.Sets.Add(Set(900 + n, skillArea: 4)); // listening: the bank has it, a session cannot be about it

        var result = await f.Handler.Handle(new GetStudentRecommendationsQuery(), CancellationToken.None);

        Assert.False(result.SessionsReady);
        Assert.Equal(0, result.OpenMistakeCount);
        Assert.Equal(["Grammar", "Vocabulary", "Reading"], result.Skills.Select(s => s.Skill));
        Assert.All(result.Skills, s => Assert.Equal(("A1", (long?)null), (s.PracticeLevel, s.OpenSessionId)));
        Assert.DoesNotContain(result.Items, i => i.Skill == "Listening");
    }

    [Fact]
    public async Task Handle_IsReadOnly_NothingIsAddedChangedOrSaved()
    {
        var f = new Fixture();

        await f.Handler.Handle(new GetStudentRecommendationsQuery(), CancellationToken.None);

        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        Assert.False(f.Memories.Any());
        Assert.False(f.Attempts.Any());
    }

    [Fact]
    public async Task Handle_RefusesAnyoneButAnActiveStudent()
    {
        var anonymous = new Fixture(authenticated: false);
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => anonymous.Handler.Handle(new GetStudentRecommendationsQuery(), CancellationToken.None));

        var mentor = new Fixture();
        mentor.Users[0].Role = UserRole.Mentor;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => mentor.Handler.Handle(new GetStudentRecommendationsQuery(), CancellationToken.None));

        var inactive = new Fixture();
        inactive.Users[0].Status = UserStatus.Inactive;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => inactive.Handler.Handle(new GetStudentRecommendationsQuery(), CancellationToken.None));

        var missing = new Fixture();
        missing.Users.Clear();
        await Assert.ThrowsAsync<NotFoundException>(() => missing.Handler.Handle(new GetStudentRecommendationsQuery(), CancellationToken.None));
    }

    [Fact]
    public void Controller_IsOnlyForStudents_AndRecommendationsOnlyRead()
    {
        var authorize = Assert.Single(typeof(StudentSelfStudyController).GetCustomAttributes(typeof(AuthorizeAttribute), true).Cast<AuthorizeAttribute>());
        Assert.Equal(Roles.Student, authorize.Roles);

        var action = typeof(StudentSelfStudyController).GetMethod(nameof(StudentSelfStudyController.GetRecommendations))!;
        Assert.Single(action.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.HttpGetAttribute), true));
        Assert.Empty(action.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.HttpPostAttribute), true));
        // The practice sessions write, but only for the signed-in student: no action opts out of that.
        Assert.DoesNotContain(typeof(StudentSelfStudyController).GetMethods(),
            m => m.GetCustomAttributes(typeof(AllowAnonymousAttribute), true).Length > 0);
    }
}
