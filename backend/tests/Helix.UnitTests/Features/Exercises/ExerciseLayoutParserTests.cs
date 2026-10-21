using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.UnitTests.Features.Exercises;

public class ExerciseLayoutParserTests
{
    private static OcrTextBlock Block(string text, double x, double y, double width = .18, double height = .02) =>
        new(text, .99, new IReadOnlyList<double>[] { new[] { x, y }, new[] { x + width, y }, new[] { x + width, y + height }, new[] { x, y + height } });
    private static ExtractedExercisePage Page(params OcrTextBlock[] body) => new(1, "", "ocr", [], "private",
        new[] { Block("Exercise 2: Circle the odd one out", .1, .1) }.Concat(body).ToArray());

    [Fact]
    public void Suggest_WrappedCell_UsesColumnNotGlobalReadingOrder()
    {
        var draft = ExerciseDraftParser.Suggest([Page(Block("A: red", .02, .3), Block("B: blue", .26, .3),
            Block("C: school", .5, .3), Block("D: light", .74, .3), Block("green", .74, .325))]);
        var question = Assert.Single(draft.Questions);
        Assert.Equal("light green", question.Options[3].Text);
        Assert.Equal("red", question.Options[0].Text);
        Assert.False(question.Reviewed); Assert.Empty(question.AcceptedAnswers);
        Assert.NotNull(question.Image);
        Assert.NotEmpty(ExerciseRules.PublicationErrors(draft, 1, 1));
    }

    [Fact]
    public void Suggest_TwoRows_DoesNotMixTheirOptions()
    {
        var result = ExerciseLayoutParser.Suggest(Page(Block("A: red", .02, .3), Block("B: blue", .3, .3),
            Block("A: circle", .02, .4), Block("B: square", .3, .4)));
        Assert.Equal(2, result.Count); Assert.Equal("square", result[1].Options[1].Text);
        var firstImage = Assert.IsType<SourceRegionDto>(result[0].Image);
        var secondImage = Assert.IsType<SourceRegionDto>(result[1].Image);
        Assert.True(firstImage.Y + firstImage.Height < secondImage.Y);
    }

    [Fact]
    public void Suggest_MissingOrDuplicateLabels_DoesNotGuessOptions()
    {
        Assert.Empty(ExerciseLayoutParser.Suggest(Page(Block("A: red", .02, .3), Block("C: blue", .3, .3))));
        Assert.Empty(ExerciseLayoutParser.Suggest(Page(Block("A: red", .02, .3), Block("B: blue", .3, .3), Block("B: green", .6, .3))));
    }

    [Fact]
    public void Suggest_NewSection_DoesNotConsumeItsRows()
    {
        var result = ExerciseLayoutParser.Suggest(Page(Block("A: red", .02, .3), Block("B: blue", .3, .3),
            Block("Exercise 3: Listen and choose", .1, .4), Block("A: yes", .02, .5), Block("B: no", .3, .5)));
        Assert.Single(result);
    }

    [Fact]
    public void Suggest_UnlabelledPictures_DoesNotInventQuestionsOrKeys() =>
        Assert.Empty(ExerciseLayoutParser.Suggest(Page(Block("AM", .2, .3), Block("PM", .5, .3))));

    [Theory]
    [InlineData("C", 1)] [InlineData("A", 0)] [InlineData("", 0)]
    public void Evaluate_ReviewedLayoutQuestion_UsesTeacherKey(string answer, int expected)
    {
        var candidate = Assert.Single(ExerciseLayoutParser.Suggest(Page(Block("A: red", .02, .3),
            Block("B: blue", .26, .3), Block("C: school", .5, .3), Block("D: green", .74, .3))));
        var approved = candidate with { Reviewed = true, AcceptedAnswers = ["C"] };
        Assert.Empty(ExerciseRules.PublicationErrors(new([approved], [1], "All items represented"), 1, 1));
        Assert.Equal(expected, ExerciseRules.Evaluate([approved], [new(approved.Id, answer)]).EarnedPoints);
    }

    [Fact]
    public void Evaluate_MixedTypes_DoesNotAutoGradeEssay()
    {
        ExerciseQuestionDto[] questions = [
            new("mc", "SingleChoice", "Pick", "", [new("a", "Red"), new("b", "Blue")], ["b"], 2, 1, true),
            new("tf", "TrueFalse", "Statement", "", [new("t", "True"), new("f", "False")], ["f"], 1, 1, true),
            new("short", "ShortAnswer", "Time", "", [], ["six o'clock", "six o’clock"], 3, 1, true),
            new("essay", "Essay", "Explain", "", [], [], 4, 1, true)];
        Assert.Empty(ExerciseRules.PublicationErrors(new(questions, [1], "All items"), 1, 10));
        var allCorrect = ExerciseRules.Evaluate(questions, [new("mc", "b"), new("tf", "f"), new("short", "six o’clock"), new("essay", "My explanation")]);
        Assert.Equal(6, allCorrect.EarnedPoints); Assert.Equal(10, allCorrect.PossiblePoints); Assert.True(allCorrect.RequiresManualGrading);
        var wrong = ExerciseRules.Evaluate(questions, [new("mc", "a"), new("tf", "t"), new("short", "seven o'clock")]);
        Assert.Equal(0, wrong.EarnedPoints);
        Assert.Equal(0, ExerciseRules.Evaluate(questions, []).EarnedPoints);
    }
}
