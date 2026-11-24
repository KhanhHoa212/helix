using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog;
using Helix.Application.Features.QuestionCatalog.DTOs;

namespace Helix.UnitTests.Features.Assessments;

// An extraction model sometimes copies only "Question 2:" or leaves out options; the source block puts them back.
public sealed class CatalogSourceRepairTests
{
    private static readonly string[] Lines =
    [
        "Part 1 - Grammar",
        "Question 2. The committee recommended that the proposed changes ______ until the assessment was done.",
        "A. are postponed", "B. were postponed", "C. be postponed", "D. have been postponed",
        "Question 5. I would sooner you ______ the matter with the press.",
        "A. do not discuss", "B. will not discuss", "C. did not discuss", "D. have not discussed",
        "1. She usually ___ to school by bus.",
        "A. go   B. goes   C. going   D. gone",
    ];

    private static CatalogGeneratedProposal Single(string prompt, params (string Key, string Text, bool Correct)[] options) =>
        new("p1", "question", new CatalogQuestionInput
        {
            SkillCode = "Grammar", SkillAreaId = 6, Prompt = prompt,
            Options = options.Select((o, i) => new CatalogOptionInput(o.Key, o.Text, i, o.Correct)).ToArray()
        }, null, [], []);

    [Fact]
    public void LabelOnlyPrompt_GetsItsSentenceBack()
    {
        var fixedQuestion = CatalogSourceRepair.Repair(Single("Question 2:",
            ("A", "are postponed", false), ("B", "were postponed", false), ("C", "be postponed", false), ("D", "have been postponed", false)), Lines).Question!;
        Assert.StartsWith("The committee recommended", fixedQuestion.Prompt);
    }

    [Fact]
    public void MissingOptions_AreCopiedFromTheSource_KeepingTheMarkedKey()
    {
        var fixedQuestion = CatalogSourceRepair.Repair(Single("I would sooner you ______ the matter with the press.",
            ("A", "do not discuss", true), ("B", "will not discuss", false)), Lines).Question!;
        Assert.Equal(["do not discuss", "will not discuss", "did not discuss", "have not discussed"], fixedQuestion.Options.Select(o => o.Content));
        Assert.Equal("A", Assert.Single(fixedQuestion.Options, o => o.IsCorrect).OptionKey);
    }

    [Fact]
    public void OptionsOnOneLine_AreRead_AndACorrectCopyIsLeftAlone()
    {
        var copy = Single("She usually ___ to school by bus.", ("A", "go", false), ("B", "goes", true), ("C", "going", false), ("D", "gone", false));
        Assert.Same(copy.Question, CatalogSourceRepair.Repair(copy, Lines).Question);
        var shortCopy = Single("She usually ___ to school by bus.", ("A", "go", false), ("B", "goes", true));
        Assert.Equal(4, CatalogSourceRepair.Repair(shortCopy, Lines).Question!.Options.Length);
    }

    [Fact]
    public void ClozeBlankLabelInsideASet_IsKept()
    {
        var set = new CatalogGeneratedProposal("s1", "questionSet", null, new CatalogSetInput
        {
            Title = "Passage", SkillCode = "Reading", SkillAreaId = 3,
            Stimulus = new("Reading", "Passage", "The festival (2) ____ every year.", null, null, null, 0),
            Questions = [Single("Question 2:", ("A", "are postponed", false), ("B", "were postponed", false),
                ("C", "be postponed", false), ("D", "have been postponed", false)).Question!]
        }, [], []);
        Assert.Equal("Question 2:", CatalogSourceRepair.Repair(set, Lines).Set!.Questions[0].Prompt);
    }

    [Fact]
    public void AnswerLineUnderTheQuestion_IsTheKey_WithThatLineAsEvidence()
    {
        string[] lines = ["Question 6. I have lived here ___ 2019.", "A. for", "B. since", "C. during", "D. from", "Answer: B",
            "Question 7. If it rains, we ___ at home.", "A. stay", "B. stayed", "C. would stay", "D. will stay", "Answer: D"];
        var repaired = CatalogSourceRepair.Repair(Single("I have lived here ___ 2019.",
            ("A", "for", false), ("B", "since", false), ("C", "during", false), ("D", "from", false)), lines);
        Assert.Equal("B", Assert.Single(repaired.Question!.Options, o => o.IsCorrect).OptionKey);
        Assert.Equal("Answer: B", repaired.AnswerEvidenceQuote);
    }

    [Fact]
    public void AnswerKeyAtTheEnd_GivesTheKeyByQuestionNumber_EvenOverAWrongCopy()
    {
        string[] lines = ["1. She usually ___ to school by bus.", "A. go   B. goes   C. going   D. gone",
            "2. Which TWO are fruits?", "A. apple   B. chair   C. mango   D. river", "ANSWER KEY", "1. B", "2. A, C"];
        var single = CatalogSourceRepair.Repair(Single("She usually ___ to school by bus.",
            ("A", "go", true), ("B", "goes", false), ("C", "going", false), ("D", "gone", false)), lines);
        Assert.Equal("B", Assert.Single(single.Question!.Options, o => o.IsCorrect).OptionKey);
        Assert.Equal("1. B", single.AnswerEvidenceQuote);
        var multiple = CatalogSourceRepair.Repair(Single("Which TWO are fruits?",
            ("A", "apple", false), ("B", "chair", false), ("C", "mango", false), ("D", "river", false)), lines);
        Assert.Equal(["A", "C"], multiple.Question!.Options.Where(o => o.IsCorrect).Select(o => o.OptionKey));
        Assert.Equal(Helix.Domain.Enums.QuestionType.MultipleChoice, multiple.Question.Type);
    }

    [Fact]
    public void NoKeyInTheFile_LeavesTheQuestionForTheAiToComplete()
    {
        var repaired = CatalogSourceRepair.Repair(Single("Question 2:",
            ("A", "are postponed", false), ("B", "were postponed", false), ("C", "be postponed", false), ("D", "have been postponed", false)), Lines);
        Assert.DoesNotContain(repaired.Question!.Options, o => o.IsCorrect);
        Assert.Null(repaired.AnswerEvidenceQuote);
    }

    [Fact]
    public void ChoiceBlocks_AreNumberedQuestionsWithOptions_NotKeyLinesOrStatements()
    {
        string[] lines = ["1. She usually ___ to school by bus.", "A. go   B. goes   C. going   D. gone",
            "21. Linh lives with her grandparents.", "35. I (A) have (B) went to Hue (C) three times (D) so far.",
            "ANSWER KEY", "1. B", "35. B"];
        Assert.Equal(["She usually ___ to school by bus.", "I (A) have (B) went to Hue (C) three times (D) so far."],
            CatalogSourceRepair.ChoiceBlocks(lines).Select(b => b.Stem));
    }

    [Fact]
    public void LooseClozeBlanks_BecomeOneReadingSetWithTheirPassage_AndTheFilesKeys()
    {
        string[] lines = ["Read the passage and choose the word that best fits each blank.",
            "There (1) ______ a big park in the centre. Last year the council (2) ______ a new library.",
            "Question 1:", "A. is   B. are   C. be   D. been", "Question 2:", "A. builds   B. built   C. has built   D. building",
            "ANSWER KEY", "1. A", "2. B"];
        var lookups = new CatalogLookupDto([new(6, "Grammar", "Grammar", "SingleQuestion"), new(3, "Reading", "Reading", "Passage")]);
        var blanks = new[]
        {
            Single("Question 1:", ("A", "is", false), ("B", "are", false), ("C", "be", false), ("D", "been", false)),
            Single("Question 2:", ("A", "builds", false), ("B", "built", false), ("C", "has built", false), ("D", "building", false)),
        };
        var grouped = Assert.Single(CatalogSourceRepair.GroupClozeBlanks(blanks, lines, lookups));
        Assert.Equal("questionSet", grouped.EntryKind);
        Assert.Equal("Reading", grouped.Set!.SkillCode);
        Assert.Contains("(1) ______ a big park", grouped.Set.Stimulus.Text);
        Assert.All(grouped.Set.Questions, q => Assert.Equal(3, q.SkillAreaId));
        var keyed = CatalogSourceRepair.Repair(grouped, lines).Set!.Questions;
        Assert.Equal(["A", "B"], keyed.Select(q => Assert.Single(q.Options, o => o.IsCorrect).OptionKey));
        Assert.True(CatalogSourceRepair.KeyMatchesSource(keyed[1], lines));
    }

    [Fact]
    public void QuestionsWithTheirOwnSentence_AreNotGroupedAsCloze()
    {
        var lookups = new CatalogLookupDto([new(3, "Reading", "Reading", "Passage")]);
        var proposals = new[]
        {
            Single("Question 2:", ("A", "are postponed", false), ("B", "were postponed", false), ("C", "be postponed", false), ("D", "have been postponed", false)),
            Single("Question 5:", ("A", "do not discuss", false), ("B", "will not discuss", false), ("C", "did not discuss", false), ("D", "have not discussed", false)),
        };
        Assert.Equal(2, CatalogSourceRepair.GroupClozeBlanks(proposals, Lines, lookups).Count);
    }

    [Fact]
    public void VietnameseAnswerLine_IsReadAsTheKey()
    {
        string[] lines = ["Câu 1: My father ___ coffee every morning.", "A. drink", "B. drinks", "C. drinking", "D. is drink", "Đáp án: B"];
        var repaired = CatalogSourceRepair.Repair(Single("My father ___ coffee every morning.",
            ("A", "drink", false), ("B", "drinks", false), ("C", "drinking", false), ("D", "is drink", false)), lines);
        Assert.Equal("B", Assert.Single(repaired.Question!.Options, o => o.IsCorrect).OptionKey);
        Assert.Equal("Đáp án: B", repaired.AnswerEvidenceQuote);
    }
}
