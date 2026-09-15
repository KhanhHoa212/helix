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
}
