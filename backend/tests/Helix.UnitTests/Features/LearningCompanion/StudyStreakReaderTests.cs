using Helix.Application.Features.LearningCompanion;

namespace Helix.UnitTests.Features.LearningCompanion;

public class StudyStreakReaderTests
{
    // Npgsql refuses a DateTimeOffset with any offset but zero for a timestamptz parameter, so the pond's "as of today" must be in UTC
    // (a +07:00 value made every pond read fail on PostgreSQL while mocked tests still passed).
    [Fact]
    public void EndOfDay_IsTheLastSecondOfTheVietnamDay_InUtc()
    {
        var day = new DateOnly(2026, 11, 18);

        var end = StudyStreakReader.EndOfDay(day);

        Assert.Equal(TimeSpan.Zero, end.Offset);
        Assert.Equal(new DateTimeOffset(2026, 11, 18, 16, 59, 59, TimeSpan.Zero), end);
        Assert.Equal(day, ActivityDayCalculator.DayOf(end));
    }
}
