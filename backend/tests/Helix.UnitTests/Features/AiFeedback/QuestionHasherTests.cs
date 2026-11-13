using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.Exercises.DTOs;
using Xunit;

namespace Helix.UnitTests.Features.AiFeedback;

public class QuestionHasherTests
{
    [Fact]
    public void ComputeHash_SameContent_ReturnsSameHash()
    {
        var q1 = new ExerciseQuestionDto(
            Id: "q1",
            Kind: "multiple_choice",
            Prompt: "Choose the correct verb form",
            Context: "He ___ to school every day.",
            Options: new List<ExerciseOptionDto>
            {
                new("a", "go"),
                new("b", "goes")
            },
            AcceptedAnswers: new List<string> { "b" },
            Points: 1.0m,
            SourcePage: 1
        );

        var q2 = new ExerciseQuestionDto(
            Id: "q1",
            Kind: "multiple_choice",
            Prompt: "Choose the correct verb form",
            Context: "He ___ to school every day.",
            Options: new List<ExerciseOptionDto>
            {
                new("a", "go"),
                new("b", "goes")
            },
            AcceptedAnswers: new List<string> { "b" },
            Points: 2.0m, // Points changed, but hash only covers prompt, context, options, answers
            SourcePage: 1
        );

        var hash1 = QuestionHasher.ComputeHash(q1);
        var hash2 = QuestionHasher.ComputeHash(q2);

        Assert.Equal(hash1, hash2);
        Assert.False(string.IsNullOrWhiteSpace(hash1));
    }

    [Fact]
    public void ComputeHash_PromptChanged_ReturnsDifferentHash()
    {
        var q1 = new ExerciseQuestionDto(
            Id: "q1",
            Kind: "multiple_choice",
            Prompt: "Prompt A",
            Context: "Context",
            Options: new List<ExerciseOptionDto> { new("a", "1") },
            AcceptedAnswers: new List<string> { "a" },
            Points: 1.0m,
            SourcePage: 1
        );

        var q2 = q1 with { Prompt = "Prompt B" };

        var hash1 = QuestionHasher.ComputeHash(q1);
        var hash2 = QuestionHasher.ComputeHash(q2);

        Assert.NotEqual(hash1, hash2);
    }

    [Fact]
    public void ComputeHash_OptionsChanged_ReturnsDifferentHash()
    {
        var q1 = new ExerciseQuestionDto(
            Id: "q1",
            Kind: "multiple_choice",
            Prompt: "Prompt",
            Context: "Context",
            Options: new List<ExerciseOptionDto> { new("a", "1") },
            AcceptedAnswers: new List<string> { "a" },
            Points: 1.0m,
            SourcePage: 1
        );

        var q2 = q1 with { Options = new List<ExerciseOptionDto> { new("a", "1"), new("b", "2") } };

        var hash1 = QuestionHasher.ComputeHash(q1);
        var hash2 = QuestionHasher.ComputeHash(q2);

        Assert.NotEqual(hash1, hash2);
    }
}
