using Helix.Infrastructure.Services;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>The partner speaks with feeling and offers the learner fuller sentences to say next.</summary>
public class TurnPromptStyleTests
{
    private static string Prompt => GeminiPersonalizationService.TurnSystemPrompt;

    [Fact]
    public void RepliesAreTwoOrThreeSentencesWithARealEmotionalReaction()
    {
        Assert.Contains("REPLY LENGTH AND FEELING", Prompt);
        Assert.Contains("2-3 short sentences", Prompt);
        Assert.Contains("sympathetic", Prompt);
        Assert.Contains("never fake excitement over bad news", Prompt, StringComparison.OrdinalIgnoreCase);
        // The old one-or-two-sentence limit is gone, so it cannot fight the new length.
        Assert.DoesNotContain("1-2 conversational sentences", Prompt);
        Assert.DoesNotContain("in 1-2 English sentences", Prompt);
    }

    [Fact]
    public void SuggestedRepliesCarryAReasonOrADetail_NotJustAnAnswer()
    {
        Assert.Contains("2-3 ideas", Prompt);
        Assert.Contains("linking words", Prompt);
        Assert.Contains("A1 about 8-12 words, A2 12-18, B1 16-26, B2 and above 22-34", Prompt);
    }
}
