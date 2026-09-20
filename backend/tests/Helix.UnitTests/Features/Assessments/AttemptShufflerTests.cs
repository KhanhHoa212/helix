using Helix.Application.Features.Assessments;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.Assessments;

public class AttemptShufflerTests
{
    private static AttemptQuestionDto Question(long id, params long[] optionIds) => new(
        id, 1, QuestionType.SingleChoice, $"Q{id}", 1m, 0, false, 0,
        optionIds.Select((o, i) => new AssessmentOptionDto(o, $"O{o}", i)).ToList());

    private static IReadOnlyList<AttemptQuestionDto> SampleBank() => new[]
    {
        Question(1, 11, 12, 13, 14),
        Question(2, 21, 22, 23, 24),
        Question(3, 31, 32, 33, 34),
        Question(4, 41, 42, 43, 44),
        Question(5, 51, 52, 53, 54),
        Question(6, 61, 62, 63, 64),
        Question(7, 71, 72, 73, 74),
        Question(8, 81, 82, 83, 84),
        Question(9, 91, 92, 93, 94),
    };

    [Fact]
    public void Shuffle_SameAttemptIdTwice_ReturnsIdenticalOrder()
    {
        // Arrange
        var bank = SampleBank();

        // Act
        var first = AttemptShuffler.Shuffle(42, bank);
        var second = AttemptShuffler.Shuffle(42, bank);

        // Assert
        Assert.Equal(
            first.Select(q => q.QuestionId),
            second.Select(q => q.QuestionId));
        Assert.Equal(
            first.SelectMany(q => q.Options.Select(o => o.Id)),
            second.SelectMany(q => q.Options.Select(o => o.Id)));
    }

    [Fact]
    public void Shuffle_DifferentAttemptIds_ReturnsDifferentOrder()
    {
        // Arrange
        var bank = SampleBank();

        // Act
        var a = AttemptShuffler.Shuffle(1001, bank);
        var b = AttemptShuffler.Shuffle(1002, bank);

        // Assert — 9 questions + 4 options each make accidental equality negligible.
        Assert.NotEqual(a.Select(q => q.QuestionId), b.Select(q => q.QuestionId));
    }

    [Fact]
    public void Shuffle_AnyAttempt_PreservesAllQuestionsAndOptions()
    {
        // Arrange
        var bank = SampleBank();

        // Act
        var shuffled = AttemptShuffler.Shuffle(7, bank);

        // Assert
        Assert.Equal(bank.Count, shuffled.Count);
        Assert.Equal(
            bank.Select(q => q.QuestionId).OrderBy(x => x),
            shuffled.Select(q => q.QuestionId).OrderBy(x => x));
        foreach (var q in shuffled)
        {
            var original = bank.Single(x => x.QuestionId == q.QuestionId);
            Assert.Equal(
                original.Options.Select(o => o.Id).OrderBy(x => x),
                q.Options.Select(o => o.Id).OrderBy(x => x));
        }

        Assert.Equal(Enumerable.Range(0, bank.Count), shuffled.Select(q => q.Order));
    }
}
