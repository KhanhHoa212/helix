using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.QuestionCatalog.Queries;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

public class CatalogClassificationRegressionTests
{
    [Fact]
    public async Task Summary_GrammarQuestions_ReportTotalApprovedAndCefrBandCounts()
    {
        var fixture = new ClassificationFixture();
        fixture.SeedGrammarQuestionsWithObjective(11);

        var handler = new GetCatalogSummaryHandler(fixture.Db.Object, fixture.User.Object);
        var summary = await handler.Handle(new GetCatalogSummaryQuery(BankType.Placement), CancellationToken.None);

        Assert.Equal(11, summary.TotalItems);
        Assert.Equal(11, summary.ApprovedCount);
        var grammar = summary.Skills.Single(s => s.SkillCode == "Grammar");
        Assert.Equal(11, grammar.TotalCount);
        Assert.Equal(11, grammar.ApprovedCefrCounts!["A2"]);
    }

    [Fact]
    public async Task Directory_FilterBySkillAndCefr_ListsMatchingQuestionsWithoutTaxonomy()
    {
        var fixture = new ClassificationFixture();
        fixture.SeedVocabularyQuestionsWithTopics();

        var handler = new GetCatalogDirectoryHandler(fixture.Db.Object, fixture.User.Object);
        var result = await handler.Handle(new GetCatalogDirectoryQuery
        {
            BankType = BankType.Placement,
            SkillCode = "Vocabulary",
            Cefr = "A2"
        }, CancellationToken.None);

        Assert.Equal(2, result.Items.Count);
    }

    [Fact]
    public void PlacementPool_GrammarWithNoTopic_IsEligible()
    {
        var fixture = new ClassificationFixture();
        fixture.SeedPlacementGrammarSet();

        var policy = new PlacementPolicyInput(
            StartingLevel: "A2",
            AllowedLevels: ["A2"],
            MinimumItems: 10,
            MaximumItems: 20,
            MinimumItemsPerSkill: 2,
            Minutes: 30,
            AudioGrants: 2,
            RoutingWindowItems: 4,
            UpThresholdPercent: 0.7m,
            DownThresholdPercent: 0.4m,
            MinimumItemsPerBand: 2
        );

        var eligibleSets = AdaptivePlacementPool.Eligible(fixture.Db.Object, 4, policy).ToList();

        // Regression assertion: Grammar set with no topic must be eligible
        Assert.Single(eligibleSets);
    }

    [Fact]
    public async Task Summary_AndDirectory_IncludeAllQuestionsIndependentOfLegacyObjectivesOrTopics()
    {
        var fixture = new ClassificationFixture();
        fixture.AddObjective(301, 3, "RDG-MAIN");
        fixture.AddObjective(1015, 6, "GRM-TENSE-PRES-CONT", parentId: 101);
        fixture.AddQuestion(1, 6, primaryObjectiveId: 1015);
        fixture.AddQuestion(2, 6);
        fixture.AddQuestion(3, 7, primaryObjectiveId: 201, topicIds: [1]);
        fixture.AddQuestion(4, 7, primaryObjectiveId: 201);
        fixture.AddQuestion(5, 3);
        fixture.AddQuestion(6, 3, primaryObjectiveId: 301);

        var summary = await new GetCatalogSummaryHandler(fixture.Db.Object, fixture.User.Object)
            .Handle(new GetCatalogSummaryQuery(BankType.Placement), CancellationToken.None);
        var listed = await new GetCatalogDirectoryHandler(fixture.Db.Object, fixture.User.Object)
            .Handle(new GetCatalogDirectoryQuery { BankType = BankType.Placement }, CancellationToken.None);

        Assert.Equal(6, summary.TotalItems);
        Assert.Equal(2, summary.Skills.Single(s => s.SkillCode == "Grammar").TotalCount);
        Assert.Equal(2, summary.Skills.Single(s => s.SkillCode == "Vocabulary").TotalCount);
        Assert.Equal(2, summary.Skills.Single(s => s.SkillCode == "Reading").TotalCount);
        Assert.Equal(6, listed.Items.Count);
    }

    private sealed class ClassificationFixture
    {
        public Mock<IApplicationDbContext> Db { get; } = new();
        public Mock<ICurrentUserService> User { get; } = new();

        private readonly List<User> users = [];
        private readonly List<CatalogBank> catalogBanks = [];
        private readonly List<SkillArea> skillAreas = [];
        private readonly List<LearningObjective> objectives = [];
        private readonly List<ContentTopic> topics = [];
        private readonly List<QuestionFamily> families = [];
        private readonly List<QuestionContentVersion> questionVersions = [];
        private readonly List<QuestionObjectiveLink> objectiveLinks = [];
        private readonly List<QuestionTopicLink> topicLinks = [];
        private readonly List<QuestionSetVersion> setVersions = [];
        private readonly List<QuestionSetItem> setItems = [];
        private readonly List<QuestionVersionOption> options = [];
        private readonly List<QuestionReviewDecision> reviews = [];

        public ClassificationFixture()
        {
            User.SetupGet(x => x.IsAuthenticated).Returns(true);
            User.SetupGet(x => x.UserId).Returns("19");

            users.Add(new User { Id = 19, Role = UserRole.Coordinator, Status = UserStatus.Active });
            catalogBanks.Add(new CatalogBank
            {
                BankId = 4,
                ManagementScope = "CoordinatorShared",
                Status = "Active",
                Bank = new QuestionBank { Id = 4, Type = BankType.Placement, Name = "Placement Bank" }
            });

            skillAreas.Add(new SkillArea { Id = 6, Name = "Grammar" });
            skillAreas.Add(new SkillArea { Id = 7, Name = "Vocabulary" });
            skillAreas.Add(new SkillArea { Id = 3, Name = "Reading" });
            skillAreas.Add(new SkillArea { Id = 1, Name = "Listening" });

            objectives.Add(new LearningObjective { Id = 101, SkillAreaId = 6, Code = "GRM-TENSE", LabelEn = "Tenses", LabelVi = "Thì", IsActive = true, ParentId = null });
            objectives.Add(new LearningObjective { Id = 201, SkillAreaId = 7, Code = "VOC-MEANING", LabelEn = "Word Meaning", LabelVi = "Nghĩa của từ", IsActive = true, ParentId = null });

            topics.Add(new ContentTopic { Id = 1, Code = "TOP-SCHOOL", LabelEn = "School", LabelVi = "Trường học", IsActive = true });
            topics.Add(new ContentTopic { Id = 2, Code = "TOP-DAILY", LabelEn = "Daily Life", LabelVi = "Đời sống", IsActive = true });

            families.Add(new QuestionFamily { Id = 10, ProtectedPurpose = "Placement" });

            Db.SetupGet(x => x.Users).Returns(users.BuildMockDbSet().Object);
            Db.SetupGet(x => x.CatalogBanks).Returns(catalogBanks.BuildMockDbSet().Object);
            Db.SetupGet(x => x.SkillAreas).Returns(skillAreas.BuildMockDbSet().Object);
            Db.SetupGet(x => x.LearningObjectives).Returns(objectives.BuildMockDbSet().Object);
            Db.SetupGet(x => x.ContentTopics).Returns(topics.BuildMockDbSet().Object);
            Db.SetupGet(x => x.QuestionFamilies).Returns(families.BuildMockDbSet().Object);
            Db.SetupGet(x => x.QuestionContentVersions).Returns(questionVersions.BuildMockDbSet().Object);
            Db.SetupGet(x => x.QuestionObjectiveLinks).Returns(objectiveLinks.BuildMockDbSet().Object);
            Db.SetupGet(x => x.QuestionTopicLinks).Returns(topicLinks.BuildMockDbSet().Object);
            Db.SetupGet(x => x.QuestionDetailLabels).Returns(new List<QuestionDetailLabel>().BuildMockDbSet().Object);
            Db.SetupGet(x => x.QuestionSetVersions).Returns(setVersions.BuildMockDbSet().Object);
            Db.SetupGet(x => x.QuestionSetItems).Returns(setItems.BuildMockDbSet().Object);
            Db.SetupGet(x => x.QuestionVersionOptions).Returns(options.BuildMockDbSet().Object);
            Db.SetupGet(x => x.QuestionReviewDecisions).Returns(reviews.BuildMockDbSet().Object);
            Db.SetupGet(x => x.ContentStimulusVersions).Returns(new List<ContentStimulusVersion>().BuildMockDbSet().Object);
            Db.SetupGet(x => x.ContentStimuli).Returns(new List<ContentStimulus>().BuildMockDbSet().Object);
            Db.SetupGet(x => x.StudentContentExposures).Returns(new List<StudentContentExposure>().BuildMockDbSet().Object);
            Db.SetupGet(x => x.DeliveryBlocks).Returns(new List<DeliveryBlock>().BuildMockDbSet().Object);
            Db.SetupGet(x => x.DeliveryItems).Returns(new List<DeliveryItem>().BuildMockDbSet().Object);
            Db.SetupGet(x => x.SourceSegments).Returns(new List<SourceSegment>().BuildMockDbSet().Object);
            Db.SetupGet(x => x.SourceDocumentVersions).Returns(new List<SourceDocumentVersion>().BuildMockDbSet().Object);
            Db.SetupGet(x => x.QuestionSetReviewDecisions).Returns(new List<QuestionSetReviewDecision>().BuildMockDbSet().Object);

            Db.Setup(x => x.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        }

        public void AddObjective(long id, int skillAreaId, string code, long? parentId = null, bool active = true) =>
            objectives.Add(new LearningObjective
            {
                Id = id, SkillAreaId = skillAreaId, Code = code, LabelEn = code, LabelVi = code, ParentId = parentId, IsActive = active
            });

        public void AddQuestion(long id, int skillAreaId, long? primaryObjectiveId = null, long[]? topicIds = null)
        {
            var question = new QuestionContentVersion
            {
                Id = id, QuestionId = id, BankId = 4, SkillAreaId = skillAreaId, VersionNumber = 1, FamilyId = 10,
                ReviewStatus = "Approved", EligibilityStatus = "Eligible", TargetCefr = "A2", Prompt = $"Question {id}",
                MaxPoints = 1, Type = "SingleChoice", OriginKind = "Manual", ExplanationJson = "{\"en\":\"explanation\"}",
                IsCurrentForSelection = true, SealedAt = DateTimeOffset.UtcNow, GradingPolicyVersion = "objective-v1"
            };
            questionVersions.Add(question);
            if (primaryObjectiveId is long objective)
            {
                var link = new QuestionObjectiveLink { QuestionVersionId = id, ObjectiveId = objective, IsPrimary = true };
                objectiveLinks.Add(link);
                question.Objectives.Add(link);
            }
            foreach (var topic in topicIds ?? []) topicLinks.Add(new QuestionTopicLink { QuestionVersionId = id, TopicId = topic });
            options.Add(new QuestionVersionOption { Id = id * 10 + 1, QuestionVersionId = id, OptionKey = "A", Content = "Option A", IsCorrect = true, DisplayOrder = 0 });
            options.Add(new QuestionVersionOption { Id = id * 10 + 2, QuestionVersionId = id, OptionKey = "B", Content = "Option B", IsCorrect = false, DisplayOrder = 1 });
        }

        public void SeedGrammarQuestionsWithObjective(int count)
        {
            for (int i = 1; i <= count; i++)
            {
                var q = new QuestionContentVersion
                {
                    Id = 100 + i,
                    QuestionId = 100 + i,
                    BankId = 4,
                    SkillAreaId = 6,
                    VersionNumber = 1,
                    FamilyId = 10,
                    ReviewStatus = "Approved",
                    EligibilityStatus = "Eligible",
                    TargetCefr = "A2",
                    Prompt = $"Grammar question {i}",
                    MaxPoints = 1,
                    Type = "SingleChoice",
                    OriginKind = "Manual",
                    ExplanationJson = "{\"en\":\"explanation\"}",
                    IsCurrentForSelection = true,
                    SealedAt = DateTimeOffset.UtcNow,
                    GradingPolicyVersion = "objective-v1"
                };
                questionVersions.Add(q);
                objectiveLinks.Add(new QuestionObjectiveLink
                {
                    QuestionVersionId = q.Id,
                    ObjectiveId = 101,
                    IsPrimary = true
                });
                options.Add(new QuestionVersionOption { Id = (i * 10) + 1, QuestionVersionId = q.Id, OptionKey = "A", Content = "Option A", IsCorrect = true, DisplayOrder = 0 });
                options.Add(new QuestionVersionOption { Id = (i * 10) + 2, QuestionVersionId = q.Id, OptionKey = "B", Content = "Option B", IsCorrect = false, DisplayOrder = 1 });
            }
        }

        public void SeedVocabularyQuestionsWithTopics()
        {
            // Question 1 with TOP-SCHOOL
            var q1 = new QuestionContentVersion
            {
                Id = 201,
                QuestionId = 201,
                BankId = 4,
                SkillAreaId = 7,
                VersionNumber = 1,
                FamilyId = 10,
                ReviewStatus = "Approved",
                EligibilityStatus = "Eligible",
                TargetCefr = "A2",
                Prompt = "School vocab question",
                MaxPoints = 1,
                Type = "SingleChoice",
                OriginKind = "Manual",
                ExplanationJson = "{\"en\":\"explanation\"}",
                IsCurrentForSelection = true,
                SealedAt = DateTimeOffset.UtcNow,
                GradingPolicyVersion = "objective-v1"
            };
            questionVersions.Add(q1);
            var link1 = new QuestionObjectiveLink { QuestionVersionId = q1.Id, ObjectiveId = 201, IsPrimary = true };
            objectiveLinks.Add(link1);
            q1.Objectives.Add(link1);
            topicLinks.Add(new QuestionTopicLink { QuestionVersionId = q1.Id, TopicId = 1 });
            options.Add(new QuestionVersionOption { Id = 2001, QuestionVersionId = q1.Id, OptionKey = "A", Content = "Desk", IsCorrect = true, DisplayOrder = 0 });
            options.Add(new QuestionVersionOption { Id = 2002, QuestionVersionId = q1.Id, OptionKey = "B", Content = "Chair", IsCorrect = false, DisplayOrder = 1 });

            // Question 2 with TOP-DAILY
            var q2 = new QuestionContentVersion
            {
                Id = 202,
                QuestionId = 202,
                BankId = 4,
                SkillAreaId = 7,
                VersionNumber = 1,
                FamilyId = 10,
                ReviewStatus = "Approved",
                EligibilityStatus = "Eligible",
                TargetCefr = "A2",
                Prompt = "Daily vocab question",
                MaxPoints = 1,
                Type = "SingleChoice",
                OriginKind = "Manual",
                ExplanationJson = "{\"en\":\"explanation\"}",
                IsCurrentForSelection = true,
                SealedAt = DateTimeOffset.UtcNow,
                GradingPolicyVersion = "objective-v1"
            };
            questionVersions.Add(q2);
            var link2 = new QuestionObjectiveLink { QuestionVersionId = q2.Id, ObjectiveId = 201, IsPrimary = true };
            objectiveLinks.Add(link2);
            q2.Objectives.Add(link2);
            topicLinks.Add(new QuestionTopicLink { QuestionVersionId = q2.Id, TopicId = 2 });
            options.Add(new QuestionVersionOption { Id = 2003, QuestionVersionId = q2.Id, OptionKey = "A", Content = "Sleep", IsCorrect = true, DisplayOrder = 0 });
            options.Add(new QuestionVersionOption { Id = 2004, QuestionVersionId = q2.Id, OptionKey = "B", Content = "Eat", IsCorrect = false, DisplayOrder = 1 });
        }

        public void SeedPlacementGrammarSet()
        {
            var q = new QuestionContentVersion
            {
                Id = 301,
                QuestionId = 301,
                BankId = 4,
                SkillAreaId = 6,
                VersionNumber = 1,
                FamilyId = 10,
                ReviewStatus = "Approved",
                EligibilityStatus = "Eligible",
                TargetCefr = "A2",
                Prompt = "Grammar placement question",
                MaxPoints = 1,
                Type = "SingleChoice",
                OriginKind = "Manual",
                ExplanationJson = "{\"en\":\"explanation\"}",
                IsCurrentForSelection = true,
                SealedAt = DateTimeOffset.UtcNow,
                GradingPolicyVersion = "objective-v1",
                Family = families[0]
            };
            questionVersions.Add(q);
            objectiveLinks.Add(new QuestionObjectiveLink { QuestionVersionId = q.Id, ObjectiveId = 101, IsPrimary = true });
            // NOTE: Grammar question deliberately has NO topic link

            var set = new QuestionSetVersion
            {
                Id = 3001,
                BankId = 4,
                SetKey = "grm-set-1",
                VersionNumber = 1,
                Title = "Grammar Set 1",
                ReviewStatus = "Approved",
                EligibilityStatus = "Eligible",
                IsCurrentForSelection = true,
                SealedAt = DateTimeOffset.UtcNow
            };
            var item = new QuestionSetItem
            {
                SetVersionId = set.Id,
                QuestionVersionId = q.Id,
                BankId = 4,
                DisplayOrder = 0,
                QuestionVersion = q,
                SetVersion = set
            };
            set.Items.Add(item);
            setVersions.Add(set);
            setItems.Add(item);
        }
    }
}

