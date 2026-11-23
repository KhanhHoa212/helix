using System.Globalization;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;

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

    /// <summary>
    /// The level section of a practice prompt, per skill. The skills the task is about come first, each with the level measured for it
    /// or the plain statement that it was not measured (the model then starts easy). Skills the task is not about are listed only when
    /// they have a level. Skills the companion has no level for (Speaking, Pronunciation, ...) are never described, and the closing line
    /// tells the model not to infer them. Only levels and dates are sent: no raw scores, answer counts or placement questions.
    /// </summary>
    /// <param name="levels">The student's skills from the context (see <see cref="StudentAiContextSummaryDto.SkillLevels"/>).</param>
    /// <param name="targetSkills">Companion skills the task is about, such as Grammar and Vocabulary. Empty when the task's skill is not one the
    /// companion knows: the prompt then says the level is unknown instead of guessing which skill was meant.</param>
    public static string PracticeLevelBlock(IReadOnlyList<StudentSkillLevelDto> levels, IReadOnlyList<string> targetSkills)
    {
        var bySkill = levels
            .GroupBy(level => level.Skill, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(group => group.Key, group => group.First(), StringComparer.OrdinalIgnoreCase);

        var lines = new List<string>
        {
            "- Student level by skill (provisional question-level estimates from the student's own placement tests, not certified CEFR levels):",
        };

        if (targetSkills.Count == 0)
            lines.Add($"  The skill of this task: {Unmeasured}");
        else
            foreach (var skill in targetSkills)
                lines.Add($"  {skill}: {DescribeSkill(bySkill.GetValueOrDefault(skill))}");

        var others = CompanionSkills.All
            .Where(skill => !targetSkills.Contains(skill, StringComparer.OrdinalIgnoreCase))
            .Select(skill => bySkill.GetValueOrDefault(skill))
            .Where(level => level?.Level is not null)
            .Select(level => $"{level!.Skill} {level.Level}")
            .ToList();
        if (others.Count > 0) lines.Add($"  Other skills with a measured level: {string.Join(", ", others)}");

        lines.Add("Use these levels only for the skills they name. Do not infer Speaking, Pronunciation or Writing ability from them,");
        lines.Add("and do not treat them as a certified overall level.");
        return string.Join("\n", lines);
    }

    private static string DescribeSkill(StudentSkillLevelDto? skill)
    {
        if (skill?.Level is not { } level) return Unmeasured;

        var measured = skill.MeasuredAt is { } at ? $", measured {at.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}" : "";
        var text = $"{level} (question level{measured})";
        // The newest result was lower. The level comes down only after a second lower result, so do not tell the model the student is lower.
        return skill.HeldLevel is { } held
            ? $"{text}; the newest result ({held}) was lower and is not confirmed yet, so do not assume a lower level"
            : text;
    }
}
