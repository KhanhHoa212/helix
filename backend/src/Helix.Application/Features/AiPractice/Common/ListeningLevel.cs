using System.Text.RegularExpressions;
using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>The CEFR level a student's listening questions are written for.</summary>
public static partial class ListeningLevel
{
    public static readonly string[] All = ["A1", "A2", "B1", "B2", "C1", "C2"];

    /// <summary>
    /// A student whose level was never measured gets A2 questions: easy enough to start with, and the videos are real
    /// native-speed English, so A1 questions would rarely match what is said.
    /// </summary>
    public const string Unmeasured = "A2";

    /// <summary>
    /// The level is the student's LISTENING level, not an overall one. Best evidence first: the level the learning ledger
    /// holds for the Listening skill (placement listening part, mentor grades), then the listening part of the latest
    /// placement test. Only a student whose listening was never measured falls back to their overall level (confirmed
    /// placement level, the latest test's overall result, the level kept in their AI memory, ignored while it is still
    /// the untouched default), and then to <see cref="Unmeasured"/>.
    /// </summary>
    public static string For(StudentAiContextSummaryDto context)
    {
        var placement = context.PlacementEvidence;
        var ledger = context.SkillLevels?
            .FirstOrDefault(s => string.Equals(s.Skill, "Listening", StringComparison.OrdinalIgnoreCase))
            ?.Level;
        var listening = placement?.Skills?
            .FirstOrDefault(s => string.Equals(s.SkillCode, "Listening", StringComparison.OrdinalIgnoreCase))
            ?.SupportedQuestionLevel;
        return Normalize(ledger)
            ?? Normalize(listening)
            ?? Normalize(context.PlacementLevel)
            ?? Normalize(placement?.EstimatedCefr)
            ?? (StudentLevelWording.IsUnmeasuredDefault(context.EffectiveCefrLevel, context.EffectiveCourseLevel)
                ? null
                : Normalize(context.EffectiveCefrLevel))
            ?? Unmeasured;
    }

    /// <summary>"b1", "B1+", "B1 (Intermediate)" → "B1"; null when no level can be read.</summary>
    public static string? Normalize(string? level)
    {
        if (string.IsNullOrWhiteSpace(level)) return null;
        var match = LevelPattern().Match(level.Trim());
        return match.Success ? match.Value.ToUpperInvariant() : null;
    }

    [GeneratedRegex("^[ABCabc][12]")]
    private static partial Regex LevelPattern();
}
