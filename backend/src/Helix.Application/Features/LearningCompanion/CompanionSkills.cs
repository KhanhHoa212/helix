namespace Helix.Application.Features.LearningCompanion;

/// <summary>
/// The skills the learning companion keeps a state for. Every evidence row belongs to one of these, so the state never
/// depends on how a feature happens to name its skill area.
/// </summary>
public static class CompanionSkills
{
    public const string Listening = "Listening";
    public const string Speaking = "Speaking";
    public const string Reading = "Reading";
    public const string Writing = "Writing";
    public const string Pronunciation = "Pronunciation";
    public const string Grammar = "Grammar";
    public const string Vocabulary = "Vocabulary";

    /// <summary>The seven skills, in the order they are shown and in which ties are broken.</summary>
    public static readonly IReadOnlyList<string> All =
        [Speaking, Pronunciation, Grammar, Vocabulary, Reading, Listening, Writing];

    /// <summary>One skill a piece of evidence informs, and the share of that evidence it receives.</summary>
    public readonly record struct Share(string Skill, decimal Fraction);

    /// <summary>
    /// The companion skills a database skill area informs. The two combined areas ("Grammar &amp; Vocabulary" and
    /// "Language Use") inform Grammar and Vocabulary half each, so one graded item is not counted twice. A name that
    /// is not recognised informs no skill: such evidence can still show the student studied, but it moves no level.
    /// </summary>
    public static IReadOnlyList<Share> FromSkillArea(string? skillAreaName)
    {
        var name = skillAreaName?.Trim();
        if (string.IsNullOrEmpty(name)) return [];
        if (name.Equals("Grammar & Vocabulary", StringComparison.OrdinalIgnoreCase) ||
            name.Equals("Language Use", StringComparison.OrdinalIgnoreCase))
            return [new(Grammar, 0.5m), new(Vocabulary, 0.5m)];
        var skill = All.FirstOrDefault(s => s.Equals(name, StringComparison.OrdinalIgnoreCase));
        return skill is null ? [] : [new(skill, 1m)];
    }
}
