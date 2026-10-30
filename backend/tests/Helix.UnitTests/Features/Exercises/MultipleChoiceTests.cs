using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.UnitTests.Features.Exercises;

public class MultipleChoiceTests
{
    private static ExerciseQuestionDto Question => new("q1", "MultipleChoice", "Select pets", "",
        [new("A", "Cat"), new("B", "Tiger"), new("C", "Dog")], ["A", "C"], 2, 1, false);

    [Theory]
    [InlineData("A,C", 2)]
    [InlineData("C, A", 2)]
    [InlineData("A", 0)]
    [InlineData("A,B,C", 0)]
    [InlineData("", 0)]
    public void Evaluate_MultipleChoice_RequiresExactSet(string answer, int points)
    {
        Assert.Equal(points, ExerciseRules.Evaluate([Question], [new("q1", answer)]).EarnedPoints);
    }

    [Theory]
    [InlineData("A,A,C")]
    [InlineData("A,,C")]
    [InlineData(",")]
    [InlineData("a,C")]
    [InlineData("A,D")]
    public void Evaluate_InvalidSelections_Rejects(string answer)
    {
        Assert.Throws<ValidationException>(() => ExerciseRules.Evaluate([Question], [new("q1", answer)]));
    }

    [Fact]
    public void Publication_DuplicateOrAmbiguousKeys_Rejects()
    {
        Assert.Empty(ExerciseRules.PublicationErrors(new([Question], [], ""), 1, 2));
        Assert.NotEmpty(ExerciseRules.PublicationErrors(new([Question with { AcceptedAnswers = ["A", "A"] }], [], ""), 1, 2));
        Assert.NotEmpty(ExerciseRules.PublicationErrors(new([Question with { Options = [new("A,C", "Cat"), new("B", "Dog")] }], [], ""), 1, 2));
    }
}
