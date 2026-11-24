using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.ProficiencySummary;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.ProficiencySummary;

public class ProficiencySummaryTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 24, 3, 0, 0, TimeSpan.Zero);

    private static ProficiencyEvidence Evidence(bool enough = true) => ProficiencyEvidenceRules.Build(new ProficiencyEvidenceInput(
        null, enough ? [Now.AddDays(-1)] : [],
        [
            .. Enumerable.Repeat(new AnsweredItem("Vocabulary", "B1", "Phrasal verbs", false), 3), new("Vocabulary", "B1", "Phrasal verbs", true),
            .. Enumerable.Repeat(new AnsweredItem("Grammar", "A2", "Inversion", true), 4), new("Grammar", "A2", "Inversion", false)
        ],
        ["articles"], null, null, new ActivityEvidence(2, 0, 0), ["Pass the exam"], [], Now));

    private static ProficiencySummaryPoint P(string text, params string[] ids) => new(text, ids);

    private static ProficiencySummaryContent Content(ProficiencySummaryPoint[]? strengths = null, ProficiencySummaryPoint[]? improvements = null,
        ProficiencySummaryPoint[]? next = null, string summary = "Grammar is going well; vocabulary needs work.") =>
        new(summary, strengths ?? [P("You handle inversion well (4/5).", "topic:Grammar:inversion")],
            improvements ?? [P("Phrasal verbs were hard (1/4).", "topic:Vocabulary:phrasal verbs")],
            next ?? [P("Learn five phrasal verbs a day.")]);

    // ---- what is accepted from a model

    [Fact]
    public void Accept_KeepsPointsBackedByEvidence_AndRemovesIdsWrittenIntoTheText()
    {
        var accepted = ProficiencySummaryPrompt.Accept(Content(
            strengths: [P("Inversion is solid (topic:Grammar:inversion).", "topic:Grammar:inversion", "made-up"), P("No evidence here.")]), Evidence());

        Assert.NotNull(accepted);
        var strength = Assert.Single(accepted!.Strengths);
        Assert.Equal("Inversion is solid.", strength.Text);
        Assert.Equal(["topic:Grammar:inversion"], strength.EvidenceIds);
        Assert.Single(accepted.NextSteps);
    }

    [Fact]
    public void Accept_DropsAStrengthResting_OnATopicMostlyWrong_AndTheReverse()
    {
        var accepted = ProficiencySummaryPrompt.Accept(Content(
            strengths: [P("Phrasal verbs are a strength.", "topic:Vocabulary:phrasal verbs")],
            improvements: [P("Inversion needs work.", "topic:Grammar:inversion"), P("Watch your articles when speaking.", "speaking:1")]), Evidence());

        Assert.Empty(accepted!.Strengths);
        Assert.Equal(["speaking:1"], accepted.Improvements.Single().EvidenceIds);
    }

    [Theory]
    [InlineData("You got 3/4 on phrasal verbs.")]        // a count the evidence does not hold
    [InlineData("You got 25% of phrasal verbs right.")]   // percentages are never computed
    [InlineData("Your evidence ids show progress.")]     // internal wording
    public void Accept_RefusesAnAnswerThatQuotesWhatTheEvidenceDoesNotSay(string summary)
    {
        Assert.Null(ProficiencySummaryPrompt.Accept(Content(summary: summary), Evidence()));
    }

    [Fact]
    public void Accept_RefusesAnAnswerWithoutSummaryOrNextStep()
    {
        Assert.Null(ProficiencySummaryPrompt.Accept(Content(summary: " "), Evidence()));
        Assert.Null(ProficiencySummaryPrompt.Accept(Content(next: []), Evidence()));
        Assert.Null(ProficiencySummaryPrompt.Accept(null, Evidence()));
    }

    [Fact]
    public void Build_GivesTheModelTheFactsWithTheirIds_AndNothingThatNamesTheStudent()
    {
        var prompt = ProficiencySummaryPrompt.Build(Evidence(), "vi");

        Assert.Contains("OUTPUT_LANGUAGE=vi", prompt);
        Assert.Contains("\"id\":\"topic:Vocabulary:phrasal verbs\"", prompt);
        Assert.Contains("\"right\":\"1/4\"", prompt);
        Assert.Contains("Pass the exam", prompt);
        Assert.DoesNotContain("studentId", prompt, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Sources_NameWhereTheEvidenceComesFrom()
    {
        Assert.Equal(["Placement", "Speaking", "Mentor"], ProficiencySummaryPrompt.Sources(["mentor", "speaking:1", "band:Grammar:B1", "topic:x"]));
        Assert.Empty(ProficiencySummaryPrompt.Sources(["other"]));
    }

    [Fact]
    public void Fallback_PicksStrongAndWeakTopics_ThenSpeakingPatterns()
    {
        var fallback = ProficiencySummaryFallbackRules.Build(Evidence());

        Assert.Equal(("Topic", "Grammar", "Inversion", 4, 5), Tuple(fallback.Strengths[0]));
        Assert.Equal(("Topic", "Vocabulary", "Phrasal verbs", 1, 4), Tuple(fallback.Improvements[0]));
        Assert.Contains(fallback.Improvements, i => i.Kind == "Speaking" && i.Label == "articles");
    }

    private static (string, string?, string, int?, int?) Tuple(ProficiencyFallbackItem i) => (i.Kind, i.Skill, i.Label, i.Correct, i.Total);

    // ---- the handlers

    private sealed class Fixture
    {
        public readonly Mock<IApplicationDbContext> Db = new();
        public readonly Mock<IProficiencySummaryGenerator> Generator = new();
        public readonly List<StudentProficiencySummary> Rows = [];
        public bool Schema = true;

        public Fixture(bool graded = true)
        {
            Db.Setup(c => c.HasProficiencySummarySchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() => Schema);
            Db.Setup(c => c.Users).Returns(new List<User> { new() { Id = 10, Role = UserRole.Student, Status = UserStatus.Active } }.BuildMockDbSet().Object);
            // A Grammar level from the ledger, so a summary has a skill to cite.
            var ledger = new[] { new LearningEvidence(EvidenceSources.Placement, "1", "Grammar", null, 0.8m, EvidenceFinality.Final, 1.0m, "A2", Now.AddDays(-1)) };
            var state = System.Text.Json.JsonSerializer.Serialize(
                LearningStateWriter.Document.From(SkillMasteryProjector.Project(ledger, Now), ledger.Length, Now, new Dictionary<string, long>()),
                LearningStateWriter.Json);
            Db.Setup(c => c.StudentAiMemories).Returns(new List<StudentAiMemory> { new() { StudentId = 10, SkillMasteryJson = state } }.BuildMockDbSet().Object);
            Db.Setup(c => c.AssessmentAttempts).Returns(new List<AssessmentAttempt>
                { new() { Id = 1, StudentId = 10, Status = graded ? AttemptStatus.Graded : AttemptStatus.Cancelled } }.BuildMockDbSet().Object);
            Db.Setup(c => c.ResultEstimates).Returns(new List<ResultEstimate>
                { new() { Id = 1, AttemptId = 1, IsCurrent = true, MethodVersion = AdaptivePlacementPolicy.AlgorithmV3, CreatedAt = Now.AddDays(-1) } }.BuildMockDbSet().Object);
            Db.Setup(c => c.DeliveryBlocks).Returns(new List<DeliveryBlock> { new() { Id = 1, AssessmentAttemptId = 1 } }.BuildMockDbSet().Object);
            Db.Setup(c => c.DeliveryItems).Returns(new List<DeliveryItem> { new() { Id = 1, BlockId = 1, QuestionVersionId = 1, MaxPointsSnapshot = 1m } }.BuildMockDbSet().Object);
            Db.Setup(c => c.DeliveryResponses).Returns(new List<DeliveryResponse> { new() { Id = 1, DeliveryItemId = 1 } }.BuildMockDbSet().Object);
            Db.Setup(c => c.ResponseEvaluations).Returns(new List<ResponseEvaluation>
                { new() { Id = 1, ResponseId = 1, IsCurrent = true, State = "Published", EarnedPoints = 1m } }.BuildMockDbSet().Object);
            Db.Setup(c => c.QuestionContentVersions).Returns(new List<QuestionContentVersion>
                { new() { Id = 1, QuestionId = 7, SkillAreaId = 6, TargetCefr = "A2" } }.BuildMockDbSet().Object);
            Db.Setup(c => c.QuestionDetailLabels).Returns(new List<QuestionDetailLabel>().BuildMockDbSet().Object);
            Db.Setup(c => c.SkillAreas).Returns(new List<SkillArea> { new() { Id = 6, Name = "Grammar" } }.BuildMockDbSet().Object);
            Db.Setup(c => c.Grades).Returns(new List<Grade>().BuildMockDbSet().Object);
            Db.Setup(c => c.AiPracticeSessions).Returns(new List<AiPracticeSession>().BuildMockDbSet().Object);
            Db.Setup(c => c.ListeningQuizAttempts).Returns(new List<ListeningQuizAttempt>().BuildMockDbSet().Object);
            Db.Setup(c => c.DictationGameAttempts).Returns(new List<DictationGameAttempt>().BuildMockDbSet().Object);
            Db.Setup(c => c.LearningProfiles).Returns(new List<LearningProfile>().BuildMockDbSet().Object);
            var rows = Rows.BuildMockDbSet();
            rows.Setup(s => s.Add(It.IsAny<StudentProficiencySummary>())).Callback<StudentProficiencySummary>(Rows.Add);
            Db.Setup(c => c.StudentProficiencySummaries).Returns(rows.Object);
            Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }

        public Task<ProficiencySummaryView> Get() => new GetProficiencySummaryHandler(Db.Object, User(), Clock()).Handle(new("vi-VN"), default);
        public Task<ProficiencySummaryView> Generate() =>
            new GenerateProficiencySummaryHandler(Db.Object, User(), Clock(), Generator.Object).Handle(new("vi"), default);

        private static ICurrentUserService User()
        {
            var user = new Mock<ICurrentUserService>();
            user.SetupGet(u => u.IsAuthenticated).Returns(true);
            user.SetupGet(u => u.UserId).Returns("10");
            return user.Object;
        }

        private static IDateTimeService Clock()
        {
            var clock = new Mock<IDateTimeService>();
            clock.SetupGet(c => c.UtcNow).Returns(Now.UtcDateTime);
            return clock.Object;
        }
    }

    private static readonly ProficiencySummaryContent Valid = new("Grammar went well in your test.",
        [P("You answered the A2 grammar questions.", "skill:Grammar")], [], [P("Try a B1 grammar drill.")]);

    [Fact]
    public async Task Get_WithoutTheTable_IsUnavailable_AndNeverAsks()
    {
        var f = new Fixture { Schema = false };

        Assert.Equal(ProficiencySummaryStatus.Unavailable, (await f.Get()).Status);
        Assert.Equal(ProficiencySummaryStatus.Unavailable, (await f.Generate()).Status);
        f.Generator.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task Generate_WithoutAFinishedTest_SendsNothingToTheProvider()
    {
        var f = new Fixture(graded: false);

        var view = await f.Generate();

        Assert.Equal(ProficiencySummaryStatus.NotEnoughEvidence, view.Status);
        f.Generator.VerifyNoOtherCalls();
        Assert.Empty(f.Rows);
    }

    [Fact]
    public async Task Generate_StoresTheAcceptedSummary_AndASecondRequestDoesNotAskAgain()
    {
        var f = new Fixture();
        f.Generator.Setup(g => g.GenerateAsync(It.IsAny<ProficiencyEvidence>(), "vi", It.IsAny<CancellationToken>()))
            .ReturnsAsync(new ProficiencySummaryGeneration("model-x", Valid, null));

        Assert.Equal(ProficiencySummaryStatus.Missing, (await f.Get()).Status);
        var first = await f.Generate();
        var second = await f.Generate();

        Assert.Equal(ProficiencySummaryStatus.Ready, first.Status);
        Assert.Equal("vi", first.Language);
        Assert.Equal(["Placement"], first.Content!.Strengths.Single().Sources);
        var row = Assert.Single(f.Rows);
        Assert.Equal(("Completed", "model-x", ProficiencySummaryPrompt.Version), (row.Status, row.Model, row.PromptVersion));
        Assert.Null(row.LeaseUntil);
        Assert.Equal(ProficiencySummaryStatus.Ready, second.Status);
        Assert.Equal(ProficiencySummaryStatus.Ready, (await f.Get()).Status);
        f.Generator.Verify(g => g.GenerateAsync(It.IsAny<ProficiencyEvidence>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Generate_AsksOnceMoreAfterAnInvalidAnswer_ThenStoresAFailure()
    {
        var f = new Fixture();
        f.Generator.Setup(g => g.GenerateAsync(It.IsAny<ProficiencyEvidence>(), "vi", It.IsAny<CancellationToken>()))
            .ReturnsAsync(new ProficiencySummaryGeneration("model-x", Valid with { Summary = "You got 9/10." }, null));

        var view = await f.Generate();

        Assert.Equal(ProficiencySummaryStatus.Failed, view.Status);
        Assert.Equal("PROFICIENCY_AI_INVALID_RESULT", view.ErrorCode);
        Assert.Null(view.Content);
        Assert.Equal("Failed", f.Rows.Single().Status);
        f.Generator.Verify(g => g.GenerateAsync(It.IsAny<ProficiencyEvidence>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Fact]
    public async Task Generate_WhileAnotherRequestHoldsTheLease_ReturnsGeneratingWithoutAsking()
    {
        var f = new Fixture();
        var evidence = await ProficiencyEvidenceReader.ReadAsync(f.Db.Object, 10, Now, default);
        f.Rows.Add(new StudentProficiencySummary
        {
            StudentId = 10, Language = "vi", Status = "Generating", LeaseUntil = Now.AddMinutes(2), EvidenceFingerprint = evidence.Fingerprint,
            PromptVersion = ProficiencySummaryPrompt.Version
        });

        var view = await f.Generate();

        Assert.Equal(ProficiencySummaryStatus.Generating, view.Status);
        f.Generator.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task Get_WhenTheEvidenceChanged_ShowsTheOlderSummaryAsStale()
    {
        var f = new Fixture();
        f.Rows.Add(new StudentProficiencySummary
        {
            StudentId = 10, Language = "vi", Status = "Completed", EvidenceFingerprint = "older", PromptVersion = ProficiencySummaryPrompt.Version,
            SummaryJson = System.Text.Json.JsonSerializer.Serialize(Valid, ProficiencySummaryPrompt.Json), FinishedAt = Now.AddDays(-3)
        });

        var view = await f.Get();

        Assert.Equal(ProficiencySummaryStatus.Stale, view.Status);
        Assert.Equal(Valid.Summary, view.Content!.Summary);
        Assert.Equal(Now.AddDays(-3), view.GeneratedAt);
    }

    [Fact]
    public async Task Generate_WhenTwoRequestsRace_ReturnsWhatTheOtherLeft()
    {
        var f = new Fixture();
        f.Db.SetupSequence(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateException("unique"));

        var view = await f.Generate();

        Assert.Equal("vi", view.Language);
        f.Generator.VerifyNoOtherCalls();
    }
}
