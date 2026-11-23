using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Xunit;

namespace Helix.UnitTests.Domain;

public class SubmissionAiFeedbackEntityTests
{
    [Fact]
    public void SubmissionAiFeedback_DefaultValues_AreCorrect()
    {
        // Arrange & Act
        var feedback = new SubmissionAiFeedback();

        // Assert
        Assert.Equal(0, feedback.Id);
        Assert.Equal(0, feedback.SubmissionId);
        Assert.Null(feedback.SuggestedScore);
        Assert.Null(feedback.OverallFeedback);
        Assert.Null(feedback.PerQuestionJson);
        Assert.Null(feedback.AiModel);
        Assert.Equal(AiFeedbackGenerationStatus.Pending, feedback.GenerationStatus);
        Assert.Null(feedback.ClaimedAt);
        Assert.Null(feedback.ClaimedBy);
        Assert.Null(feedback.FailureReason);
        Assert.Null(feedback.GeneratedAt);
        Assert.True(feedback.CreatedAt <= DateTimeOffset.UtcNow);
        Assert.True(feedback.UpdatedAt <= DateTimeOffset.UtcNow);
    }

    [Theory]
    [InlineData(AiFeedbackGenerationStatus.Pending, 0)]
    [InlineData(AiFeedbackGenerationStatus.Processing, 1)]
    [InlineData(AiFeedbackGenerationStatus.Generated, 2)]
    [InlineData(AiFeedbackGenerationStatus.Failed, 3)]
    public void AiFeedbackGenerationStatus_EnumValues_MatchExpectedIntegers(AiFeedbackGenerationStatus status, int expectedValue)
    {
        Assert.Equal(expectedValue, (int)status);
    }

    [Fact]
    public void Submission_AiFeedbackNavigation_CanBeAssigned()
    {
        // Arrange
        var submission = new Submission();
        var aiFeedback = new SubmissionAiFeedback
        {
            SubmissionId = 100,
            SuggestedScore = 8.5m,
            GenerationStatus = AiFeedbackGenerationStatus.Generated
        };

        // Act
        submission.AiFeedback = aiFeedback;

        // Assert
        Assert.NotNull(submission.AiFeedback);
        Assert.Equal(100, submission.AiFeedback.SubmissionId);
        Assert.Equal(8.5m, submission.AiFeedback.SuggestedScore);
        Assert.Equal(AiFeedbackGenerationStatus.Generated, submission.AiFeedback.GenerationStatus);
    }
}

