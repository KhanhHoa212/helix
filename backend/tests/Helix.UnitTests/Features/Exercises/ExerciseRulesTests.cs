using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.UnitTests.Features.Exercises;

public class ExerciseRulesTests
{
    private static ExerciseQuestionDto Question() => new("q1", "SingleChoice", "Select the word.", "",
        [new("a", "One"), new("b", "Two")], ["a"], 10m, 1, true);
    private static ExerciseDraftDto Draft(ExerciseQuestionDto? question = null) => new([question ?? Question()], [1], "Page 1: all questions included.");

    [Theory]
    [InlineData("ShortAnswer", 20000, true)]
    [InlineData("ShortAnswer", 20001, false)]
    [InlineData("Essay", 20000, true)]
    [InlineData("Essay", 20001, false)]
    public void ValidateAnswers_TextLengthBoundary_MatchesWebLimit(string kind, int length, bool allowed)
    {
        var question = Question() with { Kind = kind, Options = [] };
        var error = Record.Exception(() => ExerciseRules.ValidateAnswers([question], [new("q1", new string('x', length))]));
        if (allowed) Assert.Null(error);
        else Assert.IsType<ValidationException>(error);
    }

    [Fact]
    public void Publish_ReviewedValidDraft_HasNoErrors()
    {
        var draft = Draft();
        var errors = ExerciseRules.PublicationErrors(draft, 1, 10m);
        Assert.Empty(errors);
    }

    [Fact]
    public void Publish_UnreviewedQuestion_DoesNotRequireCheckbox() =>
        Assert.Empty(ExerciseRules.PublicationErrors(Draft(Question() with { Reviewed = false }), 1, 10m));

    [Theory]
    [InlineData(0)] [InlineData(2)]
    public void Publish_InvalidSourceReference_IsBlocked(int page) =>
        Assert.NotEmpty(ExerciseRules.PublicationErrors(Draft(Question() with { SourcePage = page }), 1, 10m));

    [Fact]
    public void Publish_MissingPageReview_DoesNotRequireCheckbox() =>
        Assert.Empty(ExerciseRules.PublicationErrors(Draft() with { ReviewedPages = [] }, 1, 10m));

    [Fact]
    public void Publish_DuplicatePageReview_DoesNotBlock() =>
        Assert.Empty(ExerciseRules.PublicationErrors(Draft() with { ReviewedPages = [1, 1] }, 2, 10m));

    [Fact]
    public void Publish_UnknownCorrectOption_IsBlocked() =>
        Assert.NotEmpty(ExerciseRules.PublicationErrors(Draft(Question() with { AcceptedAnswers = ["c"] }), 1, 10m));

    [Fact]
    public void Publish_MultipleCorrectOptionsForSingleChoice_IsBlocked() =>
        Assert.NotEmpty(ExerciseRules.PublicationErrors(Draft(Question() with { AcceptedAnswers = ["a", "b"] }), 1, 10m));

    [Fact]
    public void Publish_DuplicateQuestionIds_IsBlocked() =>
        Assert.NotEmpty(ExerciseRules.PublicationErrors(Draft() with { Questions = [Question(), Question()] }, 1, 20m));

    [Fact]
    public void Publish_DuplicateOptionIds_IsBlocked() =>
        Assert.NotEmpty(ExerciseRules.PublicationErrors(Draft(Question() with { Options = [new("a", "One"), new("a", "Two")] }), 1, 10m));

    [Fact]
    public void Publish_MismatchedTotal_IsBlocked() =>
        Assert.NotEmpty(ExerciseRules.PublicationErrors(Draft(), 1, 100m));

    [Fact]
    public void BalancePoints_FourQuestionsIntoTenPoints_IsAutomaticAndExact()
    {
        var questions = Enumerable.Range(1, 4).Select(i => Question() with { Id = $"q{i}", Points = 1m }).ToList();
        var balanced = ExerciseRules.BalancePoints(new(questions, [], ""), 10m);
        Assert.All(balanced.Questions, q => Assert.Equal(2.5m, q.Points));
        Assert.Empty(ExerciseRules.PublicationErrors(balanced, 1, 10m));
    }

    [Fact]
    public void BalancePoints_PreservesCustomWeightsWhenTotalMatches()
    {
        var draft = new ExerciseDraftDto([Question() with { Id = "q1", Points = 3m }, Question() with { Id = "q2", Points = 7m }], [], "");
        Assert.Same(draft, ExerciseRules.BalancePoints(draft, 10m));
    }

    [Fact]
    public void Publish_MissingCoverageNotes_DoesNotBlock() =>
        Assert.Empty(ExerciseRules.PublicationErrors(Draft() with { CoverageNotes = " " }, 1, 10m));

    [Fact]
    public void Publish_CropOutsidePage_IsBlocked() =>
        Assert.NotEmpty(ExerciseRules.PublicationErrors(Draft(Question() with { Image = new(1, .9m, 0, .2m, .2m) }), 1, 10m));

    [Fact]
    public void Publish_CropAtPageBoundary_IsValid() =>
        Assert.Empty(ExerciseRules.PublicationErrors(Draft(Question() with { Image = new(1, 0, 0, 1, 1) }), 1, 10m));

    [Theory]
    [InlineData("a", 10)] [InlineData("b", 0)] [InlineData("", 0)]
    public void Evaluate_Choice_ReturnsExpectedPoints(string value, int points)
    {
        var result = ExerciseRules.Evaluate([Question()], [new("q1", value)]);
        Assert.Equal(points, result.EarnedPoints);
        Assert.False(result.RequiresManualGrading);
    }

    [Fact]
    public void Evaluate_MissingAnswer_ReturnsZero() =>
        Assert.Equal(0, ExerciseRules.Evaluate([Question()], []).EarnedPoints);

    [Fact]
    public void Evaluate_UnknownQuestion_ThrowsValidation() =>
        Assert.Throws<ValidationException>(() => ExerciseRules.Evaluate([Question()], [new("other", "a")]));

    [Fact]
    public void Evaluate_UnknownOption_ThrowsValidation() =>
        Assert.Throws<ValidationException>(() => ExerciseRules.Evaluate([Question()], [new("q1", "c")]));

    [Fact]
    public void Evaluate_DuplicateAnswer_ThrowsValidation() =>
        Assert.Throws<ValidationException>(() => ExerciseRules.Evaluate([Question()], [new("q1", "a"), new("q1", "a")]));

    [Theory]
    [InlineData(" café ", 10)] [InlineData("cafe\u0301", 10)] [InlineData("Café", 0)] [InlineData("cafe", 0)]
    public void Evaluate_ShortAnswer_OnlyAcceptsExplicitVariants(string value, int points)
    {
        var question = Question() with { Kind = "ShortAnswer", Options = [], AcceptedAnswers = ["café"] };
        var result = ExerciseRules.Evaluate([question], [new("q1", value)]);
        Assert.Equal(points, result.EarnedPoints);
    }

    [Fact]
    public void Evaluate_Essay_RequiresManualGrading()
    {
        var question = Question() with { Kind = "Essay", Options = [], AcceptedAnswers = [] };
        var result = ExerciseRules.Evaluate([question], [new("q1", "My essay")]);
        Assert.True(result.RequiresManualGrading);
        Assert.Equal(0, result.EarnedPoints);
        Assert.Equal(10, result.PossiblePoints);
    }

    [Fact]
    public void Evaluate_FillBlankWithoutKey_RequiresManualGradingAndKeepsAnswersPrivate()
    {
        var question = Question() with { Kind = "FillBlank", Prompt = "She _____ before she _____", Options = [], AcceptedAnswers = [] };
        Assert.Empty(ExerciseRules.PublicationErrors(Draft(question), 1, 10m));
        var result = ExerciseRules.Evaluate([question], [new("q1", "had lived\nmoved")]);
        Assert.True(result.RequiresManualGrading);
        Assert.Equal(0, result.EarnedPoints);
        Assert.Equal(10, result.PossiblePoints);
    }

    [Fact]
    public void ForStudent_PrivateFields_AreNotSerialized()
    {
        var question = Question() with { Explanation = "SECRET_EXPLANATION", AcceptedAnswers = ["SECRET_KEY"] };
        var json = JsonSerializer.Serialize(ExerciseRules.ForStudent(question));
        Assert.DoesNotContain("SECRET", json);
        Assert.DoesNotContain("AcceptedAnswers", json);
        Assert.DoesNotContain("SourcePage", json);
        Assert.DoesNotContain("Reviewed", json);
    }
}
