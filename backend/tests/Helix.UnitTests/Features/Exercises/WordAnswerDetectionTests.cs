using System.Text.Json;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.UnitTests.Features.Exercises;

public class WordAnswerDetectionTests
{
    private static ExerciseDraftDto Parse(params string[] paragraphs) => WordExerciseParser.Suggest(WordExerciseParser.Sections(paragraphs));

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
    public void Evaluate_DetectedKeys_HandlesCorrectWrongOmittedAndPartialWithoutAutoPublishing()
    {
        var draft = Parse("Question 1: Pick", "A. x B. y", "Answer: B", "Question 2: Pick", "A. z B. w", "Answer: A");
        Assert.Equal(2m, ExerciseRules.Evaluate(draft.Questions, [new("q1", "B"), new("q2", "A")]).EarnedPoints);
        Assert.Equal(0m, ExerciseRules.Evaluate(draft.Questions, [new("q1", "A"), new("q2", "B")]).EarnedPoints);
        Assert.Equal(0m, ExerciseRules.Evaluate(draft.Questions, []).EarnedPoints);
        Assert.Equal(1m, ExerciseRules.Evaluate(draft.Questions, [new("q1", "B")]).EarnedPoints);
        Assert.NotEmpty(ExerciseRules.PublicationErrors(draft, 1, 2));
    }
}
