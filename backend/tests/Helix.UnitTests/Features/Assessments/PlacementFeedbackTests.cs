using System.Text.Json;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Infrastructure.Services;

namespace Helix.UnitTests.Features.Assessments;

public class PlacementFeedbackTests
{
    private static PlacementReviewItem Question(long id, decimal? earned) => new(id, 1, "Grammar", "Choose a verb.", "SingleChoice", "A1",
        [new("A", "is"), new("B", "are")], ["A"], ["A"], JsonSerializer.Deserialize<JsonElement>("{}"), earned, 1, null, false, null);

    [Fact]
    public void Feedback_RequiresReferencesToActuallyAnsweredQuestions()
    {
        PlacementReviewItem[] questions = [Question(1, 1), Question(2, null)];
        var content = new PlacementFeedbackContent("A useful starting point.", ["Correct verb agreement."],
            ["Practise plural subjects."], [new(1, "The selected verb agrees with the subject.")]);
        Assert.True(GeminiPlacementFeedbackGenerator.Valid(content, questions));
        Assert.False(GeminiPlacementFeedbackGenerator.Valid(content with { Evidence = [new(99, "Invented example.")] }, questions));
        Assert.False(GeminiPlacementFeedbackGenerator.Valid(content with { Evidence = [new(2, "No response to evaluate.")] }, questions));
        Assert.False(GeminiPlacementFeedbackGenerator.Valid(content with { PracticeSuggestions = [] }, questions));
        Assert.False(GeminiPlacementFeedbackGenerator.Valid(content with { Evidence = [] }, questions));
    }

    [Fact]
    public void NewPolicy_DeclaresPerItemDeliveryAndPostCompletionReview()
    {
        var policy = new PlacementPolicyInput("A1", ["A1", "A2"], 8, 16, 2, 30, 2, 2, 75, 50, 2);
        using var snapshot = JsonDocument.Parse(AdaptivePlacementPolicy.Snapshot(policy,
            AdaptivePlacementPolicy.Skills.Select((name, id) => (name, id)).ToDictionary(x => x.name, x => x.id)));
        Assert.Equal("SingleItem", snapshot.RootElement.GetProperty("delivery").GetProperty("mode").GetString());
        Assert.True(snapshot.RootElement.GetProperty("delivery").GetProperty("retakesAllowed").GetBoolean());
        Assert.True(snapshot.RootElement.GetProperty("release").GetProperty("showAnswersAfterCompletion").GetBoolean());
        Assert.Contains(AdaptivePlacementPolicy.PreviousAlgorithm, AdaptivePlacementPolicy.SupportedAlgorithms);
    }
}
