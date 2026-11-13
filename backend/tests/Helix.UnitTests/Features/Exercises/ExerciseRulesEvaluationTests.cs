using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Xunit;

namespace Helix.UnitTests.Features.Exercises;

public class ExerciseRulesEvaluationTests
{
    [Fact]
    public void EvaluateDetailed_SingleChoice_CorrectAnswer_ScoresPoints()
    {
        var questions = new List<ExerciseQuestionDto>
        {
            new("q1", "SingleChoice", "What is 2+2?", "Math context",
                new List<ExerciseOptionDto> { new("a", "3"), new("b", "4") },
                new List<string> { "b" }, 2.5m, 1)
        };
        var answers = new List<ExerciseAnswerDto>
        {
            new("q1", "b")
        };

        var result = ExerciseRules.EvaluateDetailed(questions, answers);

        Assert.Equal(2.5m, result.EarnedPoints);
        Assert.Equal(2.5m, result.PossiblePoints);
        Assert.False(result.RequiresManualGrading);
        Assert.Single(result.QuestionEvaluations);

        var eval = result.QuestionEvaluations[0];
        Assert.Equal("q1", eval.QuestionId);
        Assert.True(eval.IsCorrect);
        Assert.Equal(2.5m, eval.EarnedPoints);
        Assert.Null(eval.SelectedWrongOptionIds);
    }

    [Fact]
    public void EvaluateDetailed_SingleChoice_IncorrectAnswer_RecordsWrongOption()
    {
        var questions = new List<ExerciseQuestionDto>
        {
            new("q1", "SingleChoice", "What is 2+2?", "Math context",
                new List<ExerciseOptionDto> { new("a", "3"), new("b", "4") },
                new List<string> { "b" }, 2.5m, 1)
        };
        var answers = new List<ExerciseAnswerDto>
        {
            new("q1", "a")
        };

        var result = ExerciseRules.EvaluateDetailed(questions, answers);

        Assert.Equal(0m, result.EarnedPoints);
        Assert.Single(result.QuestionEvaluations);

        var eval = result.QuestionEvaluations[0];
        Assert.Equal("q1", eval.QuestionId);
        Assert.False(eval.IsCorrect);
        Assert.Equal(0m, eval.EarnedPoints);
        Assert.NotNull(eval.SelectedWrongOptionIds);
        Assert.Contains("a", eval.SelectedWrongOptionIds!);
        Assert.NotNull(eval.MissingCorrectOptionIds);
        Assert.Contains("b", eval.MissingCorrectOptionIds!);
    }

    [Fact]
    public void EvaluateDetailed_MultipleChoice_PartialOrWrongOptions_RecordsMissingAndWrong()
    {
        var questions = new List<ExerciseQuestionDto>
        {
            new("q1", "MultipleChoice", "Select prime numbers", "Context",
                new List<ExerciseOptionDto> { new("opt1", "2"), new("opt2", "3"), new("opt3", "4"), new("opt4", "5") },
                new List<string> { "opt1", "opt2", "opt4" }, 3m, 1)
        };
        // Student selected opt1 (correct), opt3 (wrong), missed opt2 and opt4
        var answers = new List<ExerciseAnswerDto>
        {
            new("q1", "opt1,opt3")
        };

        var result = ExerciseRules.EvaluateDetailed(questions, answers);

        Assert.Equal(0m, result.EarnedPoints);
        var eval = result.QuestionEvaluations[0];
        Assert.False(eval.IsCorrect);
        Assert.Contains("opt3", eval.SelectedWrongOptionIds!);
        Assert.Contains("opt2", eval.MissingCorrectOptionIds!);
        Assert.Contains("opt4", eval.MissingCorrectOptionIds!);
    }

    [Fact]
    public void EvaluateDetailed_ShortAnswer_NormalizeMatchesVariant()
    {
        var questions = new List<ExerciseQuestionDto>
        {
            new("q1", "ShortAnswer", "Type 'cat'", "Context",
                new List<ExerciseOptionDto>(),
                new List<string> { "cat", "Cat", "kitten" }, 1m, 1)
        };
        var answers = new List<ExerciseAnswerDto>
        {
            new("q1", "  cat  ")
        };

        var result = ExerciseRules.EvaluateDetailed(questions, answers);

        Assert.Equal(1m, result.EarnedPoints);
        Assert.True(result.QuestionEvaluations[0].IsCorrect);
    }

    [Fact]
    public void EvaluateDetailed_EssayQuestion_RequiresManualGradingAndNullIsCorrect()
    {
        var questions = new List<ExerciseQuestionDto>
        {
            new("q1", "SingleChoice", "Choice", "Context",
                new List<ExerciseOptionDto> { new("a", "1"), new("b", "2") },
                new List<string> { "a" }, 2m, 1),
            new("q2", "Essay", "Write about summer", "Context",
                new List<ExerciseOptionDto>(),
                new List<string>(), 5m, 1)
        };
        var answers = new List<ExerciseAnswerDto>
        {
            new("q1", "a"),
            new("q2", "Summer is hot and sunny...")
        };

        var result = ExerciseRules.EvaluateDetailed(questions, answers);

        Assert.Equal(2m, result.EarnedPoints);
        Assert.Equal(7m, result.PossiblePoints);
        Assert.True(result.RequiresManualGrading);

        var essayEval = result.QuestionEvaluations[1];
        Assert.Null(essayEval.IsCorrect);
        Assert.Equal(0m, essayEval.EarnedPoints);

        // Also test backward compatibility with Evaluate()
        var compat = ExerciseRules.Evaluate(questions, answers);
        Assert.Equal(result.EarnedPoints, compat.EarnedPoints);
        Assert.Equal(result.PossiblePoints, compat.PossiblePoints);
        Assert.Equal(result.RequiresManualGrading, compat.RequiresManualGrading);
    }

    [Fact]
    public void ForStudent_WhenRevealAnswersIsTrue_DoesNotReturnDraftExplanation()
    {
        var question = new ExerciseQuestionDto(
            "q1", "SingleChoice", "Prompt", "Context",
            new List<ExerciseOptionDto> { new("a", "1"), new("b", "2") },
            new List<string> { "b" }, 2.0m, 1,
            Explanation: "Unreviewed draft explanation that should never leak to student directly");

        var studentDto = ExerciseRules.ForStudent(question, revealAnswers: true);

        Assert.Equal("q1", studentDto.Id);
        Assert.NotNull(studentDto.AcceptedAnswers);
        Assert.Contains("b", studentDto.AcceptedAnswers!);
        // F-20: Explanation must always be null in StudentExerciseQuestionDto
        Assert.Null(studentDto.Explanation);
    }
}

