using System.Text.Json;

namespace Helix.Application.Features.LearningCompanion;

/// <summary>
/// Reads back the skill state that <see cref="LearningStateWriter"/> stored in <c>StudentAiMemory.SkillMasteryJson</c>. It shares the
/// writer's document type and serializer settings, so the two cannot drift apart. It reads only: nothing is queried or written here.
/// </summary>
public static class LearningStateReader
{
    /// <returns>
    /// The state of all seven skills, or null when the column holds no readable version 2 document: it is empty, it is the old
    /// <c>{}</c> or first-version shape, it is another version, or it is damaged. Null means "no state yet", which callers treat as
    /// every level unknown, never as a failure.
    /// </returns>
    public static CompanionState? Read(string? skillMasteryJson)
    {
        if (string.IsNullOrWhiteSpace(skillMasteryJson)) return null;

        LearningStateWriter.Document? document;
        try
        {
            document = JsonSerializer.Deserialize<LearningStateWriter.Document>(skillMasteryJson, LearningStateWriter.Json);
        }
        catch (JsonException)
        {
            return null;
        }

        if (document is null || document.Version != 2 || document.Skills is null) return null;

        // Every skill is always present, so callers never have to ask whether one exists. One the document lacks (a damaged copy) is
        // simply unmeasured, and a row for a skill this code does not know is ignored.
        var stored = document.Skills
            .Where(entry => entry is not null && CompanionSkills.All.Contains(entry.Skill))
            .GroupBy(entry => entry.Skill)
            .ToDictionary(group => group.Key, group => group.First());
        var skills = CompanionSkills.All
            .Select(skill => stored.TryGetValue(skill, out var entry)
                ? new SkillMastery(entry.Skill, entry.Status, entry.Score, entry.Confidence, entry.EvidenceCount, entry.LastEvidenceAt, entry.Measured)
                : new SkillMastery(skill, MasteryStatus.NoData, null, 0m, 0, null, null))
            .ToList();

        return new CompanionState(skills, KnownSkill(document.WeakestSkill?.Name), KnownSkill(document.StrongestSkill?.Name));
    }

    private static string? KnownSkill(string? name) => name is not null && CompanionSkills.All.Contains(name) ? name : null;
}
