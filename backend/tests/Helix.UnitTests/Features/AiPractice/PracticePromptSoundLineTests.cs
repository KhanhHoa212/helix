using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>A text practice prompt must not ask the model to write questions about the student's weak sounds.</summary>
public class PracticePromptSoundLineTests
{
    private static readonly StudentAiContextSummaryDto Context = new(
        "A1", "Beginner", [], [], null, null,
        ["pronunciation:/z/: the sound is not clear yet", "past-simple: wrong verb form", "Pronunciation:/s/: weak"], null);

    [Fact]
    public void MistakeWorkout_WithNoTargets_LeavesPronunciationWeaknessesOut()
    {
        var prompt = PracticePrompts.MistakeWorkout(Context, "adaptive_mix", []);

        Assert.Contains("past-simple: wrong verb form", prompt);
        Assert.DoesNotContain("pronunciation:/", prompt, StringComparison.OrdinalIgnoreCase);
    }
}
