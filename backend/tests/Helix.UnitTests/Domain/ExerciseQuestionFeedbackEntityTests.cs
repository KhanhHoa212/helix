using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Xunit;

namespace Helix.UnitTests.Domain;

public class ExerciseQuestionFeedbackEntityTests
{
    [Fact]
    public void ExerciseQuestionFeedback_DefaultValues_AreCorrect()
    {
        // Arrange & Act
        var feedback = new ExerciseQuestionFeedback();

        // Assert
        Assert.Equal(0, feedback.Id);
        Assert.Equal(0, feedback.AssignmentId);
        Assert.Equal(string.Empty, feedback.QuestionId);
        Assert.Equal(string.Empty, feedback.QuestionHash);
        Assert.Null(feedback.AiContentJson);
        Assert.Null(feedback.MentorContentJson);
        Assert.Equal(QuestionFeedbackStatus.Pending, feedback.Status);
        Assert.Equal("ai", feedback.Source);
        Assert.Null(feedback.AiModel);
        Assert.Equal((short)1, feedback.GenerationAttempt);
        Assert.Null(feedback.ApprovedBy);
        Assert.Null(feedback.ApprovedAt);
        Assert.Null(feedback.RejectionReason);
        Assert.NotNull(feedback.Versions);
        Assert.Empty(feedback.Versions);
        Assert.True(feedback.CreatedAt <= DateTimeOffset.UtcNow);
        Assert.True(feedback.UpdatedAt <= DateTimeOffset.UtcNow);
    }

    [Fact]
    public void ExerciseQuestionFeedbackVersion_DefaultValues_AreCorrect()
    {
        // Arrange & Act
        var version = new ExerciseQuestionFeedbackVersion();

        // Assert
        Assert.Equal(0, version.Id);
        Assert.Equal(0, version.FeedbackId);
        Assert.Equal((short)0, version.VersionNumber);
        Assert.Equal(string.Empty, version.ContentJson);
        Assert.Equal(string.Empty, version.StatusSnapshot);
        Assert.Equal(string.Empty, version.SourceSnapshot);
        Assert.Equal(0, version.ChangedBy);
        Assert.Equal(FeedbackChangeType.AiGenerated, version.ChangeType);
        Assert.Null(version.ChangeNote);
        Assert.True(version.CreatedAt <= DateTimeOffset.UtcNow);
    }

    [Theory]
    [InlineData(QuestionFeedbackStatus.Pending, 0)]
    [InlineData(QuestionFeedbackStatus.Approved, 1)]
    [InlineData(QuestionFeedbackStatus.Rejected, 2)]
    [InlineData(QuestionFeedbackStatus.NeedsReview, 3)]
    public void QuestionFeedbackStatus_EnumValues_MatchExpectedIntegers(QuestionFeedbackStatus status, int expectedValue)
    {
        Assert.Equal(expectedValue, (int)status);
    }

    [Theory]
    [InlineData(FeedbackChangeType.AiGenerated, 0)]
    [InlineData(FeedbackChangeType.MentorEdited, 1)]
    [InlineData(FeedbackChangeType.Approved, 2)]
    [InlineData(FeedbackChangeType.Rejected, 3)]
    [InlineData(FeedbackChangeType.Regenerated, 4)]
    [InlineData(FeedbackChangeType.NeedsReview, 5)]
    public void FeedbackChangeType_EnumValues_MatchExpectedIntegers(FeedbackChangeType changeType, int expectedValue)
    {
        Assert.Equal(expectedValue, (int)changeType);
    }

    [Fact]
    public void Assignment_QuestionFeedbacksCollection_IsInitialized()
    {
        // Arrange & Act
        var assignment = new Assignment();

        // Assert
        Assert.NotNull(assignment.QuestionFeedbacks);
        Assert.Empty(assignment.QuestionFeedbacks);
    }
}

