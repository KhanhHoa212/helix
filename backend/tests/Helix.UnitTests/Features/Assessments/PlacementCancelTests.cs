using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.QuestionCatalog;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Moq;
using System.Text.Json;

namespace Helix.UnitTests.Features.Assessments;

/// <summary>Starting, saving, and settling a Placement attempt. An expired attempt below the policy's answer minimum is
/// cancelled without a result.</summary>
public class PlacementCancelTests
{
    private const long StudentId = 5;
    private static PlacementPolicyInput Policy => new("A2", ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"], 24, 40, 8, 30, 1, 4, 75, 50, 3);

    private sealed class Fixture
    {
        public List<User> Users { get; } = [new User { Id = StudentId, FullName = "Student", Email = "student@example.invalid", Role = UserRole.Student, Status = UserStatus.Active }];
        public List<AssessmentAttempt> Attempts { get; } = [];
        public List<AttemptDeliverySnapshot> Snapshots { get; } = [];
        public List<DeliveryBlock> Blocks { get; } = [];
        public List<DeliveryResponseDraft> Drafts { get; } = [];
        public List<ResultEstimate> Estimates { get; } = [];
        public Mock<IApplicationDbContext> Context { get; } = MockDbSetFactory.CreateContext();
        public Fixture(bool cancelSchema = true)
        {
            Context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(Users).Object);
            Context.SetupGet(c => c.AssessmentAttempts).Returns(MockDbSetFactory.Create(Attempts).Object);
            Context.SetupGet(c => c.AttemptDeliverySnapshots).Returns(MockDbSetFactory.Create(Snapshots).Object);
            Context.SetupGet(c => c.DeliveryBlocks).Returns(MockDbSetFactory.Create(Blocks).Object);
            Context.SetupGet(c => c.DeliveryItems).Returns(MockDbSetFactory.Create(new List<DeliveryItem>()).Object);
            Context.SetupGet(c => c.DeliveryResponses).Returns(MockDbSetFactory.Create(new List<DeliveryResponse>()).Object);
            Context.SetupGet(c => c.DeliveryResponseDrafts).Returns(MockDbSetFactory.Create(Drafts).Object);
            Context.SetupGet(c => c.PlacementItemPresentations).Returns(MockDbSetFactory.Create(new List<PlacementItemPresentation>()).Object);
            Context.SetupGet(c => c.QuestionContentVersions).Returns(MockDbSetFactory.Create(new List<QuestionContentVersion>()).Object);
            Context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea>()).Object);
            Context.SetupGet(c => c.QuestionSetVersions).Returns(MockDbSetFactory.Create(new List<QuestionSetVersion>()).Object);
            Context.SetupGet(c => c.ContentStimulusVersions).Returns(MockDbSetFactory.Create(new List<ContentStimulusVersion>()).Object);
            Context.SetupGet(c => c.ResponseEvaluations).Returns(MockDbSetFactory.Create(new List<ResponseEvaluation>()).Object);
            Context.SetupGet(c => c.ResultEstimates).Returns(MockDbSetFactory.Create(Estimates).Object);
            Context.SetupGet(c => c.CatalogBanks).Returns(MockDbSetFactory.Create(new List<CatalogBank>()).Object);
            Context.Setup(c => c.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
            Context.Setup(c => c.HasPlacementCompletionSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
            Context.Setup(c => c.HasPlacementCancelSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(cancelSchema);
            Context.Setup(c => c.ExecutePlacementSessionAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> operation, CancellationToken ct) => operation(ct));
        }
        /// <summary>An in-progress test with one question on screen, started <paramref name="minutesAgo"/> minutes ago.</summary>
        public AssessmentAttempt Attempt(int minutesAgo, AttemptStatus status = AttemptStatus.InProgress)
        {
            var skills = AdaptivePlacementPolicy.Skills.Select((s, i) => (s, id: i + 1)).ToDictionary(x => x.s, x => x.id);
            var attempt = new AssessmentAttempt { Id = 1, StudentId = StudentId, AssessmentId = 1, Status = status,
                StartedAt = DateTimeOffset.UtcNow.AddMinutes(-minutesAgo) };
            Attempts.Add(attempt);
            Snapshots.Add(new AttemptDeliverySnapshot { AttemptId = 1, BlueprintVersionId = 1, AlgorithmVersion = AdaptivePlacementPolicy.Algorithm,
                PolicySnapshotJson = AdaptivePlacementPolicy.Snapshot(Policy, skills), ProgressRevision = 3 });
            Blocks.Add(new DeliveryBlock { Id = 10, AssessmentAttemptId = 1, Status = "Delivered", SequenceNo = 1 });
            return attempt;
        }
        public ICurrentUserService Student()
        {
            var actor = new Mock<ICurrentUserService>();
            actor.SetupGet(a => a.IsAuthenticated).Returns(true);
            actor.SetupGet(a => a.UserId).Returns(StudentId.ToString());
            return actor.Object;
        }
        public Task<AdaptivePlacementState> Cancel() =>
            new CancelAdaptivePlacementHandler(Context.Object, Student()).Handle(new CancelAdaptivePlacementCommand(1), CancellationToken.None);
        public Task<AdaptivePlacementState> Finish(long? blockId = 10) =>
            new FinishAdaptivePlacementHandler(Context.Object, Student()).Handle(new FinishAdaptivePlacementCommand(1, 3, blockId, []), CancellationToken.None);
        public Task<AdaptivePlacementAvailability> Availability() =>
            new GetAdaptivePlacementAvailabilityHandler(Context.Object, Student()).Handle(new GetAdaptivePlacementAvailabilityQuery(), CancellationToken.None);

        public Task<AdaptivePlacementState> Start() =>
            new StartAdaptivePlacementHandler(Context.Object, Student()).Handle(new StartAdaptivePlacementCommand(), CancellationToken.None);

        public Task<AdaptivePlacementState> Save(long blockId, long revision, params PlacementAnswer[] answers) =>
            new SaveAdaptivePlacementAnswersHandler(Context.Object, Student()).Handle(new SaveAdaptivePlacementAnswersCommand(1, blockId, revision, answers), CancellationToken.None);

        public void PrepareQuestion(bool shown = true)
        {
            Blocks[0].QuestionSetVersionId = 20;
            Context.SetupGet(c => c.QuestionSetVersions).Returns(MockDbSetFactory.Create<QuestionSetVersion>([new() { Id = 20 }]).Object);
            Context.SetupGet(c => c.DeliveryItems).Returns(MockDbSetFactory.Create<DeliveryItem>([new()
            {
                Id = 30, BlockId = 10, QuestionVersionId = 40, SequenceNo = 1, OptionOrderJson = "[\"a\",\"b\"]"
            }]).Object);
            Context.SetupGet(c => c.QuestionContentVersions).Returns(MockDbSetFactory.Create<QuestionContentVersion>([new()
            {
                Id = 40, SkillAreaId = 1, Options = [new() { OptionKey = "a" }, new() { OptionKey = "b" }]
            }]).Object);
            Context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create<SkillArea>([new() { Id = 1, Name = "Grammar" }]).Object);
            if (shown)
            {
                Context.SetupGet(c => c.PlacementItemPresentations).Returns(MockDbSetFactory.Create<PlacementItemPresentation>([new()
                {
                    DeliveryItemId = 30, AbilitySnapshotJson = "{}"
                }]).Object);
            }
        }
    }

    [Fact]
    public async Task Start_WithAnOpenAttempt_ResumesWithoutCreatingAnotherAttempt()
    {
        var fixture = new Fixture();
        var attempt = fixture.Attempt(minutesAgo: 1);

        var state = await fixture.Start();

        Assert.Equal(attempt.Id, state.AttemptId);
        Assert.Equal("Running", state.Status);
        Assert.Single(fixture.Attempts);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Start_WithoutAPlacementBank_RejectsWithoutCreatingAnAttempt()
    {
        var fixture = new Fixture();

        var error = await Assert.ThrowsAsync<ConflictException>(() => fixture.Start());

        Assert.Equal("ADAPTIVE_NOT_AVAILABLE", error.Code);
        Assert.Empty(fixture.Attempts);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Start_WhenCallerIsAMentor_RejectsWithoutCreatingAnAttempt()
    {
        var fixture = new Fixture();
        fixture.Users[0].Role = UserRole.Mentor;

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => fixture.Start());

        Assert.Empty(fixture.Attempts);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Start_AfterRetakeWindow_ProceedsToBankEligibility()
    {
        var fixture = new Fixture();
        var attempt = fixture.Attempt(minutesAgo: 90, AttemptStatus.Graded);
        fixture.Estimates.Add(new ResultEstimate
        {
            AttemptId = attempt.Id, MethodVersion = AdaptivePlacementPolicy.Algorithm,
            CreatedAt = DateTimeOffset.UtcNow - AdaptivePlacementPolicy.RetakeCooldown - TimeSpan.FromDays(1)
        });

        var error = await Assert.ThrowsAsync<ConflictException>(() => fixture.Start());

        Assert.Equal("ADAPTIVE_NOT_AVAILABLE", error.Code);
        Assert.Same(attempt, Assert.Single(fixture.Attempts));
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Start_WithPublishedBank_CreatesAttemptAndShowsFirstQuestion()
    {
        var fixture = new Fixture();
        ConfigurePublishedBank(fixture);

        var state = await fixture.Start();

        var attempt = Assert.Single(fixture.Attempts);
        Assert.Equal(StudentId, attempt.StudentId);
        Assert.Equal(3, attempt.AssessmentId);
        Assert.Equal(1, attempt.AttemptNumber);
        Assert.Equal(attempt.Id, state.AttemptId);
        Assert.Equal("Running", state.Status);
        Assert.Equal(1, state.DeliveredItems);
        Assert.Equal(0, state.SubmittedItems);
        var block = Assert.IsType<PlacementBlock>(state.Block);
        var question = Assert.Single(block.Questions);
        Assert.True(question.ItemId > 0);
        Assert.Equal(2, question.Options.Count);
        Assert.Equal("Delivered", Assert.Single(fixture.Blocks).Status);
        Assert.Equal(AdaptivePlacementPolicy.AlgorithmV3, Assert.Single(fixture.Snapshots).AlgorithmVersion);
    }

    private static void ConfigurePublishedBank(Fixture fixture)
    {
        var policy = new PlacementPolicyInput("A2", ["A2"], 6, 9, 2, 30, 1, 2, 75, 50, 2);
        var skills = AdaptivePlacementPolicy.Skills.Select((name, index) => new SkillArea { Id = index + 1, Name = name }).ToList();
        using var document = JsonDocument.Parse(AdaptivePlacementPolicy.Snapshot(policy, skills.ToDictionary(skill => skill.Name, skill => skill.Id)));
        var snapshot = document.RootElement;
        var readyAt = new DateTimeOffset(2026, 11, 1, 0, 0, 0, TimeSpan.Zero);
        var bank = new CatalogBank
        {
            BankId = 1, ManagementScope = CatalogWorkflowPolicy.SharedScope, Status = "Active", LegacyPlacementRetiredAt = readyAt,
            Bank = new QuestionBank { Id = 1, Type = BankType.Placement }
        };
        var published = new PlacementBlueprintVersion
        {
            Id = 2, BankId = bank.BankId, Code = PlacementConfigurationReader.Code, Status = "Published",
            AlgorithmVersion = AdaptivePlacementPolicy.AlgorithmV3, RoutingJson = snapshot.GetProperty("routing").GetRawText(),
            StoppingPolicyJson = snapshot.GetProperty("stopping").GetRawText(), TimePolicyJson = snapshot.GetProperty("time").GetRawText()
        };
        var sets = new List<QuestionSetVersion>();
        foreach (var skill in skills)
        {
            var questions = Enumerable.Range(1, 2).Select(number => new QuestionContentVersion
            {
                Id = skill.Id * 10 + number, BankId = bank.BankId, SkillAreaId = skill.Id, TargetCefr = "A2",
                ReviewStatus = "Approved", EligibilityStatus = "Eligible", SealedAt = readyAt,
                FamilyId = skill.Id * 10 + number, Family = new QuestionFamily { ProtectedPurpose = "Placement" },
                Prompt = $"Sample {skill.Name} question {number}",
                Options = [new() { OptionKey = "a", Content = "Option A", IsCorrect = true }, new() { OptionKey = "b", Content = "Option B" }]
            }).ToArray();
            var groups = skill.Name == "Reading" ? new[] { questions } : questions.Select(question => new[] { question }).ToArray();
            foreach (var group in groups)
            {
                sets.Add(new QuestionSetVersion
                {
                    Id = group[0].Id, BankId = bank.BankId, SealedAt = readyAt, IsCurrentForSelection = true,
                    ReviewStatus = "Approved", EligibilityStatus = "Eligible", StimulusVersionId = skill.Name == "Reading" ? 31 : null,
                    Items = group.Select((question, index) => new QuestionSetItem
                    {
                        QuestionVersionId = question.Id, QuestionVersion = question, DisplayOrder = index
                    }).ToList()
                });
            }
        }
        var context = fixture.Context;
        context.SetupGet(c => c.CatalogBanks).Returns(MockDbSetFactory.Create<CatalogBank>([bank]).Object);
        context.SetupGet(c => c.PlacementBlueprintVersions).Returns(MockDbSetFactory.Create<PlacementBlueprintVersion>([published]).Object);
        context.SetupGet(c => c.Assessments).Returns(MockDbSetFactory.Create<Assessment>([new() { Id = 3, Status = AssessmentStatus.Published }]).Object);
        context.SetupGet(c => c.AssessmentDeliveryConfigs).Returns(MockDbSetFactory.Create<AssessmentDeliveryConfig>([new() { AssessmentId = 3, BlueprintVersionId = 2 }]).Object);
        context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(skills).Object);
        context.SetupGet(c => c.QuestionSetVersions).Returns(MockDbSetFactory.Create(sets, evaluateEfConstants: true).Object);
        context.SetupGet(c => c.QuestionContentVersions).Returns(MockDbSetFactory.Create(sets.SelectMany(set => set.Items).Select(item => item.QuestionVersion).ToList()).Object);
        context.SetupGet(c => c.ContentStimulusVersions).Returns(MockDbSetFactory.Create<ContentStimulusVersion>([new()
        {
            Id = 31, StimulusId = 30, Kind = "Reading", Text = "Sample reading passage.", SealedAt = readyAt
        }]).Object);
        context.SetupGet(c => c.ContentStimuli).Returns(MockDbSetFactory.Create<ContentStimulus>([new() { Id = 30, Status = "Active" }]).Object);
        context.SetupGet(c => c.StudentContentExposures).Returns(MockDbSetFactory.Create<StudentContentExposure>([]).Object);
        var items = new List<DeliveryItem>();
        var deliveryItems = MockDbSetFactory.Create(items);
        deliveryItems.Setup(set => set.AddRange(It.IsAny<IEnumerable<DeliveryItem>>())).Callback<IEnumerable<DeliveryItem>>(items.AddRange);
        context.SetupGet(c => c.DeliveryItems).Returns(deliveryItems.Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() =>
        {
            var attempt = Assert.Single(fixture.Attempts);
            attempt.Id = 40;
            if (fixture.Blocks.Count == 1)
            {
                fixture.Blocks[0].Id = 50;
                foreach (var item in items)
                {
                    item.Id = 100 + item.SequenceNo;
                    item.BlockId = 50;
                }
            }
            return 1;
        });
    }

    [Fact]
    public async Task Save_WithAValidAnswer_PersistsTheDraftAndAdvancesTheRevision()
    {
        var fixture = new Fixture();
        fixture.Attempt(minutesAgo: 1);
        fixture.PrepareQuestion();

        var state = await fixture.Save(10, 3, new PlacementAnswer(30, ["a"]));

        Assert.Equal(4, state.Revision);
        Assert.Equal(0, state.SubmittedItems);
        var question = Assert.Single(Assert.IsType<PlacementBlock>(state.Block).Questions);
        Assert.Equal("a", Assert.Single(question.SelectedKeys));
        Assert.Equal(30, Assert.Single(fixture.Drafts).DeliveryItemId);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Theory]
    [InlineData(false, "unknown")]
    [InlineData(true, "a")]
    public async Task Save_WhenSelectionIsInvalid_RejectsWithoutSaving(bool selectTwo, string firstKey)
    {
        var fixture = new Fixture();
        fixture.Attempt(minutesAgo: 1);
        fixture.PrepareQuestion();
        var answer = new PlacementAnswer(30, selectTwo ? [firstKey, "b"] : [firstKey]);

        var error = await Assert.ThrowsAsync<ConflictException>(() => fixture.Save(10, 3, answer));

        Assert.Equal("ADAPTIVE_ANSWERS_INVALID", error.Code);
        Assert.Empty(fixture.Drafts);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Handle_WhenAttemptBelongsToAnotherStudent_RejectsWithoutWriting(bool finish)
    {
        var fixture = new Fixture();
        fixture.Attempt(minutesAgo: 1).StudentId = 99;

        await Assert.ThrowsAsync<NotFoundException>(() => finish ? fixture.Finish() : fixture.Save(10, 3));

        Assert.Empty(fixture.Drafts);
        Assert.Empty(fixture.Estimates);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(31, AttemptStatus.InProgress, "ADAPTIVE_TIME_EXPIRED")]
    [InlineData(1, AttemptStatus.Graded, "ADAPTIVE_ALREADY_FINISHED")]
    public async Task Save_WhenAttemptIsNoLongerRunning_RejectsWithoutWriting(int minutesAgo, AttemptStatus status, string expectedCode)
    {
        var fixture = new Fixture();
        fixture.Attempt(minutesAgo, status);

        var error = await Assert.ThrowsAsync<ConflictException>(() => fixture.Save(10, 3));

        Assert.Equal(expectedCode, error.Code);
        Assert.Empty(fixture.Drafts);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Save_WhenDraftExists_ReplacesSelectionAndAdvancesRevision()
    {
        var fixture = new Fixture();
        fixture.Attempt(minutesAgo: 1);
        fixture.PrepareQuestion();
        var draft = new DeliveryResponseDraft { DeliveryItemId = 30, Revision = 1, ResponseJson = "{\"selectedKeys\":[\"a\"]}" };
        fixture.Drafts.Add(draft);

        var state = await fixture.Save(10, 3, new PlacementAnswer(30, ["b"]));

        Assert.Same(draft, Assert.Single(fixture.Drafts));
        Assert.Equal(2, draft.Revision);
        Assert.Equal(4, state.Revision);
        Assert.Equal("b", Assert.Single(Assert.Single(Assert.IsType<PlacementBlock>(state.Block).Questions).SelectedKeys));
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Fact]
    public async Task Save_WhenQuestionHasNotBeenShown_RejectsWithoutSaving()
    {
        var fixture = new Fixture();
        fixture.Attempt(minutesAgo: 1);
        fixture.PrepareQuestion(shown: false);

        var error = await Assert.ThrowsAsync<ConflictException>(() => fixture.Save(10, 3, new PlacementAnswer(30, ["a"])));

        Assert.Equal("ADAPTIVE_BLOCK_CHANGED", error.Code);
        Assert.Empty(fixture.Drafts);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Save_WithNegativeRevision_RejectsWithoutSaving()
    {
        var fixture = new Fixture();
        fixture.Attempt(minutesAgo: 1);

        var error = await Assert.ThrowsAsync<ConflictException>(() => fixture.Save(10, -1));

        Assert.Equal("ADAPTIVE_ANSWERS_INVALID", error.Code);
        Assert.Empty(fixture.Drafts);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Finish_WithMinimumSubmittedAnswers_SavesResultAndReturnsCompletedState()
    {
        var fixture = new Fixture();
        var attempt = fixture.Attempt(minutesAgo: 1);
        var block = Assert.Single(fixture.Blocks);
        block.Status = "Submitted";
        var skills = AdaptivePlacementPolicy.Skills.Select((name, index) => new SkillArea { Id = index + 1, Name = name }).ToList();
        var questions = skills.SelectMany(skill => Enumerable.Range(1, 8).Select(number => new QuestionContentVersion
        {
            Id = skill.Id * 10 + number, SkillAreaId = skill.Id, TargetCefr = "A2"
        })).ToList();
        var items = questions.Select(question => new DeliveryItem { Id = question.Id, BlockId = block.Id, QuestionVersionId = question.Id }).ToList();
        var answers = items.Select(item => new DeliveryResponse { Id = item.Id, DeliveryItemId = item.Id }).ToList();
        var grades = answers.Select(answer => new ResponseEvaluation
        {
            ResponseId = answer.Id, State = "Published", EarnedPoints = 1m, MaxPoints = 1m
        }).ToList();
        fixture.Context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(skills).Object);
        fixture.Context.SetupGet(c => c.QuestionContentVersions).Returns(MockDbSetFactory.Create(questions).Object);
        fixture.Context.SetupGet(c => c.DeliveryItems).Returns(MockDbSetFactory.Create(items).Object);
        fixture.Context.SetupGet(c => c.DeliveryResponses).Returns(MockDbSetFactory.Create(answers).Object);
        fixture.Context.SetupGet(c => c.ResponseEvaluations).Returns(MockDbSetFactory.Create(grades).Object);

        var state = await fixture.Finish(blockId: null);

        Assert.Equal("Completed", state.Status);
        Assert.Equal(24, state.SubmittedItems);
        Assert.Equal(AttemptStatus.Graded, attempt.Status);
        var estimate = Assert.Single(fixture.Estimates);
        Assert.Equal(attempt.Id, estimate.AttemptId);
        Assert.Equal(24m, estimate.EarnedPoints);
        Assert.Equal("A2", estimate.EstimatedCefr);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(10, 2, "ADAPTIVE_REVISION_CONFLICT")]
    [InlineData(11, 3, "ADAPTIVE_BLOCK_CHANGED")]
    public async Task Save_WhenRevisionOrBlockChanged_RejectsWithoutWriting(long blockId, long revision, string code)
    {
        var fixture = new Fixture();
        fixture.Attempt(minutesAgo: 1);

        var error = await Assert.ThrowsAsync<ConflictException>(() => fixture.Save(blockId, revision));

        Assert.Equal(code, error.Code);
        Assert.Empty(fixture.Drafts);
        Assert.Equal(3, Assert.Single(fixture.Snapshots).ProgressRevision);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Save_WithDuplicateAnswers_RejectsWithoutWriting()
    {
        var fixture = new Fixture();
        fixture.Attempt(minutesAgo: 1);
        var answer = new PlacementAnswer(30, ["a"]);

        var error = await Assert.ThrowsAsync<ConflictException>(() => fixture.Save(10, 3, answer, answer));

        Assert.Equal("ADAPTIVE_ANSWERS_INVALID", error.Code);
        Assert.Empty(fixture.Drafts);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Cancel_WhileTimeRemains_EndsTheTestWithNoResultAndWithdrawsTheQuestion()
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 5);

        var state = await f.Cancel();

        Assert.Equal(AttemptStatus.Cancelled, attempt.Status);
        Assert.NotNull(attempt.SubmittedAt);
        Assert.Equal("Invalidated", f.Blocks.Single().Status);
        Assert.Equal("Cancelled", state.Status);
        Assert.Null(state.Block);
    }

    [Theory]
    [InlineData(AttemptStatus.Graded, "Completed")]
    [InlineData(AttemptStatus.Expired, "Expired")]
    [InlineData(AttemptStatus.Cancelled, "Cancelled")]
    public async Task Cancel_WhenTheTestAlreadyEnded_ChangesNothingAndReportsHowItEnded(AttemptStatus ended, string reported)
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 5, ended);

        var state = await f.Cancel();

        Assert.Equal(ended, attempt.Status);
        Assert.Equal(reported, state.Status);
        Assert.Equal("Delivered", f.Blocks.Single().Status);
    }

    [Fact]
    public async Task Cancel_BeforeTheDatabaseCanRecordIt_RefusesWithAClearCodeAndLeavesTheTestRunning()
    {
        var f = new Fixture(cancelSchema: false); var attempt = f.Attempt(minutesAgo: 5);

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Cancel());

        Assert.Equal("ADAPTIVE_CANCEL_SCHEMA_REQUIRED", error.Code);
        Assert.Equal(AttemptStatus.InProgress, attempt.Status);
    }

    [Fact]
    public async Task Finish_BeforeTheMinimumIsAnswered_IsRefusedAndTheTestKeepsRunning()
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 5);

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Finish());

        Assert.Equal("ADAPTIVE_FINISH_TOO_EARLY", error.Code);
        Assert.Equal(AttemptStatus.InProgress, attempt.Status);
        Assert.Empty(f.Estimates);
    }

    [Fact]
    public async Task Finish_AfterTheTimeRanOutWithTooLittleAnswered_CancelsInsteadOfSavingAResult()
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 45);

        var state = await f.Finish();

        Assert.Equal(AttemptStatus.Cancelled, attempt.Status);
        Assert.Equal("Cancelled", state.Status);
        Assert.Empty(f.Estimates);
    }

    [Fact]
    public async Task Cancel_AfterTheTimeRanOutWithNothingAnswered_StillEndsWithNoResult()
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 45);

        var state = await f.Cancel();

        Assert.Equal(AttemptStatus.Cancelled, attempt.Status);
        Assert.Equal("Cancelled", state.Status);
    }

    [Fact]
    public async Task Availability_OffersATestWithTimeLeftForResumingAndSaysWhenItEnds()
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 10);

        var availability = await f.Availability();

        Assert.Equal(1, availability.ResumeAttemptId);
        Assert.Equal(AttemptStatus.InProgress, attempt.Status);
        Assert.InRange(availability.ResumeExpiresAt!.Value, attempt.StartedAt.AddMinutes(30).AddSeconds(-1), attempt.StartedAt.AddMinutes(30).AddSeconds(1));
    }

    [Fact]
    public async Task Availability_DoesNotOfferATestWhoseTimeRanOut_AndSettlesItInstead()
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 45);

        var availability = await f.Availability();

        Assert.Null(availability.ResumeAttemptId);
        Assert.Null(availability.ResumeExpiresAt);
        Assert.Equal(AttemptStatus.Cancelled, attempt.Status); // nothing was answered, so nothing to report
    }

    [Fact]
    public async Task Availability_WhenSettlingAnExpiredTestConflicts_StillAnswersWithoutOfferingIt()
    {
        var f = new Fixture(); var attempt = f.Attempt(minutesAgo: 45);
        f.Context.Setup(c => c.ExecutePlacementSessionAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new ConflictException("changed", "ADAPTIVE_CONTENT_CHANGED"));

        var availability = await f.Availability();

        Assert.Null(availability.ResumeAttemptId);
        Assert.Equal(AttemptStatus.InProgress, attempt.Status); // the next read settles it
    }

    [Theory]
    [InlineData("StudentFinished", 23, false, AdaptivePlacementPolicy.Settlement.TooEarly)]
    [InlineData("StudentFinished", 24, false, AdaptivePlacementPolicy.Settlement.Finish)]
    [InlineData("TimeExpired", 23, true, AdaptivePlacementPolicy.Settlement.Cancel)]
    [InlineData("TimeExpired", 24, true, AdaptivePlacementPolicy.Settlement.Finish)]
    [InlineData("TimeExpired", 0, false, AdaptivePlacementPolicy.Settlement.Finish)] // the database cannot record a cancelled test yet
    [InlineData("PoolExhausted", 10, true, AdaptivePlacementPolicy.Settlement.Finish)]
    [InlineData("MaximumItems", 40, true, AdaptivePlacementPolicy.Settlement.Finish)]
    public void Settle_SavesAResultOnlyOnceEnoughWasAnswered(string reason, int answered, bool canCancel, AdaptivePlacementPolicy.Settlement expected) =>
        Assert.Equal(expected, AdaptivePlacementPolicy.Settle(reason, answered, Policy, canCancel));

    [Theory]
    [InlineData(AttemptStatus.InProgress, "Running")]
    [InlineData(AttemptStatus.Graded, "Completed")]
    [InlineData(AttemptStatus.Submitted, "Completed")]
    [InlineData(AttemptStatus.Expired, "Expired")]
    [InlineData(AttemptStatus.Cancelled, "Cancelled")]
    public void StatusOf_NamesEveryAttemptStatusForTheClient(AttemptStatus status, string name) =>
        Assert.Equal(name, AdaptivePlacementViews.StatusOf(status));

    [Fact]
    public void Model_AcceptsAndStoresTheCancelledStatus()
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options);
        // Check constraints are only kept in the design-time model.
        var attempts = db.GetService<IDesignTimeModel>().Model.FindEntityType(typeof(AssessmentAttempt))!;

        Assert.Contains("'cancelled'", attempts.GetCheckConstraints().Single(c => c.Name == "ck_attempts_status").Sql);
        var converter = attempts.FindProperty(nameof(AssessmentAttempt.Status))!.GetValueConverter()!;
        Assert.Equal("cancelled", converter.ConvertToProvider(AttemptStatus.Cancelled));
        Assert.Equal(AttemptStatus.Cancelled, converter.ConvertFromProvider("cancelled"));
    }
}
