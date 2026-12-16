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

    private static ProficiencyEvidence Evidence(bool enough = true)
    {
        var ledger = new[]
        {
            new LearningEvidence(EvidenceSources.Placement, "1", "Grammar", null, 0.5m, EvidenceFinality.Final, 1m, "A2", Now.AddDays(-1)),
            new LearningEvidence(EvidenceSources.Placement, "1", "Vocabulary", null, 0.8m, EvidenceFinality.Final, 1m, "B1", Now.AddDays(-1))
        };
        return ProficiencyEvidenceRules.Build(new ProficiencyEvidenceInput(
            SkillMasteryProjector.Project(ledger, Now), enough ? [Now.AddDays(-1)] : [],
            [
                .. Enumerable.Repeat(new AnsweredItem("Vocabulary", "B1", "Phrasal verbs", false), 3), new("Vocabulary", "B1", "Phrasal verbs", true),
                .. Enumerable.Repeat(new AnsweredItem("Grammar", "A2", "Inversion", true), 4), new("Grammar", "A2", "Inversion", false),
                new("Grammar", "B1", "Past perfect and past simple", false, 11, "12. When we arrived, the film ___.", "already started", "had already started"),
                new("Grammar", "A1", "Present simple", true, 12, "She ___ to school every day.", "goes", "goes")
            ],
            [new SpokenMistake("grammar.nouns-articles", "I have a homework.", "I have homework.")], null, null, new ActivityEvidence(2, 0, 0),
            ["Pass the exam"], [], Now));
    }

    private static ProficiencySkillAssessment Skill(string skill, string canDo = "You use the present simple for habits.",
        string workOn = "You still mix up the past perfect and the past simple.", params string[] ids) =>
        new(skill, canDo, workOn, "Use the past perfect for the earlier of two past actions.", ids.Length > 0 ? ids : [$"skill:{skill}"]);

    private static ProficiencySummaryContent Content(ProficiencySkillAssessment[]? skills = null, ProficiencyNextStep[]? next = null,
        string overview = "Your vocabulary is solid. Grammar needs more practice.") =>
        new(overview,
            skills ?? [Skill("Grammar", ids: ["item:11", "skill:Grammar"]), Skill("Vocabulary", "You know everyday words.", "Phrasal verbs are still hard.")],
            next ?? [new("Each day, write three sentences with 'had' + past participle.", "Grammar")]);

    // ---- the evidence pack: verdicts and examples

    [Fact]
    public void Build_DecidesEachSkillsVerdict_FromTheMeasuredLevels()
    {
        var skills = Evidence().Skills.ToDictionary(s => s.Skill, s => s.Verdict);

        Assert.Equal(SkillVerdicts.NeedsWork, skills["Grammar"]);
        Assert.Equal(SkillVerdicts.Strong, skills["Vocabulary"]);
    }

    [Fact]
    public void Build_KeepsWrongAnswersAsExamples_WithTheQuestionAndBothAnswers_AndNoQuestionNumber()
    {
        var items = Evidence().Items;

        var wrong = Assert.Single(items, i => i.Id == "item:11");
        Assert.Equal(("Grammar", "When we arrived, the film ___.", "already started", "had already started", false),
            (wrong.Skill, wrong.Question, wrong.StudentAnswer, wrong.CorrectAnswer, wrong.Correct));
        Assert.Equal("Past perfect and past simple", wrong.Topic);
        Assert.Contains(items, i => i.Id == "item:12" && i.Correct);
    }

    // ---- what is accepted from a model

    [Fact]
    public void Accept_KeepsSkillAssessmentsBackedByEvidenceOfThatSkill_AndRemovesIdsFromTheText()
    {
        var accepted = ProficiencySummaryPrompt.Accept(Content(skills:
        [
            Skill("Grammar", "You use the present simple well (item:12).", ids: ["item:12", "made-up"]),
            Skill("Vocabulary", ids: ["skill:Grammar"]),     // cites another skill's evidence only: dropped
            Skill("Grammar", ids: ["skill:Grammar"]),        // a second Grammar entry: dropped
            Skill("Writing")                                  // not assessed by the evidence: dropped
        ]), Evidence());

        Assert.NotNull(accepted);
        var grammar = Assert.Single(accepted!.Skills);
        Assert.Equal(("Grammar", "You use the present simple well.", "item:12"), (grammar.Skill, grammar.CanDo, grammar.EvidenceIds.Single()));
    }

    [Theory]
    [InlineData("You got 3/4 of the phrasal verbs.")]
    [InlineData("You answered 3 out of 4 correctly.")]
    [InlineData("Bạn đúng 3 trên 4 câu.")]
    [InlineData("You got 25% right.")]
    [InlineData("In question 3 you chose the wrong tense.")]
    [InlineData("Bạn sai ở câu 3.")]
    [InlineData("Your evidence ids show progress.")]
    public void Accept_RefusesScoresQuestionNumbersAndInternalWords(string overview)
    {
        Assert.Null(ProficiencySummaryPrompt.Accept(Content(overview: overview), Evidence()));
    }

    [Theory]
    [InlineData("Bạn hay nhầm khi chia động từ (“present-simple-third-person”).")]
    [InlineData("You still mix up \"verb-to-infinitive\" patterns.")]
    [InlineData("Ôn lại grammar.past nhé.")]
    [InlineData("Practise sound./θ/ every day.")]
    public void Accept_RefusesInternalCodes(string overview)
    {
        Assert.Null(ProficiencySummaryPrompt.Accept(Content(overview: overview), Evidence()));
    }

    [Fact]
    public void Accept_KeepsAFourSentenceOverviewWithExamples()
    {
        var overview = "Bạn đang ở mức A2: bạn đọc hiểu được đoạn văn ngắn về chuyện hằng ngày và dùng khá chắc thì hiện tại đơn. " +
                       "Ngữ pháp, Từ vựng và Đọc hiểu của bạn đều ở A2, riêng Nói mới ở A1 nên đang kéo bạn lại. " +
                       "Khi nói, bạn hay quên thêm \"s\" sau he/she: \"he go\" → \"he goes\", và đặt câu hỏi sai thứ tự: " +
                       "\"How much it is?\" → \"How much is it?\". Ở Ngữ pháp, bạn còn nhầm \"to V\" với \"V-ing\": " +
                       "\"enjoy to swim\" → \"enjoy swimming\".";

        var accepted = ProficiencySummaryPrompt.Accept(Content(overview: overview), Evidence());

        Assert.Equal(overview, accepted!.Overview);
    }

    [Fact]
    public void Accept_KeepsOrdinaryHyphenatedWords()
    {
        Assert.NotNull(ProficiencySummaryPrompt.Accept(Content(overview: "You know well-known words. Next, practise face-to-face chats."), Evidence()));
    }

    [Fact]
    public void Accept_RefusesAnAnswerWithoutOverviewSkillsOrNextStep_AndDropsAnUnknownNextStepSkill()
    {
        Assert.Null(ProficiencySummaryPrompt.Accept(Content(overview: " "), Evidence()));
        Assert.Null(ProficiencySummaryPrompt.Accept(Content(skills: []), Evidence()));
        Assert.Null(ProficiencySummaryPrompt.Accept(Content(next: []), Evidence()));
        Assert.Null(ProficiencySummaryPrompt.Accept(null, Evidence()));
        var accepted = ProficiencySummaryPrompt.Accept(Content(next: [new("Read a short story each week.", "Writing")]), Evidence());
        Assert.Null(accepted!.NextSteps.Single().Skill);
    }

    [Fact]
    public void Build_GivesTheModelPerSkillFactsWithExamples_AndNothingThatNamesTheStudent()
    {
        var prompt = ProficiencySummaryPrompt.Build(Evidence(), "vi");

        Assert.Contains("OUTPUT_LANGUAGE=vi", prompt);
        Assert.Contains("\"skill\":\"Grammar\"", prompt);
        Assert.Contains("\"studentAnswer\":\"already started\"", prompt);
        Assert.Contains("the student's weakest skill", prompt);
        Assert.Contains("Pass the exam", prompt);
        Assert.DoesNotContain("studentId", prompt, StringComparison.OrdinalIgnoreCase);
        // Topics by the Learning Hub's names, in the student's language; no headline or closing line is asked for.
        Assert.Contains($"\"topic\":\"{LearningTopics.Find("grammar.past")!.NameVi}\"", prompt);
        Assert.Contains("never add the English name of a skill after it", prompt);
        Assert.DoesNotContain("headline", prompt);
        Assert.DoesNotContain("encouragement", prompt);
        // The overview answers where the student is, what holds them back and what exactly they still get wrong, with examples.
        Assert.Contains("What exactly do I still get wrong?", prompt);
        Assert.Contains("\"cố gắng hơn\"", prompt);
        Assert.Contains("its facts are invented", prompt);
        // A real strength, examples with the words around the gap, and the link to the next level.
        Assert.Contains("\"các điểm cơ bản\"", prompt);
        Assert.Contains("never the bare answers", prompt);
        Assert.Contains("what to fix to reach nextLevel", prompt);
    }

    [Fact]
    public void Sources_NameWhereTheEvidenceComesFrom()
    {
        Assert.Equal(["Placement", "Speaking", "Mentor"], ProficiencySummaryPrompt.Sources(["mentor", "speaking:1", "item:3", "topic:x"]));
        Assert.Equal(["Practice", "Speaking"], ProficiencySummaryPrompt.Sources(["skill:Speaking", "practice:Grammar:grammar.past"]));
        Assert.Empty(ProficiencySummaryPrompt.Sources(["other"]));
    }

    [Fact]
    public void Fallback_PicksStrongAndWeakTopics_ThenSpeakingMistakes_NamedInThePagesLanguage()
    {
        var en = ProficiencySummaryFallbackRules.Build(Evidence(), "en");
        var vi = ProficiencySummaryFallbackRules.Build(Evidence(), "vi");

        Assert.Equal(("Topic", "Grammar", LearningTopics.Find("grammar.inversion-emphasis")!.NameEn, 4, 5), Tuple(en.Strengths[0]));
        Assert.Equal(("Topic", "Vocabulary", LearningTopics.Find("vocab.phrasal-verbs")!.NameEn, 1, 4), Tuple(en.Improvements[0]));
        Assert.Contains(en.Improvements, i => i.Kind == "Speaking" && i.Label == LearningTopics.Find("grammar.nouns-articles")!.NameEn);
        Assert.Equal(LearningTopics.Find("vocab.phrasal-verbs")!.NameVi, vi.Improvements[0].Label);
    }

    [Fact]
    public void Basis_CountsTheTestsTheSummaryReads_AndTheSelfStudySets()
    {
        var evidence = Evidence() with { Tests = 20, Activity = new ActivityEvidence(2, 1, 0, 5) };

        var basis = ProficiencySummaryFallbackRules.Basis(evidence);

        Assert.Equal((20, ProficiencyEvidenceRules.TestWindow, 5), (basis.Tests, basis.TestsRead, basis.SelfStudySets));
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
            Db.Setup(c => c.DeliveryResponses).Returns(new List<DeliveryResponse>
                { new() { Id = 1, DeliveryItemId = 1, ResponsePayloadJson = "{\"selectedKeys\":[\"A\"]}" } }.BuildMockDbSet().Object);
            Db.Setup(c => c.ResponseEvaluations).Returns(new List<ResponseEvaluation>
                { new() { Id = 1, ResponseId = 1, IsCurrent = true, State = "Published", EarnedPoints = 1m } }.BuildMockDbSet().Object);
            Db.Setup(c => c.QuestionContentVersions).Returns(new List<QuestionContentVersion>
                { new() { Id = 1, QuestionId = 7, SkillAreaId = 6, TargetCefr = "A2", Prompt = "She ___ to school." } }.BuildMockDbSet().Object);
            Db.Setup(c => c.QuestionVersionOptions).Returns(new List<QuestionVersionOption>
                { new() { QuestionVersionId = 1, OptionKey = "A", Content = "goes", IsCorrect = true } }.BuildMockDbSet().Object);
            Db.Setup(c => c.QuestionDetailLabels).Returns(new List<QuestionDetailLabel>().BuildMockDbSet().Object);
            Db.Setup(c => c.SkillAreas).Returns(new List<SkillArea> { new() { Id = 6, Name = "Grammar" } }.BuildMockDbSet().Object);
            Db.Setup(c => c.Grades).Returns(new List<Grade>().BuildMockDbSet().Object);
            Db.Setup(c => c.AiPracticeSessions).Returns(new List<AiPracticeSession>().BuildMockDbSet().Object);
            Db.Setup(c => c.ListeningQuizAttempts).Returns(new List<ListeningQuizAttempt>().BuildMockDbSet().Object);
            Db.Setup(c => c.ListeningDictationAttempts).Returns(new List<ListeningDictationAttempt>().BuildMockDbSet().Object);
            Db.Setup(c => c.DictationGameAttempts).Returns(new List<DictationGameAttempt>().BuildMockDbSet().Object);
            Db.Setup(c => c.LearningProfiles).Returns(new List<LearningProfile>().BuildMockDbSet().Object);
            // The main recommendation is planned the way the Learning Hub plans it, which also looks at an open test and the bank.
            Db.Setup(c => c.AttemptDeliverySnapshots).Returns(new List<AttemptDeliverySnapshot>().BuildMockDbSet().Object);
            Db.Setup(c => c.QuestionSetVersions).Returns(new List<QuestionSetVersion>().BuildMockDbSet().Object);
            Db.Setup(c => c.CatalogBanks).Returns(new List<CatalogBank>().BuildMockDbSet().Object);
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

    private static readonly ProficiencySummaryContent Valid = new("Grammar is going well.",
        [new("Grammar", "You use the present simple for habits.", "Stretch towards the past simple.", "Tell short stories in the past.", ["skill:Grammar"])],
        [new("Try a short past-simple drill.", "Grammar")]);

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
        var grammar = first.Content!.Skills.Single();
        Assert.Equal(["Placement"], grammar.Sources);
        Assert.Equal(("A2", SkillVerdicts.OnTrack), (grammar.Level, grammar.Verdict));
        Assert.Equal("Grammar", Assert.Single(first.SkillBasis).Skill);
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
            .ReturnsAsync(new ProficiencySummaryGeneration("model-x", Valid with { Overview = "You got 9/10." }, null));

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
    public async Task Get_WhenTheEvidenceChanged_ShowsTheOlderSummaryAsStale_ButNotOneFromAnOlderPrompt()
    {
        var f = new Fixture();
        var row = new StudentProficiencySummary
        {
            StudentId = 10, Language = "vi", Status = "Completed", EvidenceFingerprint = "older", PromptVersion = ProficiencySummaryPrompt.Version,
            SummaryJson = System.Text.Json.JsonSerializer.Serialize(Valid, ProficiencySummaryPrompt.Json), FinishedAt = Now.AddDays(-3)
        };
        f.Rows.Add(row);

        var view = await f.Get();

        Assert.Equal(ProficiencySummaryStatus.Stale, view.Status);
        Assert.Equal(Valid.Overview, view.Content!.Overview);
        Assert.Equal(Now.AddDays(-3), view.GeneratedAt);
        row.PromptVersion = "proficiency-summary-v1";
        var older = await f.Get();
        Assert.Equal((ProficiencySummaryStatus.Missing, (ProficiencySummaryContentView?)null), (older.Status, older.Content));
    }

    [Fact]
    public async Task Generate_ReadsTheExampleAnswer_FromTheStoredResponseAndOptions()
    {
        var f = new Fixture();

        var evidence = await ProficiencyEvidenceReader.ReadAsync(f.Db.Object, 10, Now, default);

        var item = Assert.Single(evidence.Items);
        Assert.Equal(("item:1", "She ___ to school.", "goes", "goes", true), (item.Id, item.Question, item.StudentAnswer, item.CorrectAnswer, item.Correct));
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
