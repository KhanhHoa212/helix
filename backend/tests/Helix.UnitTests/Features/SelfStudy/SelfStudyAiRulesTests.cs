using Helix.Application.Contracts.Services;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.QuestionCatalog;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.SelfStudy.Ai;

namespace Helix.UnitTests.Features.SelfStudy;

/// <summary>The pure rules of the AI questions: the gate, when to write, and where drafts go in a session.</summary>
public class SelfStudyAiRulesTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 1, 3, 0, 0, TimeSpan.Zero);

    private static SelfStudyWrittenQuestion Written(string prompt = "She ___ to school every day.",
        string[]? options = null, string answer = "goes", string label = "Present simple",
        string rationale = "Chủ ngữ số ít ở thì hiện tại đơn nên động từ thêm -es.", string mistake = "") =>
        new(prompt, options ?? ["goes", "go", "going", "gone"], answer, label, rationale, mistake);

    private static AiCandidate One(SelfStudyWrittenQuestion written, int seed = 1) =>
        SelfStudyAiGate.Candidates("Grammar", "A1", [written], new Random(seed)).Single();

    // ---- turning the writer's reply into candidates

    [Fact]
    public void Candidates_ShuffleTheOptions_AndKeyTheAnswerByItsNewPlace()
    {
        var positions = Enumerable.Range(1, 40).Select(seed => One(Written(), seed))
            .Select(c => (c.CorrectKey, c.Options.Single(o => o.Content == "goes").Key)).ToList();

        Assert.All(positions, p => Assert.Equal(p.Item2, p.CorrectKey));
        // The writer always put the answer first; after shuffling it lands in every place.
        Assert.Equal(["A", "B", "C", "D"], positions.Select(p => p.CorrectKey!).Distinct().Order());
    }

    [Fact]
    public void Candidates_WithoutExactlyOneMatchingOption_HaveNoAnswer()
    {
        Assert.Null(One(Written(answer: "went")).CorrectKey);
        Assert.Null(One(Written(options: ["goes", "goes", "go", "going"])).CorrectKey);
        Assert.NotNull(One(Written(answer: "  GOES ")).CorrectKey);
    }

    [Fact]
    public void Candidates_ReadAMissingReplySafely()
    {
        var candidate = SelfStudyAiGate.Candidates("Grammar", "A1", [new SelfStudyWrittenQuestion(null, null, null, null, null, null)],
            new Random(1)).Single();

        Assert.NotEmpty(SelfStudyAiGate.Structure(candidate));
    }

    // ---- step 1, shape

    [Fact]
    public void Structure_AWellFormedQuestion_Passes() => Assert.Empty(SelfStudyAiGate.Structure(One(Written())));

    public static TheoryData<SelfStudyWrittenQuestion> Malformed => new()
    {
        Written(prompt: "She goes to school every day."), // no blank
        Written(prompt: "She ___ to school ___ day."), // two blanks
        Written(options: ["goes", "go", "going"]), // three options
        Written(options: ["goes", "go", "going", ""]),
        Written(options: ["goes", "go", "Go", "gone"]), // two the same
        Written(answer: "went"),
        Written(label: ""),
        Written(label: new string('x', 61)),
        Written(rationale: "Because the subject is singular."), // not Vietnamese
        Written(rationale: "Đáp án đúng là A vì chủ ngữ số ít."), // names a letter
        Written(mistake: "Học sinh hay chọn phương án B."),
    };

    [Theory]
    [MemberData(nameof(Malformed))]
    public void Structure_RejectsAMalformedQuestion(SelfStudyWrittenQuestion written) =>
        Assert.NotEmpty(SelfStudyAiGate.Structure(One(written)));

    // A label that names no topic would file the question under "other", where it shows nothing about the student.
    [Theory]
    [InlineData("Miscellaneous")]
    [InlineData("Grammar")]
    public void Structure_ALabelThatNamesNoTopic_IsRejected(string label) =>
        Assert.Contains("shape: the label names no learning topic", SelfStudyAiGate.Structure(One(Written(label: label))));

    [Fact]
    public void OfferedLabels_TheBanksLabelsFirst_ThenAGeneralLabelForEveryTopic_EachOnce()
    {
        var offered = SelfStudyAiGate.OfferedLabels("Grammar", ["Articles: a / an", "articles: A/AN", "Past simple", "Past tenses"], max: 40);

        Assert.Equal(["Articles: a / an", "Past simple", "Past tenses"], offered.Take(3));
        Assert.Equal(offered.Count, offered.Select(CatalogDetailLabel.ToKey).Distinct().Count());
        Assert.Subset(offered.ToHashSet(), LearningTopics.GeneralLabels("Grammar").ToHashSet());
    }

    [Fact]
    public void OfferedLabels_KeepAtMostTheMaximumOfTheBanksLabels_AndStillEveryGeneralOne()
    {
        var known = Enumerable.Range(1, 60).Select(i => $"Past simple: verb {i}").ToList();

        var offered = SelfStudyAiGate.OfferedLabels("Vocabulary", known, max: 40);

        Assert.Equal(known.Take(40), offered.Take(40));
        Assert.Equal(40 + LearningTopics.GeneralLabels("Vocabulary").Count, offered.Count);
    }

    // The bank's catch-all label "Grammar" names no topic: offered, the writer could pick it and the gate would then drop the question.
    [Fact]
    public void OfferedLabels_LeaveOutABankLabelThatNamesNoTopic()
    {
        var offered = SelfStudyAiGate.OfferedLabels("Grammar", ["Grammar", "Past simple"], max: 40);

        Assert.DoesNotContain("Grammar", offered);
        Assert.Equal("Past simple", offered[0]);
    }

    [Fact]
    public void Structure_DoesNotMistakeAWordForAnOptionLetter() =>
        Assert.Empty(SelfStudyAiGate.Structure(One(Written(rationale: "Câu này hỏi về answer a question nên dùng thì hiện tại."))));

    // ---- step 2, duplicates

    private static readonly HashSet<string> NoFingerprints = [];
    private static readonly List<IReadOnlySet<string>> NoWords = [];

    [Fact]
    public void Duplicates_TheSameQuestionInABank_IsRejected_InAnyOptionOrder()
    {
        var candidate = One(Written());
        var stored = CatalogWorkflowPolicy.Fingerprint("She ___ to school every day.", ["gone", "going", "go", "goes"]);

        SelfStudyAiGate.RejectDuplicates([candidate], new HashSet<string> { stored }, NoWords);

        Assert.Contains(candidate.Rejections, r => r.Contains("same question"));
    }

    [Fact]
    public void Duplicates_ANearCopy_IsRejected_ButADifferentSentenceIsNot()
    {
        var near = One(Written(prompt: "My sister ___ to school every day by bus."));
        var other = One(Written(prompt: "They ___ football in the park after lunch."));
        var known = new List<IReadOnlySet<string>> { SelfStudyAiGate.Words("My sister ___ to school every day by bus") };

        SelfStudyAiGate.RejectDuplicates([near, other], NoFingerprints, known);

        Assert.False(near.Passed);
        Assert.True(other.Passed);
    }

    [Fact]
    public void Duplicates_TwoCandidatesOfOneJob_KeepOnlyTheFirst()
    {
        var candidates = SelfStudyAiGate.Candidates("Grammar", "A1", [Written(), Written()], new Random(3));

        SelfStudyAiGate.RejectDuplicates(candidates, NoFingerprints, NoWords);

        Assert.True(candidates[0].Passed);
        Assert.False(candidates[1].Passed);
    }

    // ---- step 3, the catalog reviewer

    private static CatalogQualityFinding Finding(string code, long number, string? evidence = null) =>
        new(code, "warning", "", evidence, $"questions.{number}.options");

    private static CatalogAiCheckResult Review(params CatalogQualityFinding[] findings) => new("Succeeded", "m", "p", findings);

    [Theory]
    [InlineData("AI_AMBIGUOUS_QUESTION")]
    [InlineData("AI_ANSWER_DISAGREEMENT")]
    [InlineData("AI_EXPLANATION_UNSUPPORTED")]
    [InlineData("AI_CLASSIFICATION_MISMATCH")]
    [InlineData("AI_SOMETHING_NEW")]
    public void Review_ARejectingOrUnknownCode_Rejects(string code)
    {
        var candidate = One(Written());

        SelfStudyAiGate.ApplyReview([candidate], Review(Finding(code, 1)));

        Assert.False(candidate.Passed);
        Assert.Single(candidate.Findings);
    }

    [Theory]
    [InlineData("A2", true)]
    [InlineData("PreA1", true)]
    [InlineData("pre-a1", true)]
    [InlineData("B1", false)]
    [InlineData("A9", false)]
    public void Review_ALevelSuggestion_RejectsOnlyFromTwoStepsAway(string suggested, bool passes)
    {
        var candidate = One(Written()); // A1

        SelfStudyAiGate.ApplyReview([candidate], Review(Finding("AI_LEVEL_DIFFERENCE", 1, suggested)));

        Assert.Equal(passes, candidate.Passed);
    }

    [Fact]
    public void Review_ThatDidNotRun_PassesNothing()
    {
        var candidates = SelfStudyAiGate.Candidates("Grammar", "A1", [Written(), Written(prompt: "We ___ at home now.")], new Random(1));

        SelfStudyAiGate.ApplyReview(candidates, new CatalogAiCheckResult("Failed", "m", "p", [], "CATALOG_AI_TIMEOUT"));

        Assert.All(candidates, c => Assert.False(c.Passed));
    }

    [Fact]
    public void Review_AFindingAboutNoQuestion_PassesNothing()
    {
        var candidate = One(Written());

        SelfStudyAiGate.ApplyReview([candidate], Review(Finding("AI_LEVEL_DIFFERENCE", 9, "A1")));

        Assert.False(candidate.Passed);
    }

    [Fact]
    public void Review_SkipsQuestionsAlreadyRejected()
    {
        var bad = One(Written());
        bad.Reject("shape: x");
        var good = SelfStudyAiGate.Candidates("Grammar", "A1", [Written(), Written(prompt: "We ___ at home now.")], new Random(1))[1];

        SelfStudyAiGate.ApplyReview([bad, good], Review());

        Assert.True(good.Passed);
        Assert.Single(bad.Rejections);
    }

    // ---- step 4, the option judge

    private static (AiCandidate Candidate, Dictionary<string, (long Number, string Key)> Map, List<SelfStudyJudgedSentence> Sentences) Judged()
    {
        var candidate = One(Written());
        var (sentences, map) = SelfStudyAiGate.JudgeSentences([candidate], new Random(5));
        return (candidate, map, sentences);
    }

    private static SelfStudyJudgeResult Verdicts(Dictionary<string, (long Number, string Key)> map, Func<string, bool> acceptable) =>
        new("Succeeded", "m", "p", map.ToDictionary(pair => pair.Key, pair => acceptable(pair.Value.Key)));

    [Fact]
    public void Judge_SeesEveryOptionInTheBlank_WithoutTheAnswer()
    {
        var (candidate, map, sentences) = Judged();

        Assert.Equal(4, sentences.Count);
        Assert.Contains(sentences, s => s.Sentence == "She goes to school every day.");
        Assert.Contains(sentences, s => s.Sentence == "She gone to school every day.");
        Assert.All(sentences, s => Assert.Matches("^s[0-9]+$", s.Id));
        Assert.All(map.Values, v => Assert.Equal(candidate.Number, v.Number));
    }

    [Fact]
    public void Judge_OnlyTheIntendedAnswerAccepted_Passes()
    {
        var (candidate, map, _) = Judged();

        SelfStudyAiGate.ApplyJudge([candidate], map, Verdicts(map, key => key == candidate.CorrectKey));

        Assert.True(candidate.Passed);
    }

    [Fact]
    public void Judge_TwoAcceptableOptions_Reject()
    {
        var (candidate, map, _) = Judged();
        var other = candidate.Options.First(o => o.Key != candidate.CorrectKey).Key;

        SelfStudyAiGate.ApplyJudge([candidate], map, Verdicts(map, key => key == candidate.CorrectKey || key == other));

        Assert.Contains(candidate.Rejections, r => r.Contains("2 options"));
    }

    [Fact]
    public void Judge_AnotherOptionOrNoneAccepted_Rejects()
    {
        var (first, map, _) = Judged();
        var wrong = first.Options.First(o => o.Key != first.CorrectKey).Key;
        SelfStudyAiGate.ApplyJudge([first], map, Verdicts(map, key => key == wrong));
        Assert.Contains(first.Rejections, r => r.Contains("another option"));

        var (second, map2, _) = Judged();
        SelfStudyAiGate.ApplyJudge([second], map2, Verdicts(map2, _ => false));
        Assert.False(second.Passed);
    }

    [Fact]
    public void Judge_ThatDidNotRunOrLeftASentenceOut_PassesNothing()
    {
        var (candidate, map, _) = Judged();
        SelfStudyAiGate.ApplyJudge([candidate], map, new SelfStudyJudgeResult("Failed", "m", "p", new Dictionary<string, bool>(), "X"));
        Assert.False(candidate.Passed);

        var (other, map2, _) = Judged();
        var partial = map2.Keys.Skip(1).ToDictionary(id => id, id => map2[id].Key == other.CorrectKey);
        SelfStudyAiGate.ApplyJudge([other], map2, new SelfStudyJudgeResult("Succeeded", "m", "p", partial));
        Assert.False(other.Passed);
    }

    // ---- when to write

    private static readonly SelfStudyAiPolicy On = new() { Enabled = true };

    private static SelfStudyAiCellState State(int unseen = 3, int drafts = 0, int jobs = 0, bool busy = false, DateTimeOffset? failed = null) =>
        new(unseen, drafts, jobs, busy, failed);

    [Fact]
    public void Planner_ShortOfQuestions_Queues() =>
        Assert.Equal(SelfStudyAiDecision.Queue, SelfStudyAiPlanner.Decide(On, "Grammar", "A1", State(unseen: 9), Now));

    public static TheoryData<SelfStudyAiPolicy, string, string, SelfStudyAiCellState, SelfStudyAiDecision> NotNow => new()
    {
        { SelfStudyAiPolicy.Off, "Grammar", "A1", State(), SelfStudyAiDecision.Disabled },
        { On, "Reading", "A1", State(), SelfStudyAiDecision.NotWritten },
        { On, "Grammar", "Z9", State(), SelfStudyAiDecision.NotWritten },
        { On, "Vocabulary", "B2", State(unseen: 10), SelfStudyAiDecision.Enough },
        { On, "Grammar", "A1", State(drafts: 100), SelfStudyAiDecision.CellFull },
        { On, "Grammar", "A1", State(jobs: 12), SelfStudyAiDecision.StudentLimit },
        { On, "Grammar", "A1", State(busy: true), SelfStudyAiDecision.Busy },
        { On, "Grammar", "A1", State(failed: Now.AddMinutes(-9)), SelfStudyAiDecision.CoolingDown },
    };

    [Theory]
    [MemberData(nameof(NotNow))]
    public void Planner_DoesNotQueue_WhenItShouldNot(SelfStudyAiPolicy policy, string skill, string level, SelfStudyAiCellState state,
        SelfStudyAiDecision expected) =>
        Assert.Equal(expected, SelfStudyAiPlanner.Decide(policy, skill, level, state, Now));

    [Fact]
    public void Planner_EnoughQuestionsButTooFewAiOnes_Queues() =>
        Assert.Equal(SelfStudyAiDecision.Queue,
            SelfStudyAiPlanner.Decide(On, "Grammar", "A1", State(unseen: 40) with { UnseenDraftsAtLevel = 3 }, Now));

    [Fact]
    public void Planner_EnoughQuestionsAndAiOnes_IsEnough() =>
        Assert.Equal(SelfStudyAiDecision.Enough,
            SelfStudyAiPlanner.Decide(On, "Grammar", "A1", State(unseen: 40) with { UnseenDraftsAtLevel = 4 }, Now));

    [Theory]
    [InlineData(5, 10, 4)]
    [InlineData(15, 30, 10)]
    [InlineData(20, 40, 12)]
    public void ForSessionsOf_ScalesTheThresholdAndTheAiBuffer(int size, int threshold, int buffer)
    {
        var policy = SelfStudyAiTrigger.ForSessionsOf(On, size);

        Assert.Equal((threshold, buffer), (policy.UnseenThreshold, policy.DraftBuffer));
    }

    [Fact]
    public void Planner_AfterTheCoolDown_QueuesAgain() =>
        Assert.Equal(SelfStudyAiDecision.Queue,
            SelfStudyAiPlanner.Decide(On, "Grammar", "A1", State(failed: Now.AddMinutes(-11)), Now));

    [Theory]
    [InlineData("Failed", "CATALOG_AI_TIMEOUT", true)]
    [InlineData("Failed", SelfStudyAiNames.LeaseExpired, false)]
    [InlineData("Completed", null, false)]
    public void ProviderFailure_IsAFailedJobThatDidNotJustRunOutOfTime(string status, string? code, bool expected) =>
        Assert.Equal(expected, SelfStudyAiPlanner.IsProviderFailure(status, code));

    // ---- where drafts go in a session

    private static BankQuestion Q(long id, string cefr = "A2", bool draft = false, string? label = null) =>
        new(id, id, cefr, label, label, draft);

    private static readonly Dictionary<long, DateTimeOffset> NothingSeen = [];

    [Fact]
    public void Questions_NewAtTheLevelFirst_DraftsBeforeEasierQuestions()
    {
        var bank = new[] { Q(1, draft: true), Q(2, draft: true, label: "tense"), Q(3), Q(4, "A1"), Q(5, "A1", draft: true) };

        var picked = SelfStudySelector.Questions(bank, NothingSeen, "A2", new HashSet<string> { "tense" }, seed: 1, count: 5);

        // Everything new at A2 first (the weak point leading), and only then the easier questions.
        Assert.Equal(2L, picked[0].Question.VersionId);
        Assert.Equal([1L, 2L, 3L], picked.Take(3).Select(p => p.Question.VersionId).Order());
        Assert.Equal([4L, 5L], picked.Skip(3).Select(p => p.Question.VersionId).Order());
        Assert.All(picked, p => Assert.False(p.IsReview));
    }

    [Fact]
    public void Questions_GiveTheAiShare_EvenWhileTheBankHasApprovedQuestions()
    {
        var bank = Enumerable.Range(1, 12).Select(i => Q(i)).Concat(Enumerable.Range(101, 6).Select(i => Q(i, draft: true))).ToArray();

        var picked = SelfStudySelector.Questions(bank, NothingSeen, "A2", new HashSet<string>(), seed: 3, count: 10);

        Assert.Equal(3, picked.Count(p => p.Question.IsDraft)); // 30 % of 10
        Assert.Equal(7, picked.Count(p => !p.Question.IsDraft));
    }

    [Fact]
    public void Questions_WhenApprovedQuestionsRunOut_UseMoreAiQuestions_NotEasierOnes()
    {
        var bank = new[] { Q(1), Q(2) }.Concat(Enumerable.Range(101, 10).Select(i => Q(i, draft: true)))
            .Concat(Enumerable.Range(201, 10).Select(i => Q(i, "A1"))).ToArray();

        var picked = SelfStudySelector.Questions(bank, NothingSeen, "A2", new HashSet<string>(), seed: 3, count: 10);

        Assert.All(picked, p => Assert.Equal("A2", p.Question.Cefr));
        Assert.Equal(8, picked.Count(p => p.Question.IsDraft));
    }

    [Fact]
    public void Questions_NeverReviewADraft()
    {
        var bank = new[] { Q(1, draft: true), Q(2) };
        var seen = new Dictionary<long, DateTimeOffset> { [1] = Now, [2] = Now };

        var picked = SelfStudySelector.Questions(bank, seen, "A2", new HashSet<string>(), seed: 1, count: 5);

        Assert.Equal(2, Assert.Single(picked).Question.VersionId);
    }

    [Fact]
    public void UnseenAtLevel_CountsFamiliesOfBothKinds()
    {
        var bank = new[] { Q(1), Q(2, draft: true), Q(3, "B1"), new BankQuestion(4, 1, "A2", null, null) };

        Assert.Equal(2, SelfStudySelector.UnseenAtLevel(bank, NothingSeen, "A2"));
        Assert.Equal(1, SelfStudySelector.UnseenAtLevel(bank, new Dictionary<long, DateTimeOffset> { [1] = Now }, "A2"));
    }
}
