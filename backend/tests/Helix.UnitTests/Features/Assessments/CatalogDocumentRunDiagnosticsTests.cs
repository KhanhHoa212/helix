using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

// Covers how a document run counts, filters and explains its results: questions (not entries) are counted,
// dropped proposals are recorded with a reason, source quotations tolerate typography, and a short result is topped up.
public class CatalogDocumentRunDiagnosticsTests
{
    [Theory]
    [InlineData("Source‟s \"quote\" — fine_", "sources quote fine")]
    [InlineData("right- handed  gadgets", "righthandedgadgets")]
    [InlineData("(1) ____ up", "1up")]
    public void NormalizeForMatch_IgnoresQuoteStylesBlanksAndSpacing(string text, string expected) =>
        Assert.Equal(expected.Replace(" ", ""), CatalogDocumentJobs.NormalizeForMatch(text));

    [Fact]
    public void NormalizeForMatch_KeepsTheWords_SoDifferentWordingDoesNotMatch() =>
        Assert.DoesNotContain(CatalogDocumentJobs.NormalizeForMatch("has forgotten"),
            CatalogDocumentJobs.NormalizeForMatch("society forgot about it"));

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(40, true)]
    [InlineData(41, false)]
    public void Start_CountIsATargetNumberOfQuestionsBetweenOneAndForty(int count, bool valid)
    {
        var settings = Fixture.Settings(count: count);
        Assert.Equal(valid, new StartCatalogDocumentJobValidator().Validate(new StartCatalogDocumentJobCommand(BankType.Placement, settings)).IsValid);
    }

    [Fact]
    public async Task Run_QuoteWithTypographicQuotesAndOddSpacing_IsAccepted()
    {
        var fixture = new Fixture(Fixture.Settings(), "Most people tolerate another‟s arm. Right- handed gadgets fit only a right hand.");
        fixture.Returns(Fixture.Result(Fixture.Question("p1", "Choose the correct form.", "another's arm, right-handed gadgets")));
        var manifest = (await fixture.Run()).Manifest;
        Assert.Single(manifest.Proposals);
        Assert.Equal(0, manifest.RejectedProposals);
    }

    [Fact]
    public async Task Run_QuoteNotInSource_IsRejectedAndRecordedWithItsReason()
    {
        var fixture = new Fixture(Fixture.Settings());
        fixture.Returns(Fixture.Result(Fixture.Question("p1", "Choose the correct form.", "A sentence the document never contains")));
        var result = await fixture.Run();
        Assert.Equal("Review", result.Status);
        Assert.Empty(result.Manifest.Proposals);
        Assert.Equal(1, result.Manifest.GeneratedProposals);
        Assert.Equal(1, result.Manifest.RejectedProposals);
        Assert.Equal(1, result.Manifest.RejectionReasons!["QUOTE_NOT_IN_SOURCE"]);
        Assert.True(result.Manifest.Partial);
    }

    [Fact]
    public async Task Run_SkillOutsideTheSelection_IsRejectedWhenAutomaticClassificationIsOff()
    {
        var manual = new Fixture(Fixture.Settings(auto: false, skills: ["Reading"], levels: ["A2"]));
        manual.Returns(Fixture.Result(Fixture.Question("p1", "Choose the correct form.")));
        var rejected = (await manual.Run()).Manifest;
        Assert.Empty(rejected.Proposals);
        Assert.Equal(1, rejected.RejectionReasons!["SKILL_NOT_SELECTED"]);
        manual.Generator.Verify(x => x.GenerateAsync(It.Is<CatalogGenerationRequest>(r =>
            !r.AutoClassify && r.Skills.SequenceEqual(new[] { "Reading" }) && r.Levels.SequenceEqual(new[] { "A2" })), It.IsAny<CancellationToken>()), Times.Once);

        var automatic = new Fixture(Fixture.Settings(auto: true));
        automatic.Returns(Fixture.Result(Fixture.Question("p1", "Choose the correct form.")));
        Assert.Single((await automatic.Run()).Manifest.Proposals);
    }

    [Fact]
    public async Task Run_LevelOutsideTheSelection_IsRejectedWithItsReason()
    {
        var fixture = new Fixture(Fixture.Settings(auto: false, skills: ["Grammar"], levels: ["B1"]));
        fixture.Returns(Fixture.Result(Fixture.Question("p1", "Choose the correct form.", level: "A2")));
        Assert.Equal(1, (await fixture.Run()).Manifest.RejectionReasons!["LEVEL_NOT_SELECTED"]);
    }

    [Fact]
    public async Task Run_CountIsInQuestions_StopsAtTheTargetAndRecordsTheSurplus()
    {
        var fixture = new Fixture(Fixture.Settings(count: 3));
        fixture.Returns(Fixture.Result(Enumerable.Range(1, 5).Select(i => Fixture.Question("p" + i, "Question number " + i)).ToArray()));
        var manifest = (await fixture.Run()).Manifest;
        Assert.Equal(3, manifest.Proposals.Count);
        Assert.Equal(2, manifest.RejectionReasons!["COUNT_LIMIT"]);
        Assert.Equal(0, manifest.RejectedProposals); // surplus is not a quality rejection
        Assert.False(manifest.Partial);
        fixture.Generator.Verify(x => x.GenerateAsync(It.Is<CatalogGenerationRequest>(r => r.Count == 3), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Run_ReadingSetCountsItsQuestions_AndIsKeptWhole()
    {
        var fixture = new Fixture(Fixture.Settings(count: 5));
        fixture.Returns(Fixture.Result(Fixture.ReadingSet("s1", "Passage one", 5, "First"), Fixture.ReadingSet("s2", "Passage two", 5, "Second")));
        var manifest = (await fixture.Run()).Manifest;
        var kept = Assert.Single(manifest.Proposals).Proposal;
        Assert.Equal(5, kept.Set!.Questions.Length);
        Assert.Equal(1, manifest.RejectionReasons!["COUNT_LIMIT"]);
    }

    [Fact]
    public async Task Run_ExtractingClozePassage_KeepsPassageAndLabelsDespiteQuoteStyles()
    {
        var source = "1: Read the passage. Left-handers are the odd ones out. Sure, lefties (1)  up about 10 percent. People don‟t mind.\nQuestion 1: A. consist B. account C. hold D. make";
        var fixture = new Fixture(Fixture.Settings(mode: "ExtractQuestions"), source);
        var cloze = new CatalogGeneratedProposal("c1", "questionSet", null, new CatalogSetInput
        {
            Title = "Left-handers", SkillCode = "Reading", SkillAreaId = 3,
            Stimulus = new("Reading", "Left-handers", "1: Read the passage. Left-handers are the odd ones out. Sure, lefties (1) ____ up about 10 percent. People don't mind.", null, null, null, 0),
            Questions = [new CatalogQuestionInput { SkillCode = "Reading", SkillAreaId = 3, Prompt = "Question 1:", TargetCefr = "B1",
                Options = [new("A", "consist", 0, true), new("B", "account", 1, false), new("C", "hold", 2, false), new("D", "make", 3, false)],
                Explanation = new("Guess.") }]
        }, [new(1, "Left-handers are the odd ones out")], []);
        fixture.Returns(Fixture.Result(cloze));
        var accepted = Assert.Single((await fixture.Run()).Manifest.Proposals).Proposal;
        Assert.Contains("MISSING_SOURCE_ANSWER", accepted.Warnings);
        Assert.All(accepted.Set!.Questions[0].Options, option => Assert.False(option.IsCorrect)); // no key in the source: nothing is guessed
    }

    [Fact]
    public async Task Run_ClozeWithOffSpecWrapper_IsRepairedInsteadOfDroppedAsInvalidStructure()
    {
        // The model classed the cloze as Grammar, invented a stimulus kind and sent no explanation or warnings.
        var source = "1: Read the passage. Left-handers are the odd ones out. Sure, lefties (1)  up about 10 percent.\nQuestion 1: A. consist B. account";
        var fixture = new Fixture(Fixture.Settings(mode: "ExtractQuestions", auto: false, skills: ["Reading"], levels: ["B1"]), source);
        var cloze = new CatalogGeneratedProposal("c1", "questionSet", null, new CatalogSetInput
        {
            Title = "Left-handers", SkillCode = "Grammar", SkillAreaId = 6,
            Stimulus = new("Passage", "Left-handers", "1: Read the passage. Left-handers are the odd ones out. Sure, lefties (1) ____ up about 10 percent.", null, null, null, 0),
            Questions = [new CatalogQuestionInput { SkillCode = "Grammar", SkillAreaId = 6, Prompt = "Question 1:", TargetCefr = "B1",
                Options = [new("A", "consist", 0, false), new("B", "account", 1, false)], Explanation = null! }]
        }, [new(1, "Left-handers are the odd ones out")], null!);
        fixture.Returns(Fixture.Result(cloze));

        var manifest = (await fixture.Run()).Manifest;

        var accepted = Assert.Single(manifest.Proposals).Proposal;
        Assert.Equal(0, manifest.RejectedProposals);
        Assert.Equal("Reading", accepted.Set!.SkillCode);
        Assert.Equal(3, accepted.Set.SkillAreaId);
        Assert.Equal("Reading", accepted.Set.Stimulus.Kind);
        Assert.All(accepted.Set.Questions, q => Assert.Equal("Reading", q.SkillCode));
        Assert.Contains("MISSING_SOURCE_ANSWER", accepted.Warnings);
    }

    [Fact]
    public async Task Run_ProposalWithoutEvidence_IsRecordedWithASpecificReason()
    {
        var fixture = new Fixture(Fixture.Settings());
        var noEvidence = Fixture.Question("p1", "Choose the correct form.") with { References = [] };
        fixture.Returns(Fixture.Result(noEvidence));

        var manifest = (await fixture.Run()).Manifest;

        Assert.Equal(1, manifest.RejectionReasons!["SHAPE_NO_EVIDENCE"]);
        Assert.False(manifest.RejectionReasons.ContainsKey("SHAPE_INVALID"));
    }

    [Fact]
    public async Task Run_ShortResult_IsToppedUpWithoutRepeatingAcceptedQuestions()
    {
        var fixture = new Fixture(Fixture.Settings(count: 12));
        fixture.Generator.SetupSequence(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Fixture.Result(partial: true, Fixture.Question("p1", "First question"), Fixture.Question("p2", "Second question")))
            .ReturnsAsync(Fixture.Result(partial: false, Fixture.Question("p1", "Third question")));
        var result = await fixture.Run();
        Assert.Equal(3, result.Manifest.Proposals.Count);
        Assert.Equal(2, result.Manifest.AiCalls);
        Assert.Equal(3, result.Manifest.GeneratedProposals);
        Assert.Equal(new[] { "p1", "p2", "p3" }, result.Manifest.Proposals.Select(p => p.Proposal.Id).ToArray());
        fixture.Generator.Verify(x => x.GenerateAsync(It.Is<CatalogGenerationRequest>(r =>
            r.Count == 10 && r.AlreadyProposed != null && r.AlreadyProposed.Contains("First question") && r.AlreadyProposed.Contains("Second question")), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Run_FollowUpFailure_KeepsWhatWasAlreadyAcceptedAsPartial()
    {
        var fixture = new Fixture(Fixture.Settings(count: 12));
        fixture.Generator.SetupSequence(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Fixture.Result(partial: true, Fixture.Question("p1", "First question")))
            .ReturnsAsync(new CatalogGenerationResult("fake", "test", [], true, "CATALOG_AI_GENERATION_TIMEOUT"));
        var result = await fixture.Run();
        Assert.Equal("Review", result.Status);
        Assert.Null(result.ErrorCode);
        Assert.Single(result.Manifest.Proposals);
        Assert.True(result.Manifest.Partial);
    }

    [Fact]
    public async Task Run_FirstRequestTimeout_FailsTheJobWithTheGenerationSpecificCode()
    {
        var fixture = new Fixture(Fixture.Settings());
        fixture.Returns(new CatalogGenerationResult("fake", "test", [], true, "CATALOG_AI_GENERATION_TIMEOUT"));
        var result = await fixture.Run();
        Assert.Equal("Failed", result.Status);
        Assert.Equal("CATALOG_AI_GENERATION_TIMEOUT", result.ErrorCode);
    }

    [Fact]
    public async Task Run_WhenAFollowUpAddsNothingNew_StopsInsteadOfRepeatingTheRequest()
    {
        var fixture = new Fixture(Fixture.Settings(count: 12));
        fixture.Returns(Fixture.Result(partial: true, Fixture.Question("p1", "Same question again")));
        var result = await fixture.Run();
        Assert.Single(result.Manifest.Proposals);
        Assert.Equal(1, result.Manifest.RejectionReasons!["DUPLICATE"]);
        fixture.Generator.Verify(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    private const string TestWithKeyAtTheEnd =
        "PART 1. Choose the best answer.\n1. She usually ___ to school by bus.\nA. go   B. goes   C. going   D. gone\n" +
        "2. We ___ dinner when the phone rang.\nA. have   B. had   C. were having   D. are having\nANSWER KEY\n1. B\n2. C";

    private static CatalogGeneratedProposal KeyedQuestion(string id, string prompt, string correctKey, string? evidence) =>
        new(id, "question", new CatalogQuestionInput
        {
            SkillCode = "Grammar", SkillAreaId = 6, Prompt = prompt, TargetCefr = "A2",
            Options = new[] { "go", "goes", "going", "gone" }
                .Select((word, index) => new CatalogOptionInput(((char)('A' + index)).ToString(), word, index, ((char)('A' + index)).ToString() == correctKey)).ToArray(),
            Explanation = new("")
        }, null, [new(1, prompt)], [], evidence);

    [Fact]
    public async Task Run_KeyQuotedAsOneLineOfTheAnswerKey_KeepsTheAnswer()
    {
        var fixture = new Fixture(Fixture.Settings(mode: "ExtractQuestions"), TestWithKeyAtTheEnd);
        fixture.Returns(Fixture.Result(KeyedQuestion("p1", "She usually ___ to school by bus.", "B", "1. B")));
        var accepted = Assert.Single((await fixture.Run()).Manifest.Proposals).Proposal;
        Assert.Equal("B", Assert.Single(accepted.Question!.Options, o => o.IsCorrect).OptionKey);
        Assert.Contains("SOURCE_ANSWER_REVIEW_REQUIRED", accepted.Warnings);
    }

    [Theory]
    [InlineData("A", "1. B")]   // the model marked another option than the key line names
    [InlineData("B", "9. B")]   // the model quoted a line that is not in the answer key
    [InlineData("-", "B")]      // the model quoted a bare letter, or marked nothing
    public async Task Run_KeyFromTheFile_WinsOverWhatTheModelCopied(string marked, string evidence)
    {
        var fixture = new Fixture(Fixture.Settings(mode: "ExtractQuestions"), TestWithKeyAtTheEnd);
        fixture.Returns(Fixture.Result(KeyedQuestion("p1", "She usually ___ to school by bus.", marked, evidence)));
        var accepted = Assert.Single((await fixture.Run()).Manifest.Proposals).Proposal;
        Assert.Equal("B", Assert.Single(accepted.Question!.Options, o => o.IsCorrect).OptionKey);
        Assert.DoesNotContain("MISSING_SOURCE_ANSWER", accepted.Warnings);
    }

    [Fact]
    public async Task Run_QuestionTheKeyDoesNotCover_IsLeftWithoutAnAnswer()
    {
        var fixture = new Fixture(Fixture.Settings(mode: "ExtractQuestions"),
            "1. She usually ___ to school by bus.\nA. go   B. goes   C. going   D. gone\nfiller\nfiller\nANSWER KEY\n2. C");
        fixture.Returns(Fixture.Result(KeyedQuestion("p1", "She usually ___ to school by bus.", "A", "1. A")));
        var accepted = Assert.Single((await fixture.Run()).Manifest.Proposals).Proposal;
        Assert.DoesNotContain(accepted.Question!.Options, o => o.IsCorrect);
        Assert.Contains("MISSING_SOURCE_ANSWER", accepted.Warnings);
    }

    [Fact]
    public async Task Run_SameSourceQuestionWrittenTwice_IsKeptOnce()
    {
        var fixture = new Fixture(Fixture.Settings(mode: "ExtractQuestions"), TestWithKeyAtTheEnd);
        fixture.Returns(Fixture.Result(
            KeyedQuestion("p1", "1. She usually ___ to school by bus.", "B", "1. B"),
            KeyedQuestion("p2", "She usually ___ to school by bus.", "B", "1. B")));
        var manifest = (await fixture.Run()).Manifest;
        Assert.Single(manifest.Proposals);
        Assert.Equal(1, manifest.RejectionReasons!["DUPLICATE"]);
    }

    [Fact]
    public async Task Run_ChoicesTheSourceNeverGave_AreRefused_TrueFalseIsKept()
    {
        const string source = "PART 5. Complete each sentence with the correct form of the word in brackets.\n" +
            "30. My sister is very (create) ________ ; she draws beautiful pictures.\n" +
            "PART 3. Decide if the statements are TRUE or FALSE.\n21. Linh lives with her grandparents.\nANSWER KEY\n30. creative\n21. F";
        var fixture = new Fixture(Fixture.Settings(mode: "ExtractQuestions"), source);
        CatalogGeneratedProposal Made(string id, string prompt, params string[] options) => new(id, "question", new CatalogQuestionInput
        {
            SkillCode = "Grammar", SkillAreaId = 6, Prompt = prompt, TargetCefr = "A2",
            Options = options.Select((o, i) => new CatalogOptionInput(((char)('A' + i)).ToString(), o, i, false)).ToArray(), Explanation = new("")
        }, null, [new(1, prompt)], []);
        fixture.Returns(Fixture.Result(
            Made("p1", "My sister is very (create) ________ ; she draws beautiful pictures.", "creative", "create"),
            Made("p2", "Linh lives with her grandparents.", "True", "False")));
        var manifest = (await fixture.Run()).Manifest;
        Assert.Equal("Linh lives with her grandparents.", Assert.Single(manifest.Proposals).Proposal.Question!.Prompt);
        Assert.Equal(1, manifest.RejectionReasons!["OPTIONS_INVALID"]);
    }

    [Fact]
    public async Task Run_SetWhoseQuoteWasRetyped_GetsAQuoteFromItsPassage()
    {
        const string source = "Read the passage.\nLinh lives in Hue with her parents. Every morning she goes jogging with her father.\n" +
            "1. Where does Linh live?\nA. Hue B. Hanoi C. Da Nang D. Can Tho";
        var fixture = new Fixture(Fixture.Settings(mode: "ExtractQuestions"), source);
        var set = new CatalogGeneratedProposal("s1", "questionSet", null, new CatalogSetInput
        {
            Title = "Linh", SkillCode = "Reading", SkillAreaId = 3,
            Stimulus = new("Reading", "Linh", "Linh lives in Hue with her parents. Every morning she goes jogging with her father.", null, null, null, 0),
            Questions = [new CatalogQuestionInput { SkillCode = "Reading", SkillAreaId = 3, Prompt = "Where does Linh live?", TargetCefr = "A2",
                Options = [new("A", "Hue", 0, false), new("B", "Hanoi", 1, false), new("C", "Da Nang", 2, false), new("D", "Can Tho", 3, false)],
                Explanation = new("") }]
        }, [new(1, "Linh lived in Hue with both of her parents")], []);
        fixture.Returns(Fixture.Result(set));
        var accepted = Assert.Single((await fixture.Run()).Manifest.Proposals).Proposal;
        Assert.Equal("Linh lives in Hue with her parents.", Assert.Single(accepted.References).Quote);
    }

    [Fact]
    public void AnswerKeyLines_OnlyReadsTheKeySectionAtTheEnd()
    {
        Assert.Equal(2, CatalogDocumentJobs.AnswerKeyLines(TestWithKeyAtTheEnd).Count);
        // A heading near the top ("Answers" as an instruction) is not an answer key.
        Assert.Empty(CatalogDocumentJobs.AnswerKeyLines("Answers\n1. B\n" + string.Join("\n", Enumerable.Repeat("filler line", 10))));
    }

    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Db { get; } = new();
        public Mock<ICurrentUserService> User { get; } = new();
        public Mock<ICatalogQuestionGenerator> Generator { get; } = new();
        public ContentJob Job { get; }
        private readonly RunCatalogDocumentJobHandler handler;

        public Fixture(CatalogDocumentSettings settings, string sourceText = "Source evidence for the questions.")
        {
            User.SetupGet(x => x.IsAuthenticated).Returns(true);
            User.SetupGet(x => x.UserId).Returns("19");
            Db.Setup(x => x.Users).Returns(new[] { new User { Id = 19, Role = UserRole.Coordinator, Status = UserStatus.Active } }.BuildMockDbSet().Object);
            Db.Setup(x => x.CatalogBanks).Returns(new[] { new CatalogBank { BankId = 4, ManagementScope = "CoordinatorShared", Status = "Active", Bank = new QuestionBank { Id = 4, Type = BankType.Placement } } }.BuildMockDbSet().Object);
            Db.Setup(x => x.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
            Db.Setup(x => x.ExecuteCatalogAuthoringAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((Func<CancellationToken, Task> operation, CancellationToken ct) => operation(ct));
            Job = new() { Id = 1, BankId = 4, Kind = "CatalogDocument", ParametersJson = CatalogDocumentJobs.Write(settings) };
            Db.Setup(x => x.ContentJobs).Returns(new[] { Job }.BuildMockDbSet().Object);
            Db.Setup(x => x.ContentJobSources).Returns(new[] { new ContentJobSource { ContentJobId = 1, DocumentVersionId = 10 } }.BuildMockDbSet().Object);
            Db.Setup(x => x.SourceDocumentVersions).Returns(new[] { new SourceDocumentVersion { Id = 10, BankId = 4, Citation = "lesson.txt" } }.BuildMockDbSet().Object);
            Db.Setup(x => x.SourceSegments).Returns(new[] { new SourceSegment { Id = 1, DocumentVersionId = 10, ExtractedText = sourceText } }.ToList().BuildMockDbSet().Object);
            Db.Setup(x => x.SkillAreas).Returns(new[] { new SkillArea { Id = 6, Name = "Grammar" }, new SkillArea { Id = 3, Name = "Reading" } }.BuildMockDbSet().Object);
            Db.Setup(x => x.LearningObjectives).Returns(new List<LearningObjective>().BuildMockDbSet().Object);
            Db.Setup(x => x.ContentTopics).Returns(new List<ContentTopic>().BuildMockDbSet().Object);
            Db.Setup(x => x.QuestionDetailLabels).Returns(new List<QuestionDetailLabel>().BuildMockDbSet().Object);
            Db.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            handler = new(Db.Object, User.Object, Generator.Object);
        }

        public static CatalogDocumentSettings Settings(string mode = "GenerateQuestions", int count = 10, bool auto = true,
            string[]? skills = null, string[]? levels = null) =>
            new(mode, [10], auto ? [] : skills ?? ["Grammar"], auto ? [] : levels ?? ["B1"], count, "", false, "test", auto);

        public void Returns(CatalogGenerationResult result) => Generator
            .Setup(x => x.GenerateAsync(It.IsAny<CatalogGenerationRequest>(), It.IsAny<CancellationToken>())).ReturnsAsync(result);

        public static CatalogGenerationResult Result(params CatalogGeneratedProposal[] proposals) => new("fake", "test", proposals, false);
        public static CatalogGenerationResult Result(bool partial, params CatalogGeneratedProposal[] proposals) => new("fake", "test", proposals, partial);

        public static CatalogGeneratedProposal Question(string id, string prompt, string quote = "Source evidence", string level = "A2") =>
            new(id, "question", new CatalogQuestionInput { SkillCode = "Grammar", SkillAreaId = 6, Prompt = prompt, TargetCefr = level,
                Options = [new("A", "is", 0, true), new("B", "are", 1, false)], Explanation = new("A singular subject.") },
                null, [new(1, quote)], []);

        public static CatalogGeneratedProposal ReadingSet(string id, string title, int questions, string promptPrefix) =>
            new(id, "questionSet", null, new CatalogSetInput
            {
                Title = title, SkillCode = "Reading", SkillAreaId = 3,
                Stimulus = new("Reading", title, "Source evidence passage " + title, null, null, null, 0),
                Questions = Enumerable.Range(1, questions).Select(i => new CatalogQuestionInput
                {
                    SkillCode = "Reading", SkillAreaId = 3, Prompt = $"{promptPrefix} reading question {i}", TargetCefr = "B1",
                    Options = [new("A", "one", 0, true), new("B", "two", 1, false)], Explanation = new("Because.")
                }).ToArray()
            }, [new(1, "Source evidence")], []);

        public Task<CatalogDocumentJobDto> Run() => handler.Handle(new(BankType.Placement, Job.Id, null), default);
    }
}
