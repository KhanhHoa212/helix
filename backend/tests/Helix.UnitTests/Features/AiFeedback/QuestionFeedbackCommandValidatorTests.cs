using Helix.Application.Features.AiFeedback.Commands.ApproveQuestionFeedback;
using Helix.Application.Features.AiFeedback.Commands.GenerateExerciseFeedback;
using Helix.Application.Features.AiFeedback.Commands.RegenerateQuestionFeedback;
using Helix.Application.Features.AiFeedback.Commands.RejectQuestionFeedback;
using Helix.Application.Features.AiFeedback.Commands.UpdateQuestionFeedback;
using Xunit;

namespace Helix.UnitTests.Features.AiFeedback;

public class QuestionFeedbackCommandValidatorTests
{
    [Fact]
    public void GenerateExerciseFeedbackValidator_ValidRequest_Passes()
    {
        var validator = new GenerateExerciseFeedbackCommandValidator();
        var command = new GenerateExerciseFeedbackCommand(10, new List<string> { "q1", "q2" });

        var result = validator.Validate(command);

        Assert.True(result.IsValid);
    }

    [Fact]
    public void GenerateExerciseFeedbackValidator_TooManyQuestions_Fails()
    {
        var validator = new GenerateExerciseFeedbackCommandValidator();
        var questions = Enumerable.Range(1, 31).Select(i => $"q{i}").ToList();
        var command = new GenerateExerciseFeedbackCommand(10, questions);

        var result = validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "QuestionIds");
    }

    [Fact]
    public void GenerateExerciseFeedbackValidator_EmptyQuestionIdsList_Fails()
    {
        var validator = new GenerateExerciseFeedbackCommandValidator();
        var command = new GenerateExerciseFeedbackCommand(10, new List<string>());

        var result = validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "QuestionIds");
    }

    [Fact]
    public void GenerateExerciseFeedbackValidator_NullQuestionIds_Passes()
    {
        var validator = new GenerateExerciseFeedbackCommandValidator();
        var command = new GenerateExerciseFeedbackCommand(10, null);

        var result = validator.Validate(command);

        Assert.True(result.IsValid);
    }

    [Fact]
    public void UpdateQuestionFeedbackValidator_EmptyContent_Fails()
    {
        var validator = new UpdateQuestionFeedbackCommandValidator();
        var command = new UpdateQuestionFeedbackCommand(10, "q1", "");

        var result = validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "ContentJson");
    }

    [Fact]
    public void UpdateQuestionFeedbackValidator_InvalidJson_Fails()
    {
        var validator = new UpdateQuestionFeedbackCommandValidator();
        var command = new UpdateQuestionFeedbackCommand(10, "q1", "not-a-json");

        var result = validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "ContentJson");
    }

    [Fact]
    public void UpdateQuestionFeedbackValidator_EmptyJsonObject_Fails()
    {
        var validator = new UpdateQuestionFeedbackCommandValidator();
        var command = new UpdateQuestionFeedbackCommand(10, "q1", "{}");

        var result = validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "ContentJson");
    }

    [Fact]
    public void UpdateQuestionFeedbackValidator_MissingExplanationField_Fails()
    {
        var validator = new UpdateQuestionFeedbackCommandValidator();
        var command = new UpdateQuestionFeedbackCommand(10, "q1", "{\"relatedKnowledge\":\"Grammar\"}");

        var result = validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "ContentJson");
    }

    [Fact]
    public void UpdateQuestionFeedbackValidator_ValidJsonObject_Passes()
    {
        var validator = new UpdateQuestionFeedbackCommandValidator();
        var command = new UpdateQuestionFeedbackCommand(10, "q1", "{\"explanation\":\"Good\"}");

        var result = validator.Validate(command);

        Assert.True(result.IsValid);
    }

    [Fact]
    public void ApproveQuestionFeedbackValidator_Valid_Passes()
    {
        var validator = new ApproveQuestionFeedbackCommandValidator();
        var command = new ApproveQuestionFeedbackCommand(10, "q1");

        var result = validator.Validate(command);

        Assert.True(result.IsValid);
    }

    [Fact]
    public void RejectQuestionFeedbackValidator_EmptyReason_Fails()
    {
        var validator = new RejectQuestionFeedbackCommandValidator();
        var command = new RejectQuestionFeedbackCommand(10, "q1", "");

        var result = validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Reason");
    }

    [Fact]
    public void RejectQuestionFeedbackValidator_Valid_Passes()
    {
        var validator = new RejectQuestionFeedbackCommandValidator();
        var command = new RejectQuestionFeedbackCommand(10, "q1", "Explanation is unclear.");

        var result = validator.Validate(command);

        Assert.True(result.IsValid);
    }

    [Fact]
    public void RegenerateQuestionFeedbackValidator_Valid_Passes()
    {
        var validator = new RegenerateQuestionFeedbackCommandValidator();
        var command = new RegenerateQuestionFeedbackCommand(10, "q1");

        var result = validator.Validate(command);

        Assert.True(result.IsValid);
    }
}

