using Helix.Application.Features.Assessments;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.Assessments;

public class AssessmentScoringTests
{
    [Fact]
    public void GradeQuestion_WhenSingleChoiceCorrect_AwardsFullPoints()
    {
        // Arrange
        var input = new AssessmentScoring.QuestionGradeInput(
            1, 1, QuestionType.SingleChoice, 2m, new HashSet<long> { 10 }, new HashSet<long> { 10 });

        // Act
        var result = AssessmentScoring.GradeQuestion(input);

        // Assert
        Assert.True(result.IsCorrect);
        Assert.Equal(2m, result.ScoreAwarded);
    }

    [Fact]
    public void GradeQuestion_WhenSingleChoiceWrong_AwardsZero()
    {
        // Arrange
        var input = new AssessmentScoring.QuestionGradeInput(
            1, 1, QuestionType.SingleChoice, 2m, new HashSet<long> { 10 }, new HashSet<long> { 11 });

        // Act
        var result = AssessmentScoring.GradeQuestion(input);

        // Assert
        Assert.False(result.IsCorrect);
        Assert.Equal(0m, result.ScoreAwarded);
    }

    [Fact]
    public void GradeQuestion_WhenMultipleChoicePartial_AwardsZero()
    {
        // Arrange — all-or-nothing: missing one correct option scores zero.
        var input = new AssessmentScoring.QuestionGradeInput(
            1, 1, QuestionType.MultipleChoice, 3m,
            new HashSet<long> { 10, 11 }, new HashSet<long> { 10 });

        // Act
        var result = AssessmentScoring.GradeQuestion(input);

        // Assert
        Assert.False(result.IsCorrect);
        Assert.Equal(0m, result.ScoreAwarded);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void GradeQuestion_WhenMultipleChoiceHasAllCorrectOptions_AwardsPointsOnlyForAnExactMatch(bool hasExtraOption)
    {
        var correctOptions = new HashSet<long> { 10, 11 };
        var selectedOptions = new HashSet<long> { 10, 11 };
        if (hasExtraOption)
        {
            selectedOptions.Add(12);
        }
        var input = new AssessmentScoring.QuestionGradeInput(
            1, 1, QuestionType.MultipleChoice, 3m, correctOptions, selectedOptions);

        var result = AssessmentScoring.GradeQuestion(input);

        Assert.Equal(!hasExtraOption, result.IsCorrect);
        Assert.Equal(hasExtraOption ? 0m : 3m, result.ScoreAwarded);
    }

    [Fact]
    public void GradeQuestion_WhenNoSelection_AwardsZero()
    {
        // Arrange
        var input = new AssessmentScoring.QuestionGradeInput(
            1, 1, QuestionType.SingleChoice, 1m, new HashSet<long> { 10 }, new HashSet<long>());

        // Act
        var result = AssessmentScoring.GradeQuestion(input);

        // Assert
        Assert.False(result.IsCorrect);
        Assert.Equal(0m, result.ScoreAwarded);
    }

    [Theory]
    [InlineData(85, CourseLevel.Intermediate)]
    [InlineData(70, CourseLevel.Intermediate)]
    [InlineData(69.99, CourseLevel.Elementary)]
    [InlineData(40, CourseLevel.Elementary)]
    [InlineData(39.99, CourseLevel.Beginner)]
    public void MapToLevel_WhenPercentGiven_ReturnsExpectedLevel(decimal percent, CourseLevel expected)
    {
        // Act
        var level = AssessmentScoring.MapToLevel(percent, 40m, 70m);

        // Assert
        Assert.Equal(expected, level);
    }

    [Fact]
    public void ToPercent_WhenMaxIsZero_ReturnsZero()
    {
        // Act
        var percent = AssessmentScoring.ToPercent(10m, 0m);

        // Assert
        Assert.Equal(0m, percent);
    }

    [Fact]
    public void ToPercent_WhenTheQuotientRepeats_RoundsToTwoDecimalPlaces()
    {
        const decimal total = 1m;
        const decimal maximum = 6m;

        var percent = AssessmentScoring.ToPercent(total, maximum);

        Assert.Equal(16.67m, percent);
    }

    [Fact]
    public void ToPercent_WhenFullPointsAreEarned_ReturnsOneHundred()
    {
        Assert.Equal(100m, AssessmentScoring.ToPercent(12.5m, 12.5m));
    }

    [Fact]
    public void MapLevels_AtCustomIntermediateThreshold_ReturnsIntermediateAndC1()
    {
        const decimal percent = 60m;
        const decimal elementaryThreshold = 30m;
        const decimal intermediateThreshold = 60m;

        Assert.Equal(CourseLevel.Intermediate, AssessmentScoring.MapToLevel(percent, elementaryThreshold, intermediateThreshold));
        Assert.Equal(CefrLevel.C1, AssessmentScoring.MapToCefr(percent, elementaryThreshold, intermediateThreshold));
    }

    [Theory]
    [InlineData(5, CefrLevel.A1)]
    [InlineData(19.99, CefrLevel.A1)]
    [InlineData(20, CefrLevel.A2)]
    [InlineData(39.99, CefrLevel.A2)]
    [InlineData(40, CefrLevel.B1)]
    [InlineData(54.99, CefrLevel.B1)]
    [InlineData(55, CefrLevel.B2)]
    [InlineData(69.99, CefrLevel.B2)]
    [InlineData(70, CefrLevel.C1)]
    [InlineData(84.99, CefrLevel.C1)]
    [InlineData(85, CefrLevel.C2)]
    [InlineData(100, CefrLevel.C2)]
    public void MapToCefr_WhenPercentGiven_ReturnsExpectedBand(decimal percent, CefrLevel expected)
    {
        // Act — default thresholds 40/70
        var band = AssessmentScoring.MapToCefr(percent, 40m, 70m);

        // Assert
        Assert.Equal(expected, band);
    }

    [Fact]
    public void MapToCefr_WhenBandsAlignWithCourseLevel_ReturnsConsistentBucket()
    {
        // Arrange — every CEFR band must sit inside its CourseLevel bucket.
        var cases = new[] { 0m, 19.99m, 20m, 39.99m, 40m, 54.99m, 55m, 69.99m, 70m, 84.99m, 85m, 100m };

        foreach (var percent in cases)
        {
            // Act
            var cefr = AssessmentScoring.MapToCefr(percent, 40m, 70m);
            var level = AssessmentScoring.MapToLevel(percent, 40m, 70m);

            // Assert
            var expected = cefr switch
            {
                CefrLevel.A1 or CefrLevel.A2 => CourseLevel.Beginner,
                CefrLevel.B1 or CefrLevel.B2 => CourseLevel.Elementary,
                _ => CourseLevel.Intermediate
            };
            Assert.Equal(expected, level);
        }
    }
}
