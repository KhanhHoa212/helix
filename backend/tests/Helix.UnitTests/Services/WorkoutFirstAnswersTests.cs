using Helix.Infrastructure.Services;
using Microsoft.Extensions.Caching.Memory;

namespace Helix.UnitTests.Services;

/// <summary>The first option chosen for each question of a mistake-review set, kept in memory while the set's token lives.</summary>
public class WorkoutFirstAnswersTests
{
    private static WorkoutFirstAnswers Create() => new(new MemoryCache(new MemoryCacheOptions()));

    [Fact]
    public void Remember_KeepsTheFirstChoice_AndReturnsIt_EvenWhenAskedAgainWithAnother()
    {
        var first = Create();

        Assert.Equal("B", first.Remember("set-1", "q1", "B"));
        Assert.Equal("B", first.Remember("set-1", " Q1 ", "A"));
        Assert.Equal("B", first.FirstChoice("set-1", "q1"));
    }

    [Fact]
    public void FirstChoice_OfAQuestionNeverChecked_IsNull()
    {
        var first = Create();
        first.Remember("set-1", "q1", "B");

        Assert.Null(first.FirstChoice("set-1", "q2"));
        Assert.Null(first.FirstChoice("set-2", "q1"));
    }
}
