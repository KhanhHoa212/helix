using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;

namespace Helix.UnitTests.Features.Exercises;

public class ExerciseDraftParserTests
{
    private static ExtractedExercisePage Page(int number, string text) => new(number, text, "text", [], "private/image.png");
    [Fact]
    public void Suggest_NumberedMcq_KeepsOptionsAndRequiresReview()
    {
        var draft = ExerciseDraftParser.Suggest([Page(1, "Question 1. Select a word.\nA. one B. two C. three D. four")]);
        var question = Assert.Single(draft.Questions);
        Assert.Equal(4, question.Options.Count); Assert.Equal("four", question.Options[3].Text);
        Assert.Empty(question.AcceptedAnswers); Assert.False(question.Reviewed); Assert.Empty(draft.ReviewedPages!);
    }
    [Fact]
    public void Suggest_InlineChoices_PreservesPrompt()
    {
        var draft = ExerciseDraftParser.Suggest([Page(1, "1. Choose. A. yes B. no")]);
        Assert.Equal("Choose.", Assert.Single(draft.Questions).Prompt);
    }
    [Fact]
    public void Suggest_ChoicesAcrossPages_PreservesSourcePage()
    {
        var draft = ExerciseDraftParser.Suggest([Page(1, "1. Choose.\nA. yes"), Page(2, "B. no")]);
        Assert.Equal(1, Assert.Single(draft.Questions).SourcePage);
    }
    [Fact]
    public void Suggest_AnswerKeySection_DoesNotTurnKeyIntoQuestions()
    {
        var draft = ExerciseDraftParser.Suggest([Page(1, "1. Choose.\nA. yes B. no\nANSWER KEY\n2. Secret.\nA. key B. key")]);
        Assert.Single(draft.Questions);
    }
    [Fact]
    public void Suggest_ImageOnlyExercise_DoesNotInventQuestionOrAnswer()
    {
        var draft = ExerciseDraftParser.Suggest([Page(1, "Exercise 1: Look and write.\nAM\nPM")]);
        Assert.Empty(draft.Questions); Assert.Empty(draft.ReviewedPages!);
    }
    [Fact]
    public void Suggest_RepeatedSourceNumber_GeneratesDistinctInternalIds()
    {
        var draft = ExerciseDraftParser.Suggest([Page(1, "1. First.\nA. yes B. no\n1. Second.\nA. yes B. no")]);
        Assert.Equal(2, draft.Questions.Select(q => q.Id).Distinct().Count());
    }

    [Fact]
    public void Suggest_UnambiguousAnswerRow_SuggestsKeyButNeverApproves()
    {
        var draft = ExerciseDraftParser.Suggest([Page(1, "1. First.\nA. yes B. no\nANSWER KEY\n1. B")]);
        Assert.Equal("B", Assert.Single(draft.Questions[0].AcceptedAnswers));
        Assert.False(draft.Questions[0].Reviewed);
    }
    [Fact]
    public void Suggest_ConflictingAnswerKeys_RequiresManualKey()
    {
        var draft = ExerciseDraftParser.Suggest([Page(1, "1. First.\nA. yes B. no\nANSWER KEY\n1. B\n1. A")]);
        Assert.Empty(draft.Questions[0].AcceptedAnswers);
    }
    [Fact]
    public void Suggest_RepeatedNumberAcrossExercises_DoesNotGuessKeyMapping()
    {
        var draft = ExerciseDraftParser.Suggest([Page(1, "1. First.\nA. yes B. no\n1. Second.\nA. yes B. no\nKEY\n1. A")]);
        Assert.All(draft.Questions, q => Assert.Empty(q.AcceptedAnswers));
    }
}
