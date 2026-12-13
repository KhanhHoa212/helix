using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.CheckWorkoutAnswer;
using Helix.Infrastructure.Services;
using Helix.UnitTests.TestSupport;
using Microsoft.AspNetCore.DataProtection;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>
/// Checking one answer of a mistake-review set as soon as it is given (slice 3.2). The browser gets the questions without their answers:
/// the right answer and the explanation come from here, and the first choice for a question is the one that counts.
/// </summary>
public class CheckWorkoutAnswerCommandTests
{
    private const long StudentId = 10;

    private static readonly WorkoutAnswerKeyProtector Keys = new(new EphemeralDataProtectionProvider());

    private static (CheckWorkoutAnswerCommandHandler Handler, FakeWorkoutFirstAnswers First) Create(long userId = StudentId)
    {
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns(userId.ToString());
        var first = new FakeWorkoutFirstAnswers();
        return (new CheckWorkoutAnswerCommandHandler(user.Object, Keys, first), first);
    }

    /// <summary>Question "q1" reviews mistake "m1", right answer "A"; question "q2" is a general one, right answer "C".</summary>
    private static string Token(long studentId = StudentId) =>
        Keys.Protect(new WorkoutAnswerKey("set-1", studentId,
        [
            new WorkoutAnswerKeyItem("q1", "m1", ["A"], "Past events take the past simple."),
            new WorkoutAnswerKeyItem("q2", null, ["C"]),
        ]));

    [Fact]
    public async Task Handle_RightOption_SaysSo_WithTheAnswerAndTheExplanation()
    {
        var (handler, _) = Create();

        var check = await handler.Handle(new CheckWorkoutAnswerCommand(Token(), "q1", " a "), CancellationToken.None);

        Assert.True(check.IsCorrect);
        Assert.Equal(("q1", "a"), (check.QuestionId, check.ChosenOptionId));
        Assert.Equal("A", Assert.Single(check.AcceptedAnswers));
        Assert.Equal("Past events take the past simple.", check.Explanation);
    }

    [Fact]
    public async Task Handle_WrongOption_SaysSo_AndShowsTheRightAnswer()
    {
        var (handler, _) = Create();

        var check = await handler.Handle(new CheckWorkoutAnswerCommand(Token(), "q2", "B"), CancellationToken.None);

        Assert.False(check.IsCorrect);
        Assert.Equal("C", Assert.Single(check.AcceptedAnswers));
        Assert.Null(check.Explanation);
    }

    // The first check already showed the right answer: trying the question again answers for the first choice, which is what counts.
    [Fact]
    public async Task Handle_AQuestionCheckedAgain_StillAnswersForItsFirstChoice()
    {
        var (handler, first) = Create();
        var token = Token();

        await handler.Handle(new CheckWorkoutAnswerCommand(token, "q1", "B"), CancellationToken.None);
        var again = await handler.Handle(new CheckWorkoutAnswerCommand(token, "Q1", "A"), CancellationToken.None);

        Assert.False(again.IsCorrect);
        Assert.Equal("B", again.ChosenOptionId);
        Assert.Equal("B", first.FirstChoice("set-1", "q1"));
    }

    [Fact]
    public async Task Handle_KeyForAnotherStudent_IsRejectedAsExpired()
    {
        var (handler, first) = Create(userId: 11);

        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(new CheckWorkoutAnswerCommand(Token(), "q1", "A"), CancellationToken.None));
        Assert.Empty(first.Kept);
    }

    [Theory]
    [InlineData("")]
    [InlineData("not-a-token")]
    public async Task Handle_TokenThatIsNotOurs_IsRejectedAsExpired(string token)
    {
        var (handler, first) = Create();

        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(new CheckWorkoutAnswerCommand(token, "q1", "A"), CancellationToken.None));
        Assert.Empty(first.Kept);
    }

    [Fact]
    public async Task Handle_QuestionTheSetDoesNotHold_IsRejected_AndNothingIsKept()
    {
        var (handler, first) = Create();

        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(new CheckWorkoutAnswerCommand(Token(), "q9", "A"), CancellationToken.None));
        Assert.Empty(first.Kept);
    }

    [Fact]
    public void Validator_RefusesAMissingKeyQuestionOrOption()
    {
        var validator = new CheckWorkoutAnswerCommandValidator();

        Assert.False(validator.Validate(new CheckWorkoutAnswerCommand("", "q1", "A")).IsValid);
        Assert.False(validator.Validate(new CheckWorkoutAnswerCommand("token", "", "A")).IsValid);
        Assert.False(validator.Validate(new CheckWorkoutAnswerCommand("token", "q1", "")).IsValid);
        Assert.False(validator.Validate(new CheckWorkoutAnswerCommand("token", "q1", new string('x', 41))).IsValid);
        Assert.True(validator.Validate(new CheckWorkoutAnswerCommand("token", "q1", "A")).IsValid);
    }
}
