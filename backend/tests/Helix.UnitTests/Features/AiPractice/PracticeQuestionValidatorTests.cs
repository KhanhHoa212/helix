using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>A student must never be shown a question they cannot answer: the shape of what a model wrote is checked before it is used.</summary>
public class PracticeQuestionValidatorTests
{
    internal static AiWorkoutQuestionDto Question(int n, Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>? change = null)
    {
        var q = new AiWorkoutQuestionDto($"q_{n}", "Grammar", "multiple_choice", $"Choose the right word {n}.",
            [new("A", $"one {n}"), new("B", $"two {n}"), new("C", $"three {n}"), new("D", $"four {n}")], ["B"], "Because two is right.");
        return change is null ? q : change(q);
    }

    internal static List<AiWorkoutQuestionDto> Five(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>? changeFirst = null) =>
        Enumerable.Range(1, 5).Select(n => Question(n, n == 1 ? changeFirst : null)).ToList();

    [Fact]
    public void FiveWellFormedQuestions_AreAccepted_AndReturnedInTheFormTheScreensRead()
    {
        var cleaned = PracticeQuestionValidator.Validate(Five(), null, out var problem);

        Assert.Null(problem);
        Assert.NotNull(cleaned);
        Assert.Equal(5, cleaned.Count);
        // "multiple_choice" is whatever the model felt like writing; the screens know "SingleChoice".
        Assert.All(cleaned, q => Assert.Equal("SingleChoice", q.Type));
    }

    [Fact]
    public void Cleaning_TrimsTextUppercasesIdsAndSortsTheOptions()
    {
        var messy = Five(q => q with
        {
            Id = "  q_1  ", Prompt = "  Pick one.  ", Explanation = " Yes. ", SkillAreaName = " Grammar ",
            Options = [new("d", " four "), new("a", " one "), new("c", " three "), new("b", " two ")], AcceptedAnswers = [" b "],
        });

        var first = PracticeQuestionValidator.Validate(messy, null, out _)![0];

        Assert.Equal(("q_1", "Pick one.", "Yes.", "Grammar"), (first.Id, first.Prompt, first.Explanation, first.SkillAreaName));
        Assert.Equal(["A", "B", "C", "D"], first.Options.Select(o => o.Id));
        Assert.Equal(["one", "two", "three", "four"], first.Options.Select(o => o.Content));
        Assert.Equal(["B"], first.AcceptedAnswers);
    }

    public static IEnumerable<object[]> Bad()
    {
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { Id = "" }), "empty id"];
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { Prompt = "  " }), "no prompt"];
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { Explanation = "" }), "no explanation"];
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { SkillAreaName = "" }), "no skill"];
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { Options = q.Options.Take(3).ToList() }), "three options"];
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { Options = [.. q.Options, new("E", "five")] }), "five options"];
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { Options = [new("A", "a"), new("A", "b"), new("C", "c"), new("D", "d")] }), "repeated option id"];
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { Options = [new("1", "a"), new("2", "b"), new("3", "c"), new("4", "d")] }), "wrong option ids"];
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { Options = [new("A", "same"), new("B", "Same"), new("C", "c"), new("D", "d")] }), "two options say the same"];
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { Options = [new("A", ""), new("B", "b"), new("C", "c"), new("D", "d")] }), "an empty option"];
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { AcceptedAnswers = [] }), "no correct answer"];
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { AcceptedAnswers = ["A", "B"] }), "two correct answers"];
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { AcceptedAnswers = ["E"] }), "answer outside the options"];
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { AcceptedAnswers = ["two 1"] }), "answer given as text"];
        yield return [(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto>)(q => q with { MistakeId = "made-up" }), "a mistake on a set about a skill"];
    }

    [Theory]
    [MemberData(nameof(Bad))]
    public void AQuestionThatCannotBeAnswered_RejectsTheWholeSet(Func<AiWorkoutQuestionDto, AiWorkoutQuestionDto> change, string reason)
    {
        var cleaned = PracticeQuestionValidator.Validate(Five(change), null, out var problem);

        Assert.Null(cleaned);
        Assert.True(problem is not null && problem.StartsWith("question 1:"), reason + ": " + problem);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(4)]
    [InlineData(6)]
    public void AnyCountButFive_IsRejected(int count)
    {
        var questions = Enumerable.Range(1, count).Select(n => Question(n)).ToList();

        Assert.Null(PracticeQuestionValidator.Validate(questions, null, out var problem));
        Assert.Contains($"expected 5 questions, got {count}", problem);
    }

    [Fact]
    public void NoQuestionsAtAll_IsRejected()
    {
        Assert.Null(PracticeQuestionValidator.Validate(null, null, out var problem));
        Assert.Contains("got 0", problem);
    }

    [Fact]
    public void TwoQuestionsWithTheSameId_AreRejected()
    {
        var questions = Five();
        questions[1] = questions[1] with { Id = "q_1" };

        Assert.Null(PracticeQuestionValidator.Validate(questions, null, out var problem));
        Assert.StartsWith("question 2:", problem);
    }

    [Fact]
    public void AMistakeThatWasSent_IsKept_InTheFormItWasSent_AndOneThatWasNotIsRejected()
    {
        string[] sent = ["m1", "m2"];

        var kept = PracticeQuestionValidator.Validate(Five(q => q with { MistakeId = " M1 ", GrammarRuleTag = " be-verb " }), sent, out _)![0];
        Assert.Equal(("m1", "be-verb"), (kept.MistakeId, kept.GrammarRuleTag));

        Assert.Null(PracticeQuestionValidator.Validate(Five(q => q with { MistakeId = "m9" }), sent, out var problem));
        Assert.Contains("a mistake that was not sent", problem);

        // A general question carries no mistake.
        Assert.Null(PracticeQuestionValidator.Validate(Five(q => q with { MistakeId = null }), sent, out _)![0].MistakeId);
        Assert.Null(PracticeQuestionValidator.Validate(Five(q => q with { MistakeId = "" }), sent, out _)![0].MistakeId);
        Assert.Null(PracticeQuestionValidator.Validate(Five(q => q with { MistakeId = " NULL " }), sent, out _)![0].MistakeId);
    }
}
