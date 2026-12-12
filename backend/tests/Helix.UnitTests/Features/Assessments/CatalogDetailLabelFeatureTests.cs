using System.Reflection;
using Helix.API.Controllers;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Application.Features.QuestionCatalog.Queries;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

public sealed class CatalogDetailLabelFeatureTests
{
    [Fact]
    public async Task SaveQuestion_WithValidDetailLabel_NormalizesPersistsAndReusesCanonicalSpelling()
    {
        var fx = new CatalogLabelFixture();
        var handler = new SaveCatalogQuestionHandler(fx.Db.Object, fx.User.Object);

        var first = await handler.Handle(new SaveCatalogQuestionCommand(fx.QuestionInput(
            skillId: 6,
            skillCode: "Grammar",
            prompt: "He ____ to school yesterday.",
            detailLabel: "  Past-simple  ")), default);

        var second = await handler.Handle(new SaveCatalogQuestionCommand(fx.QuestionInput(
            skillId: 6,
            skillCode: "Grammar",
            prompt: "They ____ at home last night.",
            detailLabel: "PAST SIMPLE")), default);

        Assert.Equal(2, fx.DetailLabels.Count);
        Assert.All(fx.DetailLabels, l => Assert.Equal("Past-simple", l.Label));
        Assert.Empty(fx.ObjectiveLinks);
        Assert.Empty(fx.TopicLinks);

        var entry = await new GetCatalogEntryHandler(fx.Db.Object, fx.User.Object)
            .Handle(new GetCatalogEntryQuery(BankType.Placement, second.EntryId), default);
        Assert.Equal("Past-simple", entry.Item?.DetailLabel);
        Assert.Equal("Past-simple", (await new GetCatalogEntryHandler(fx.Db.Object, fx.User.Object)
            .Handle(new GetCatalogEntryQuery(BankType.Placement, first.EntryId), default)).Item?.DetailLabel);
    }

    [Fact]
    public async Task SaveQuestion_WithEmptyDetailLabel_ClearsExistingRowAndAllowsMissingTaxonomy()
    {
        var fx = new CatalogLabelFixture();
        var handler = new SaveCatalogQuestionHandler(fx.Db.Object, fx.User.Object);

        var created = await handler.Handle(new SaveCatalogQuestionCommand(fx.QuestionInput(
            skillId: 7,
            skillCode: "Vocabulary",
            prompt: "Choose the synonym of happy.",
            detailLabel: "Synonyms")), default);

        Assert.Single(fx.DetailLabels);

        var version = fx.QuestionVersions.Single(q => q.Id == created.VersionId);
        await handler.Handle(new SaveCatalogQuestionCommand(fx.QuestionInput(
            id: version.Id,
            expectedUpdatedAt: created.UpdatedAt,
            skillId: 7,
            skillCode: "Vocabulary",
            prompt: "Choose the synonym of happy.",
            detailLabel: "   ")), default);

        Assert.Empty(fx.DetailLabels);
        Assert.Empty(fx.ObjectiveLinks);
        Assert.Empty(fx.TopicLinks);

        var entry = await new GetCatalogEntryHandler(fx.Db.Object, fx.User.Object)
            .Handle(new GetCatalogEntryQuery(BankType.Placement, created.EntryId), default);
        Assert.Null(entry.Item?.DetailLabel);
    }

    [Fact]
    public async Task SaveSet_ValidatesAndPersistsChildLabelsWithCanonicalDeduplication()
    {
        var fx = new CatalogLabelFixture();
        var handler = new SaveCatalogSetHandler(fx.Db.Object, fx.User.Object);

        var saved = await handler.Handle(new SaveCatalogSetCommand(new CatalogSetInput
        {
            BankType = BankType.Placement,
            Title = "Reading Passage 1",
            SkillCode = "Reading",
            SkillAreaId = 3,
            Stimulus = new("Reading", "Ocean Currents", "Deep ocean water moves slowly around the globe.", null, null, null, 0),
            Questions =
            [
                fx.QuestionInput(3, "Reading", "What is the main idea of paragraph 1?", detailLabel: "Main idea"),
                fx.QuestionInput(3, "Reading", "Which title fits best?", detailLabel: "  main-idea  ")
            ]
        }), default);

        Assert.Equal(2, fx.DetailLabels.Count);
        Assert.All(fx.DetailLabels, l => Assert.Equal("Main idea", l.Label));

        var entry = await new GetCatalogEntryHandler(fx.Db.Object, fx.User.Object)
            .Handle(new GetCatalogEntryQuery(BankType.Placement, saved.EntryId), default);
        Assert.NotNull(entry.Set);
        Assert.Equal(2, entry.Set!.Questions.Length);
        Assert.All(entry.Set.Questions, q => Assert.Equal("Main idea", q.DetailLabel));
    }

    [Theory]
    [InlineData(61, "CATALOG_DETAIL_LABEL_TOO_LONG")]
    [InlineData(-1, "CATALOG_DETAIL_LABEL_INVALID")]
    public async Task Validators_RejectInvalidDetailLabelOnSaveAndInlineEdit(int lengthMode, string expectedCode)
    {
        var label = lengthMode > 0 ? new string('a', lengthMode) : "--- / !!!";

        var saveValidator = new SaveCatalogQuestionValidator();
        var saveResult = await saveValidator.ValidateAsync(new SaveCatalogQuestionCommand(new CatalogQuestionInput
        {
            BankType = BankType.Placement,
            SkillAreaId = 6,
            SkillCode = "Grammar",
            Type = QuestionType.SingleChoice,
            Prompt = "She ____ every day.",
            Options = [new("A", "runs", 0, true), new("B", "run", 1, false)],
            Explanation = new("Singular subject."),
            DetailLabel = label
        }));
        Assert.False(saveResult.IsValid);
        Assert.Contains(saveResult.Errors, e => e.ErrorCode == expectedCode);

        var updateValidator = new UpdateQuestionDetailLabelValidator();
        var updateResult = await updateValidator.ValidateAsync(
            new UpdateQuestionDetailLabelCommand(BankType.Placement, 10, label));
        Assert.False(updateResult.IsValid);
        Assert.Contains(updateResult.Errors, e => e.ErrorCode == expectedCode);
    }

    [Fact]
    public async Task UpdateDetailLabel_OnApprovedQuestion_EditsWithoutNewVersionClearsWhenEmptyAndAudits()
    {
        var fx = new CatalogLabelFixture();
        var t0 = new DateTimeOffset(2026, 2, 1, 9, 0, 0, TimeSpan.Zero);
        fx.SeedVersion(id: 101, questionId: 55, skillId: 6, reviewStatus: "Approved", isCurrent: true,
            sealedAt: t0, updatedAt: t0, targetCefr: "A2", label: "Present simple", createdAt: t0);

        var cmd = new UpdateQuestionDetailLabelCommand(BankType.Placement, 55, "  Past   simple  ");
        Assert.Equal("Catalog.DetailLabelChanged", cmd.AuditAction);
        Assert.Equal("Question", cmd.AuditEntityType);
        Assert.Equal("55", cmd.AuditEntityId);
        Assert.Contains("Past simple", cmd.AuditDetails, StringComparison.Ordinal);

        var handler = new UpdateQuestionDetailLabelHandler(fx.Db.Object, fx.User.Object);
        var updated = await handler.Handle(cmd, default);

        Assert.Equal(55, updated.QuestionId);
        Assert.Equal("Past simple", updated.DetailLabel);
        Assert.Single(fx.QuestionVersions);
        Assert.Equal(1, fx.QuestionVersions[0].VersionNumber);
        Assert.Equal(t0, fx.QuestionVersions[0].UpdatedAt);
        Assert.Equal("pastsimple", fx.DetailLabels.Single(l => l.QuestionId == 55).LabelKey);

        var cleared = await handler.Handle(new UpdateQuestionDetailLabelCommand(BankType.Placement, 55, "   "), default);
        Assert.Null(cleared.DetailLabel);
        Assert.Empty(fx.DetailLabels);

        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(new UpdateQuestionDetailLabelCommand(BankType.Placement, 999, "Missing"), default));
    }

    [Fact]
    public async Task DraftSuccessorSkillChange_PreservesApprovedLabelSkillUntilApprovalThenSyncs()
    {
        var fx = new CatalogLabelFixture();
        var t0 = new DateTimeOffset(2026, 2, 1, 9, 0, 0, TimeSpan.Zero);
        fx.SeedVersion(id: 101, questionId: 77, skillId: 6, reviewStatus: "Approved", isCurrent: true,
            sealedAt: t0, updatedAt: t0, targetCefr: "B1", label: "Conditionals", createdAt: t0);
        fx.SeedVersion(id: 201, questionId: 88, skillId: 7, reviewStatus: "Approved", isCurrent: true,
            sealedAt: t0, updatedAt: t0, targetCefr: "B1", label: "CONDITIONALS", createdAt: t0.AddDays(-5));

        var saveHandler = new SaveCatalogQuestionHandler(fx.Db.Object, fx.User.Object);
        var savedV2 = await saveHandler.Handle(new SaveCatalogQuestionCommand(fx.QuestionInput(
            supersedesVersionId: 101,
            skillId: 7,
            skillCode: "Vocabulary",
            prompt: "If it rains tomorrow, we ____ home.",
            targetCefr: "B1",
            detailLabel: "conditionals")), default);

        var v2 = fx.QuestionVersions.Single(q => q.Id == savedV2.VersionId);
        Assert.Equal(6, fx.DetailLabels.Single(l => l.QuestionId == 77).SkillAreaId);

        // Provide an active objective & passed quality check so ApproveCatalogEntryHandler runs end-to-end cleanly.
        fx.Objectives.Add(new LearningObjective { Id = 900, SkillAreaId = 7, Code = "VOC-CONF", LabelEn = "Confusion", IsActive = true });
        fx.ObjectiveLinks.Add(new QuestionObjectiveLink { Id = 1, QuestionVersionId = v2.Id, ObjectiveId = 900, IsPrimary = true });
        v2.ContentHash = "hash-v2";
        var loadedTarget = await CatalogReviewReader.LoadAsync(fx.Db.Object, 4, savedV2.EntryId, default, track: false);
        fx.QualityChecks.Add(new ContentQualityCheck
        {
            Id = 500,
            QuestionVersionId = v2.Id,
            ContentFingerprint = loadedTarget.Fingerprint,
            PolicyVersion = "catalog-quality-v1",
            ExecutionStatus = "Succeeded",
            FindingsJson = "[]"
        });

        await new ApproveCatalogEntryHandler(fx.Db.Object, fx.User.Object)
            .Handle(new ApproveCatalogEntryCommand(BankType.Placement, savedV2.EntryId, savedV2.UpdatedAt, 500, null), default);

        var syncedLabel = fx.DetailLabels.Single(l => l.QuestionId == 77);
        Assert.Equal(7, syncedLabel.SkillAreaId);
        Assert.Equal("CONDITIONALS", syncedLabel.Label);
    }

    [Theory]
    [InlineData(UserRole.Admin)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.HopeSchoolRepresentative)]
    public async Task UpdateDetailLabel_NonCoordinatorRole_ThrowsForbidden(UserRole role)
    {
        var fx = new CatalogLabelFixture(role);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            new UpdateQuestionDetailLabelHandler(fx.Db.Object, fx.User.Object)
                .Handle(new UpdateQuestionDetailLabelCommand(BankType.Placement, 1, "Tenses"), default));
    }

    [Fact]
    public void QuestionCatalogController_RequiresCoordinatorAndExposesPutDetailLabelRoute()
    {
        var controllerType = typeof(QuestionCatalogController);
        var authorize = controllerType.GetCustomAttribute<AuthorizeAttribute>();
        Assert.NotNull(authorize);
        Assert.Equal(Roles.Coordinator, authorize.Roles);

        var method = controllerType.GetMethod(nameof(QuestionCatalogController.UpdateDetailLabel));
        Assert.NotNull(method);
        var httpPut = method.GetCustomAttribute<HttpPutAttribute>();
        Assert.NotNull(httpPut);
        Assert.Equal("{bankType}/questions/{questionId:long}/detail-label", httpPut.Template);
    }

    [Fact]
    public async Task GetCatalogDirectory_SearchesByAccentedAndUnaccentedDetailLabel_AndIgnoresLegacyAxes()
    {
        var fx = new CatalogLabelFixture();
        var t0 = new DateTimeOffset(2026, 2, 1, 9, 0, 0, TimeSpan.Zero);
        fx.SeedVersion(id: 10, questionId: 100, skillId: 6, reviewStatus: "Approved", isCurrent: true,
            sealedAt: t0, updatedAt: t0, targetCefr: "A2", label: "Thì quá khứ đơn", createdAt: t0);
        fx.SeedVersion(id: 11, questionId: 101, skillId: 6, reviewStatus: "Approved", isCurrent: true,
            sealedAt: t0, updatedAt: t0.AddMinutes(1), targetCefr: "B1", label: "Relative clauses", createdAt: t0);

        var handler = new GetCatalogDirectoryHandler(fx.Db.Object, fx.User.Object);

        var unaccentedMatch = await handler.Handle(new GetCatalogDirectoryQuery
        {
            BankType = BankType.Placement,
            Search = "qua khu don"
        }, default);
        Assert.Single(unaccentedMatch.Items);
        Assert.Equal("q-10", unaccentedMatch.Items[0].Id);
        Assert.Equal("Thì quá khứ đơn", unaccentedMatch.Items[0].Item?.DetailLabel);

        var accentedMatch = await handler.Handle(new GetCatalogDirectoryQuery
        {
            BankType = BankType.Placement,
            Search = "Quá Khứ"
        }, default);
        Assert.Single(accentedMatch.Items);
        Assert.Equal("q-10", accentedMatch.Items[0].Id);
    }

    [Fact]
    public async Task GetCatalogSummary_ComputesSkillCefrMissingBandsTop50Labels_AndExcludesDeleted()
    {
        var fx = new CatalogLabelFixture();
        var t0 = new DateTimeOffset(2026, 2, 1, 9, 0, 0, TimeSpan.Zero);

        // 55 distinct labels in Grammar: Label-01 has count 3, Label-02..55 have count 1.
        for (var i = 1; i <= 55; i++)
        {
            var cefr = i <= 3 ? "A1" : "A2";
            var label = $"Topic Label {i:D2}";
            fx.SeedVersion(id: i, questionId: i, skillId: 6, reviewStatus: i == 1 ? "Draft" : "Approved",
                isCurrent: i != 1, sealedAt: i == 1 ? null : t0, updatedAt: t0.AddMinutes(i), targetCefr: cefr, label: label, createdAt: t0);
        }
        // Two additional questions sharing "Topic Label 01" so its count becomes 3
        fx.SeedVersion(id: 201, questionId: 201, skillId: 6, reviewStatus: "Approved", isCurrent: true,
            sealedAt: t0, updatedAt: t0, targetCefr: "A2", label: "Topic Label 01", createdAt: t0);
        fx.SeedVersion(id: 202, questionId: 202, skillId: 6, reviewStatus: "Approved", isCurrent: true,
            sealedAt: t0, updatedAt: t0, targetCefr: "B1", label: "Topic Label 01", createdAt: t0);

        // Soft-deleted question must be excluded from both CEFR counts and DetailLabels.
        fx.SeedVersion(id: 300, questionId: 300, skillId: 6, reviewStatus: "Approved", isCurrent: false,
            sealedAt: t0, updatedAt: t0, targetCefr: "B2", label: "Deleted Only Label", createdAt: t0, deletedAt: t0);

        var summary = await new GetCatalogSummaryHandler(fx.Db.Object, fx.User.Object)
            .Handle(new GetCatalogSummaryQuery(BankType.Placement), default);

        var grammar = Assert.Single(summary.Skills, s => s.SkillCode == "Grammar");
        Assert.Equal(57, grammar.TotalCount);
        Assert.Equal(56, grammar.ApprovedCount);
        Assert.Equal(3, grammar.CefrCounts!["A1"]);
        Assert.Equal(2, grammar.ApprovedCefrCounts!["A1"]);
        Assert.Equal(0, grammar.CefrCounts["B2"]);
        Assert.Equal(["B2"], grammar.MissingCefrBands);

        Assert.NotNull(grammar.DetailLabels);
        Assert.Equal(50, grammar.DetailLabels!.Count);
        Assert.Equal("Topic Label 01", grammar.DetailLabels[0].Label);
        Assert.Equal(3, grammar.DetailLabels[0].Count);
        Assert.DoesNotContain(grammar.DetailLabels, x => x.Label == "Deleted Only Label");
    }

    // A label the topic table does not know lands in its skill's "other" topic: the summary says so, so the bank screen can show the
    // coordinator which labels still need a topic (learning-profile plan 6.1, slice 2.4).
    [Fact]
    public async Task GetCatalogSummary_GivesEachLabelItsLearningTopic()
    {
        var fx = new CatalogLabelFixture();
        var t0 = new DateTimeOffset(2026, 2, 1, 9, 0, 0, TimeSpan.Zero);
        fx.SeedVersion(id: 1, questionId: 1, skillId: 6, reviewStatus: "Approved", isCurrent: true, sealedAt: t0, updatedAt: t0,
            targetCefr: "A2", label: "Past simple: regular verbs", createdAt: t0);
        fx.SeedVersion(id: 2, questionId: 2, skillId: 6, reviewStatus: "Approved", isCurrent: true, sealedAt: t0, updatedAt: t0,
            targetCefr: "A2", label: "A label nobody mapped", createdAt: t0);
        fx.SeedVersion(id: 3, questionId: 3, skillId: 1, reviewStatus: "Approved", isCurrent: true, sealedAt: t0, updatedAt: t0,
            targetCefr: "A2", label: "Numbers", createdAt: t0);

        var summary = await new GetCatalogSummaryHandler(fx.Db.Object, fx.User.Object)
            .Handle(new GetCatalogSummaryQuery(BankType.Placement), default);

        var grammar = Assert.Single(summary.Skills, s => s.SkillCode == "Grammar").DetailLabels!;
        Assert.Equal("grammar.past", grammar.Single(l => l.Label == "Past simple: regular verbs").TopicCode);
        Assert.Equal("grammar.other", grammar.Single(l => l.Label == "A label nobody mapped").TopicCode);
        // Listening has no topics.
        Assert.Null(Assert.Single(summary.Skills, s => s.SkillCode == "Listening").DetailLabels!.Single().TopicCode);
    }

    private sealed class CatalogLabelFixture
    {
        public Mock<IApplicationDbContext> Db { get; } = new();
        public Mock<ICurrentUserService> User { get; } = new();

        public List<User> Users { get; } = [];
        public List<CatalogBank> CatalogBanks { get; } = [];
        public List<SkillArea> SkillAreas { get; } = [];
        public List<LearningObjective> Objectives { get; } = [];
        public List<ContentTopic> Topics { get; } = [];
        public List<Question> Questions { get; } = [];
        public List<QuestionFamily> Families { get; } = [];
        public List<QuestionContentVersion> QuestionVersions { get; } = [];
        public List<QuestionDetailLabel> DetailLabels { get; } = [];
        public List<QuestionObjectiveLink> ObjectiveLinks { get; } = [];
        public List<QuestionTopicLink> TopicLinks { get; } = [];
        public List<QuestionVersionOption> Options { get; } = [];
        public List<QuestionSetVersion> SetVersions { get; } = [];
        public List<QuestionSetItem> SetItems { get; } = [];
        public List<ContentStimulus> Stimuli { get; } = [];
        public List<ContentStimulusVersion> StimulusVersions { get; } = [];
        public List<ContentQualityCheck> QualityChecks { get; } = [];
        public List<QuestionReviewDecision> QuestionReviews { get; } = [];
        public List<QuestionSetReviewDecision> SetReviews { get; } = [];

        private long nextId = 1000;

        public CatalogLabelFixture(UserRole role = UserRole.Coordinator)
        {
            Users.Add(new User { Id = 19, Role = role, Status = UserStatus.Active, FullName = "Coordinator" });
            CatalogBanks.Add(new CatalogBank
            {
                BankId = 4,
                Status = "Active",
                ManagementScope = "CoordinatorShared",
                Bank = new QuestionBank { Id = 4, Type = BankType.Placement, Name = "Placement Bank" }
            });
            SkillAreas.AddRange(
            [
                new SkillArea { Id = 1, Name = "Listening" },
                new SkillArea { Id = 3, Name = "Reading" },
                new SkillArea { Id = 6, Name = "Grammar" },
                new SkillArea { Id = 7, Name = "Vocabulary" }
            ]);

            User.SetupGet(x => x.IsAuthenticated).Returns(true);
            User.SetupGet(x => x.UserId).Returns("19");

            Db.Setup(x => x.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
            Db.Setup(x => x.ExecuteCatalogAuthoringAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((Func<CancellationToken, Task> op, CancellationToken ct) => op(ct));
            Db.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            Db.Setup(x => x.ReloadCatalogSealedContentAsync(It.IsAny<IReadOnlyCollection<long>>(), It.IsAny<CancellationToken>()))
                .Callback<IReadOnlyCollection<long>, CancellationToken>((setIds, _) =>
                {
                    foreach (var set in SetVersions.Where(s => setIds.Contains(s.Id)))
                    {
                        set.SealedAt = DateTimeOffset.UtcNow;
                        set.ContentHash ??= "sealed-set-hash";
                        foreach (var item in set.Items)
                        {
                            var q = QuestionVersions.Single(v => v.Id == item.QuestionVersionId);
                            q.SealedAt = set.SealedAt;
                            q.ContentHash ??= "sealed-q-hash";
                        }
                    }
                })
                .Returns(Task.CompletedTask);

            Db.SetupGet(x => x.Users).Returns(Wrap(Users));
            Db.SetupGet(x => x.CatalogBanks).Returns(Wrap(CatalogBanks));
            Db.SetupGet(x => x.QuestionBanks).Returns(Wrap(CatalogBanks.Select(b => b.Bank!).ToList()));
            Db.SetupGet(x => x.SkillAreas).Returns(Wrap(SkillAreas));
            Db.SetupGet(x => x.LearningObjectives).Returns(Wrap(Objectives));
            Db.SetupGet(x => x.ContentTopics).Returns(Wrap(Topics));
            Db.SetupGet(x => x.Questions).Returns(Wrap(Questions, e => e.Id = ++nextId));
            Db.SetupGet(x => x.QuestionFamilies).Returns(Wrap(Families, e => e.Id = ++nextId));
            Db.SetupGet(x => x.QuestionContentVersions).Returns(Wrap(QuestionVersions, e => e.Id = ++nextId));
            Db.SetupGet(x => x.QuestionDetailLabels).Returns(Wrap(DetailLabels));
            Db.SetupGet(x => x.QuestionObjectiveLinks).Returns(Wrap(ObjectiveLinks));
            Db.SetupGet(x => x.QuestionTopicLinks).Returns(Wrap(TopicLinks));
            Db.SetupGet(x => x.QuestionVersionOptions).Returns(Wrap(Options));
            Db.SetupGet(x => x.QuestionSetVersions).Returns(Wrap(SetVersions, e => e.Id = ++nextId));
            Db.SetupGet(x => x.QuestionSetItems).Returns(Wrap(
                SetItems,
                item =>
                {
                    item.SetVersion ??= SetVersions.SingleOrDefault(s => s.Id == item.SetVersionId)!;
                    item.QuestionVersion ??= QuestionVersions.SingleOrDefault(q => q.Id == item.QuestionVersionId)!;
                    if (item.SetVersion is not null && !item.SetVersion.Items.Contains(item))
                        item.SetVersion.Items.Add(item);
                },
                item => item.SetVersion?.Items.Remove(item)));
            Db.SetupGet(x => x.ContentStimuli).Returns(Wrap(Stimuli, e => e.Id = ++nextId));
            Db.SetupGet(x => x.ContentStimulusVersions).Returns(Wrap(StimulusVersions, e => e.Id = ++nextId));
            Db.SetupGet(x => x.ContentQualityChecks).Returns(Wrap(QualityChecks, e => e.Id = ++nextId));
            Db.SetupGet(x => x.QuestionReviewDecisions).Returns(Wrap(QuestionReviews, e => e.Id = ++nextId));
            Db.SetupGet(x => x.QuestionSetReviewDecisions).Returns(Wrap(SetReviews, e => e.Id = ++nextId));
            Db.SetupGet(x => x.ContentSourceReferences).Returns(Wrap(new List<ContentSourceReference>()));
            Db.SetupGet(x => x.SourceSegments).Returns(Wrap(new List<SourceSegment>()));
            Db.SetupGet(x => x.SourceDocumentVersions).Returns(Wrap(new List<SourceDocumentVersion>()));
            Db.SetupGet(x => x.AssessmentQuestions).Returns(Wrap(new List<AssessmentQuestion>()));
            Db.SetupGet(x => x.Assessments).Returns(Wrap(new List<Assessment>()));
        }

        public CatalogQuestionInput QuestionInput(
            int skillId,
            string skillCode,
            string prompt,
            long? id = null,
            long? supersedesVersionId = null,
            DateTimeOffset? expectedUpdatedAt = null,
            string targetCefr = "A2",
            string? detailLabel = null) => new()
        {
            Id = id,
            SupersedesVersionId = supersedesVersionId,
            ExpectedUpdatedAt = expectedUpdatedAt,
            BankType = BankType.Placement,
            SkillAreaId = skillId,
            SkillCode = skillCode,
            Type = QuestionType.SingleChoice,
            Prompt = prompt,
            TargetCefr = targetCefr,
            DetailLabel = detailLabel,
            Options = [new("A", "stays", 0, true), new("B", "will stay", 1, false)],
            Explanation = new("Grammar explanation.")
        };

        public void SeedVersion(
            long id,
            long questionId,
            int skillId,
            string reviewStatus,
            bool isCurrent,
            DateTimeOffset? sealedAt,
            DateTimeOffset updatedAt,
            string targetCefr,
            string? label,
            DateTimeOffset createdAt,
            DateTimeOffset? deletedAt = null)
        {
            var q = new QuestionContentVersion
            {
                Id = id,
                QuestionId = questionId,
                BankId = 4,
                FamilyId = 10,
                SkillAreaId = skillId,
                VersionNumber = 1,
                Type = nameof(QuestionType.SingleChoice),
                Prompt = $"Prompt for Q-{questionId}",
                TargetCefr = targetCefr,
                ReviewStatus = reviewStatus,
                EligibilityStatus = reviewStatus == "Approved" ? "Eligible" : "Unvalidated",
                IsCurrentForSelection = isCurrent,
                SealedAt = sealedAt,
                CreatedBy = 19,
                UpdatedAt = updatedAt,
                DeletedAt = deletedAt,
                ExplanationJson = """{"rationale":"Explanation."}"""
            };
            q.Options.Add(new QuestionVersionOption { Id = id * 10 + 1, QuestionVersionId = id, OptionKey = "A", Content = "A", DisplayOrder = 0, IsCorrect = true });
            q.Options.Add(new QuestionVersionOption { Id = id * 10 + 2, QuestionVersionId = id, OptionKey = "B", Content = "B", DisplayOrder = 1, IsCorrect = false });
            QuestionVersions.Add(q);

            var set = new QuestionSetVersion
            {
                Id = id + 5000,
                BankId = 4,
                SetKey = $"single:{questionId}",
                VersionNumber = 1,
                Title = q.Prompt,
                ReviewStatus = reviewStatus,
                EligibilityStatus = q.EligibilityStatus,
                IsCurrentForSelection = isCurrent,
                SealedAt = sealedAt,
                CreatedBy = 19,
                UpdatedAt = updatedAt,
                DeletedAt = deletedAt
            };
            var item = new QuestionSetItem
            {
                BankId = 4,
                SetVersionId = set.Id,
                SetVersion = set,
                QuestionVersionId = q.Id,
                QuestionVersion = q,
                DisplayOrder = 0
            };
            set.Items.Add(item);
            SetVersions.Add(set);
            SetItems.Add(item);

            if (!string.IsNullOrWhiteSpace(label))
            {
                DetailLabels.Add(new QuestionDetailLabel
                {
                    QuestionId = questionId,
                    BankId = 4,
                    SkillAreaId = skillId,
                    Label = label,
                    LabelKey = CatalogDetailLabel.ToKey(label),
                    CreatedAt = createdAt,
                    UpdatedAt = updatedAt,
                    UpdatedBy = 19
                });
            }
        }

        private static DbSet<T> Wrap<T>(List<T> items, Action<T>? onAdd = null, Action<T>? onRemove = null) where T : class
        {
            var mock = items.BuildMockDbSet();
            mock.Setup(s => s.Add(It.IsAny<T>())).Callback<T>(entity =>
            {
                onAdd?.Invoke(entity);
                items.Add(entity);
            });
            mock.Setup(s => s.AddRange(It.IsAny<IEnumerable<T>>())).Callback<IEnumerable<T>>(entities =>
            {
                foreach (var entity in entities)
                {
                    onAdd?.Invoke(entity);
                    items.Add(entity);
                }
            });
            mock.Setup(s => s.Remove(It.IsAny<T>())).Callback<T>(entity =>
            {
                onRemove?.Invoke(entity);
                items.Remove(entity);
            });
            mock.Setup(s => s.RemoveRange(It.IsAny<IEnumerable<T>>())).Callback<IEnumerable<T>>(entities =>
            {
                foreach (var entity in entities.ToArray())
                {
                    onRemove?.Invoke(entity);
                    items.Remove(entity);
                }
            });
            return mock.Object;
        }
    }
}

