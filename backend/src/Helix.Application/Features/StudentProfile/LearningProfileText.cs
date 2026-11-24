using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.Recommendations;

namespace Helix.Application.Features.StudentProfile;

/// <summary>
/// How the learning profile a student fills in is read by the features that use it (the AI context, the proficiency summary). The
/// profile keeps goals as free text, one goal per line (the old form added preset goals as lines), and the skills the student wants to
/// focus on as a JSON array of skill area ids.
/// </summary>
public static class LearningProfileText
{
    /// <summary>At most this many goals reach a prompt, each cut to <see cref="MaxGoalLength"/> characters.</summary>
    public const int MaxGoals = 5;
    public const int MaxGoalLength = 150;

    /// <summary>The student's goals as short items: one per non-empty line, trimmed, without repeats, in the order written.</summary>
    public static IReadOnlyList<string> Goals(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return [];
        return text.Split('\n')
            .Select(line => line.Trim())
            .Where(line => line.Length > 0)
            .Select(line => line.Length > MaxGoalLength ? line[..MaxGoalLength].TrimEnd() : line)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(MaxGoals)
            .ToList();
    }

    /// <summary>
    /// The companion skills (Grammar, Reading…) of the skill areas the student chose, in the companion's order. A combined area counts for
    /// both of its skills; an area that is not recognised, or an id that no longer exists, adds nothing.
    /// </summary>
    public static IReadOnlyList<string> TargetSkills(string? targetSkillsJson, IEnumerable<(int Id, string Name)> areas)
    {
        var ids = RecommendationInputReader.TargetSkillIds(targetSkillsJson);
        if (ids.Count == 0) return [];
        var chosen = areas.Where(area => ids.Contains(area.Id))
            .SelectMany(area => CompanionSkills.FromSkillArea(area.Name)).Select(share => share.Skill)
            .ToHashSet();
        return CompanionSkills.All.Where(chosen.Contains).ToList();
    }
}
