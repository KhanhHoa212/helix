namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// How AI prompts describe the student's level. Nothing in the system writes
/// <c>StudentAiMemory.EffectiveCefrLevel</c>, so "A1 / Beginner" is only the column default, not a measurement.
/// A prompt that says "the student is A1" tells the model something nobody measured, so an unmeasured level is
/// described as unknown and the model starts easy and adjusts to the answers.
/// </summary>
public static class StudentLevelWording
{
    public const string DefaultCefr = "A1";
    public const string DefaultCourseLevel = "Beginner";

    public const string Unmeasured =
        "not measured yet - start with easy tasks and adjust to the student's answers";

    /// <summary>True when the level is the untouched default (or missing), i.e. it was never measured.</summary>
    public static bool IsUnmeasuredDefault(string? cefr, string? courseLevel = null) =>
        string.IsNullOrWhiteSpace(cefr)
        || (string.Equals(cefr.Trim(), DefaultCefr, StringComparison.OrdinalIgnoreCase)
            && (string.IsNullOrWhiteSpace(courseLevel)
                || string.Equals(courseLevel.Trim(), DefaultCourseLevel, StringComparison.OrdinalIgnoreCase)));

    /// <summary>The level as a prompt should state it.</summary>
    public static string Describe(string? cefr, string? courseLevel = null)
    {
        if (IsUnmeasuredDefault(cefr, courseLevel)) return Unmeasured;
        return string.IsNullOrWhiteSpace(courseLevel) ? cefr!.Trim() : $"{cefr!.Trim()} ({courseLevel.Trim()})";
    }
}
