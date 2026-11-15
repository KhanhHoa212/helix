using System.Text.Json;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.UnitTests.Features.Exercises;

public class WordAnswerDetectionTests
{
    private static ExerciseDraftDto Parse(params string[] paragraphs) => WordExerciseParser.Suggest(WordExerciseParser.Sections(paragraphs));

    [Theory]
    [InlineData("A. <answer-mark>alpha</answer-mark> B. beta", "A")]
    [InlineData("A. alpha B. <answer-mark>beta</answer-mark>", "B")]
    [InlineData("A. <answer-mark><u>alpha</u></answer-mark> B. beta", "A")]
    [InlineData("A. <answer-mark>alpha</answer-mark> <answer-mark>one</answer-mark> B. beta", "A")]
    [InlineData("A. same B. <answer-mark>same</answer-mark>", "B")]
    public void Parse_EntireChoiceTextHighlighted_MapsExactChoiceWithoutExposingEvidence(string choices, string key)
    {
        var question = Assert.Single(Parse("Question 1: Pick", choices).Questions);
        Assert.Equal([key], question.AcceptedAnswers);
        Assert.False(question.Reviewed);
        Assert.Contains("Entire choice highlighted cyan", question.SourceAnswerEvidence);
        var student = ExerciseJson.Write(ExerciseRules.ForStudent(question));
        Assert.DoesNotContain("answer-mark", student);
        Assert.DoesNotContain("Entire choice", student);
        Assert.DoesNotContain("acceptedAnswers", student);
    }

    [Theory]
    [InlineData("A. <answer-mark>important</answer-mark> phrase B. other")]
    [InlineData("A. important <answer-mark>phrase</answer-mark> B. other")]
    [InlineData("A. <answer-mark>first</answer-mark> not-marked <answer-mark>last</answer-mark> B. other")]
    public void Parse_PartialChoiceHighlight_DoesNotInventAnswer(string choices)
    {
        Assert.Empty(Assert.Single(Parse("Question 1: Pick", choices).Questions).AcceptedAnswers);
    }

    [Fact]
    public void Parse_HighlightedLastChoiceWithUnmarkedContinuation_DoesNotTreatPartialTextAsKey()
    {
        var question = Assert.Single(Parse("Question 1: Pick", "A. other B. <answer-mark>first line</answer-mark>", "unmarked continuation").Questions);
        Assert.Empty(question.AcceptedAnswers);
        Assert.Equal("first line\nunmarked continuation", question.Options[1].Text);
    }

    [Fact]
    public void Parse_AllContinuationTextHighlighted_DetectsKey()
    {
        var question = Assert.Single(Parse("Question 1: Pick", "A. other B. <answer-mark>first line</answer-mark>", "<answer-mark>second line</answer-mark>").Questions);
        Assert.Equal(["B"], question.AcceptedAnswers);
    }

    [Fact]
    public void Parse_HighlightInTeacherExplanation_DoesNotAssignAnswer()
    {
        var question = Assert.Single(Parse("Question 1: Pick", "A. alpha B. beta", "Explanation: PRIVATE", "A. <answer-mark>alpha</answer-mark>").Questions);
        Assert.Empty(question.AcceptedAnswers);
        Assert.Equal("beta", question.Options[1].Text);
    }

    [Theory]
    [InlineData("A. <answer-mark>alpha</answer-mark> B. <answer-mark>beta</answer-mark>", "Answer: A")]
    [InlineData("A. <answer-mark>alpha</answer-mark> B. beta", "Answer: B")]
    public void Parse_WholeTextKeyConflicts_RequiresTeacherResolution(string choices, string answer)
    {
        var question = Assert.Single(Parse("Question 1: Pick", choices, answer).Questions);
        Assert.Empty(question.AcceptedAnswers);
        Assert.Contains("CẢNH BÁO", question.SourceAnswerEvidence);
    }

    [Fact]
    public void Parse_AdjacentQuestions_DoesNotCarryHighlightedAnswerForward()
    {
        var draft = Parse("Question 1: Pick", "A. <answer-mark>alpha</answer-mark> B. beta", "Question 2: Pick", "A. alpha B. beta");
        Assert.Equal(["A"], draft.Questions[0].AcceptedAnswers);
        Assert.Empty(draft.Questions[1].AcceptedAnswers);
    }

    [Fact]
    public void Parse_FormattedQuestionNumber_RejectsInsteadOfLosingQuestion()
    {
        Assert.Throws<WordExerciseFormatException>(() => Parse("Question 1: Pick", "A. one B. two", "<u>Question 2:</u> Pick", "A. red B. blue"));
    }

    [Fact]
    public void Parse_FormattedSectionHeading_PreservesContextBoundary()
    {
        var draft = Parse("Read the following passage", "First context", "Question 1: Pick", "A. one B. two",
            "<u>Read the following passage</u>", "Second context", "Question 2: Pick", "A. red B. blue");
        Assert.Equal(2, draft.Questions[1].SourcePage);
        Assert.Equal("two", draft.Questions[0].Options[1].Text);
        Assert.DoesNotContain("First context", draft.Questions[1].Context);
    }

    [Theory]
    [InlineData("<u>Answer:</u> B")]
    [InlineData("Correct answer is B.")]
    [InlineData("<u>Đáp án:</u> B")]
    public void Parse_FormattedAnswerBoundary_DoesNotLeakIntoStudentChoice(string key)
    {
        var q = Assert.Single(Parse("Question 1: Pick", "A. alpha B. beta C. gamma D. delta", key, "PRIVATE explanation").Questions);
        Assert.Equal(["B"], q.AcceptedAnswers);
        Assert.Equal("delta", q.Options[3].Text);
        Assert.DoesNotContain("PRIVATE", ExerciseJson.Write(ExerciseRules.ForStudent(q)));
    }

    [Fact]
    public void Parse_UnderlinedExplanationBoundary_RemovesPrivateProse()
    {
        var q = Assert.Single(Parse("Question 1: Pick", "A. alpha B. beta", "<u>Explanation:</u> PRIVATE", "SECRET").Questions);
        Assert.Equal("beta", q.Options[1].Text);
        Assert.DoesNotContain("SECRET", ExerciseJson.Write(ExerciseRules.ForStudent(q)));
    }

    [Theory]
    [InlineData("Answer: B")]
    [InlineData("Đáp án: B")]
    [InlineData("Đáp án đúng: b.")]
    [InlineData("Correct answer: B")]
    public void Parse_ExplicitKey_SetsOnlyDeclaredAnswerAndHidesPrivateText(string key)
    {
        var q = Assert.Single(Parse("Question 1: Pick", "A. alpha B. beta C. gamma D. delta", key, "Explanation: SECRET reasoning", "More PRIVATE detail").Questions);
        Assert.Equal(["B"], q.AcceptedAnswers);
        Assert.False(q.Reviewed);
        Assert.Contains(key, q.SourceAnswerEvidence);
        var json = JsonSerializer.Serialize(ExerciseRules.ForStudent(q));
        Assert.DoesNotContain("SECRET", json);
        Assert.DoesNotContain("PRIVATE", json);
        Assert.DoesNotContain("AcceptedAnswers", json);
        Assert.DoesNotContain("SourceAnswerEvidence", json);
        Assert.Equal("delta", q.Options[3].Text);
    }

    [Fact]
    public void Parse_HopeCyanLabel_RecognizesKeyButStripsHighlightFromStudentOptions()
    {
        var q = Assert.Single(Parse("Question 1:A. alpha <answer-mark>B. beta</answer-mark> C. gamma D. delta", "Giải Thích: SECRET", "A. misleading repeated option").Questions);
        Assert.Equal(["B"], q.AcceptedAnswers);
        Assert.Equal("beta", q.Options[1].Text);
        Assert.Equal(4, q.Options.Count);
        Assert.DoesNotContain("answer-mark", JsonSerializer.Serialize(ExerciseRules.ForStudent(q)));
    }

    [Fact]
    public void Parse_UnderlineOnly_DoesNotTreatEmphasisAsAnswer()
    {
        var q = Assert.Single(Parse("Question 1: Choose <u>opposite</u>", "A. <u>alpha</u> B. beta C. gamma D. delta").Questions);
        Assert.Empty(q.AcceptedAnswers);
        Assert.Contains("<u>opposite</u>", q.Prompt);
    }

    [Theory]
    [InlineData("Answer: A")]
    [InlineData("Answer: B/C")]
    [InlineData("Answer: Z")]
    public void Parse_ConflictingOrInvalidKey_ClearsCandidatesAndRequiresConfirmation(string explicitKey)
    {
        var q = Assert.Single(Parse("Question 1:A. alpha <answer-mark>B. beta</answer-mark> C. gamma D. delta", explicitKey).Questions);
        Assert.Empty(q.AcceptedAnswers);
        Assert.Contains("CẢNH BÁO", q.SourceAnswerEvidence);
        Assert.False(q.Reviewed);
    }

    [Fact]
    public void Parse_TwoCyanChoices_DoesNotPickFirst()
    {
        var q = Assert.Single(Parse("Question 1:<answer-mark>A. alpha</answer-mark> <answer-mark>B. beta</answer-mark> C. gamma D. delta").Questions);
        Assert.Empty(q.AcceptedAnswers);
        Assert.Contains("CẢNH BÁO", q.SourceAnswerEvidence);
    }

    [Fact]
    public void Parse_WholeRowHighlighted_DoesNotPickFirstChoice()
    {
        var q = Assert.Single(Parse("Question 1:<answer-mark>A. alpha B. beta C. gamma D. delta</answer-mark>").Questions);
        Assert.Empty(q.AcceptedAnswers);
        Assert.Contains("CẢNH BÁO", q.SourceAnswerEvidence);
    }

    [Fact]
    public void Parse_ConsistentKeySources_AcceptsOneKey()
    {
        var q = Assert.Single(Parse("Question 1:A. alpha <answer-mark>B. beta</answer-mark> C. gamma D. delta", "Answer: B", "ANSWER KEY", "1. B").Questions);
        Assert.Equal(["B"], q.AcceptedAnswers);
    }

    [Fact]
    public void Parse_NumberedAnswerKey_MapsByQuestionNotPosition()
    {
        var draft = Parse("Question 2: Pick", "A. x B. y C. z D. t", "Question 7: Pick", "A. w B. v C. u D. s", "ANSWER KEY", "7. D; 2. C");
        Assert.Equal(["C"], draft.Questions[0].AcceptedAnswers);
        Assert.Equal(["D"], draft.Questions[1].AcceptedAnswers);
        Assert.Equal("s", draft.Questions[1].Options[3].Text);
    }

    [Theory]
    [InlineData("1. A; 99. B")]
    [InlineData("1. A and an explanation")]
    public void Parse_UnknownOrMalformedKeyRows_Rejects(string row)
    {
        Assert.Throws<InvalidDataException>(() => Parse("Question 1: Pick", "A. x B. y", "ANSWER KEY", row));
    }

    [Fact]
    public void Parse_BrokenSourceChoiceLabel_RejectsInsteadOfAttachingTextToPreviousChoice()
    {
        Assert.Throws<WordExerciseFormatException>(() => Parse("Question 25: Pick", "A. x\tB. y\tC. z\t. fourth"));
    }

    [Fact]
    public void Parse_MultilineReadingInstruction_StartsNewContextAfterTeacherExplanation()
    {
        var draft = Parse("Question 1: Pick", "A. x B. y", "Answer: A", "Giải Thích: Private",
            "Read the following passage about families", "and answer questions from 2 to 3.", "Families help each other.",
            "Question 2: Pick", "A. x B. y", "Answer: B", "Question 3: Pick", "A. x B. y", "Answer: A");
        Assert.Equal(2, draft.Questions[1].SourcePage);
        Assert.Contains("Families help each other.", draft.Questions[1].Context);
        Assert.DoesNotContain("Private", draft.Questions[1].Context);
        Assert.Equal("y", draft.Questions[0].Options[1].Text);
    }

    [Fact]
    public void Evaluate_DetectedKeys_HandlesCorrectWrongOmittedAndPartial()
    {
        var draft = Parse("Question 1: Pick", "A. x B. y", "Answer: B", "Question 2: Pick", "A. z B. w", "Answer: A");
        Assert.Equal(2m, ExerciseRules.Evaluate(draft.Questions, [new("q1", "B"), new("q2", "A")]).EarnedPoints);
        Assert.Equal(0m, ExerciseRules.Evaluate(draft.Questions, [new("q1", "A"), new("q2", "B")]).EarnedPoints);
        Assert.Equal(0m, ExerciseRules.Evaluate(draft.Questions, []).EarnedPoints);
        Assert.Equal(1m, ExerciseRules.Evaluate(draft.Questions, [new("q1", "B")]).EarnedPoints);
        Assert.Empty(ExerciseRules.PublicationErrors(draft, 1, 2));
    }

    [Fact]
    public void Parse_MultipleExplicitAnswers_DetectsMultipleChoice()
    {
        var draft = Parse(
            "SECTION 3: Multiple Choice — câu hỏi có nhiều đáp án đúng.",
            "Question 5: Which of the following are domestic pets? (Chọn tất cả đáp án đúng)",
            "A. Cat", "B. Tiger", "C. Dog", "D. Crocodile",
            "Đáp án: A, C",
            "Giải Thích: Cat và Dog là thú nuôi trong gia đình. Cả A và C đều là đáp án đúng.");
        var q = Assert.Single(draft.Questions);
        Assert.Equal("MultipleChoice", q.Kind);
        Assert.Equal(["A", "C"], q.AcceptedAnswers);
    }

    [Fact]
    public void Parse_TemplateDocx_MatchesExpectedQuestions()
    {
        var templatePath = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../../../frontend/public/templates/helix-exercise-template.docx"));
        using var stream = File.OpenRead(templatePath);
        var pages = Helix.Infrastructure.Services.LocalExerciseWordService.ReadPages(stream);
        var draft = WordExerciseParser.Suggest(pages);
        Assert.Equal(5, draft.Questions.Count);
        var q5 = draft.Questions[4];
        Assert.Equal("MultipleChoice", q5.Kind);
        Assert.Equal(["A", "C"], q5.AcceptedAnswers);
        Assert.Equal("She ____ a student.", draft.Questions[0].Prompt);
        Assert.DoesNotContain("MẪU ĐỀ", draft.Questions[0].Context);
        Assert.StartsWith("SECTION 1", draft.Questions[0].Context);
    }

    [Fact]
    public void Parse_DocumentHeaderBeforeFirstSection_IsNotShownAsPassage()
    {
        var draft = Parse("SỞ GD&ĐT - ĐỀ KIỂM TRA UNIT 1", "Read the following passage", "Passage ONE",
            "Question 1: Pick", "A. one B. two", "Read the following passage", "Passage TWO", "Question 2: Pick", "A. x B. y");
        Assert.Equal("Pick", draft.Questions[0].Prompt);
        Assert.DoesNotContain("ĐỀ KIỂM TRA", draft.Questions[0].Context);
        Assert.Contains("Passage ONE", draft.Questions[0].Context);
        Assert.Contains("Passage TWO", draft.Questions[1].Context);
    }

    [Fact]
    public void Parse_QuestionWithoutStem_UsesDefaultInstruction()
    {
        var question = Assert.Single(Parse("Question 1:", "A. one B. two").Questions);
        Assert.Equal("Choose the best answer.", question.Prompt);
    }

    [Theory]
    [InlineData("A and C")]
    [InlineData("A và C")]
    [InlineData("A & C")]
    [InlineData("A, C")]
    [InlineData("A; C")]
    public void Parse_MultipleAnswerSeparators_DoesNotExtractLettersFromWords(string keys)
    {
        var question = Assert.Single(Parse("Question 1: Select pets", "A. Cat B. Tiger C. Dog D. Lion", "Answer: " + keys).Questions);
        Assert.Equal("MultipleChoice", question.Kind);
        Assert.Equal(["A", "C"], question.AcceptedAnswers);
        var keyed = Assert.Single(Parse("Question 1: Select pets", "A. Cat B. Tiger C. Dog D. Lion", "ANSWER KEY", "1. " + keys).Questions);
        Assert.Equal(["A", "C"], keyed.AcceptedAnswers);
    }

    [Theory]
    [InlineData("A-C")]
    [InlineData("AandC")]
    [InlineData("A,,C")]
    public void Parse_AmbiguousAnswerList_RequiresMentorResolution(string keys)
    {
        var question = Assert.Single(Parse("Question 1: Select pets", "A. Cat B. Tiger C. Dog D. Lion", "Answer: " + keys).Questions);
        Assert.Empty(question.AcceptedAnswers);
    }

    [Fact]
    public void Parse_DisagreeingExplicitKeys_DoesNotInventMultipleChoice()
    {
        var question = Assert.Single(Parse("Question 1: Select one", "A. Cat B. Dog", "Answer: A", "ANSWER KEY", "1. B").Questions);
        Assert.Empty(question.AcceptedAnswers);
    }
}
