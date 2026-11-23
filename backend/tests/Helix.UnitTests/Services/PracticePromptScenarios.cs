using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.UnitTests.Services;

/// <summary>
/// The students and requests the practice-question prompts are pinned against. One list, used both to record the prompts and to check
/// them, so the two can never drift apart. Each scenario is a name, a student, and what the request is about.
/// </summary>
internal static class PracticePromptScenarios
{
    private static readonly DateTimeOffset Measured = new(2026, 11, 18, 9, 0, 0, TimeSpan.Zero);

    private static StudentSkillLevelDto Level(string skill, string? band, string? held = null) => new(
        skill, band, held, band is null ? "NoData" : "Developing", band is null ? null : 0.8m, band is null ? 0m : 0.4m,
        band is null ? null : "Placement", band is null ? null : Measured);

    private static StudentAiContextSummaryDto Student(
        IReadOnlyList<StudentSkillLevelDto>? levels, string cefr = "A1", string course = "Beginner", AdaptivePlacementResult? placement = null) => new(
        EffectiveCefrLevel: cefr, EffectiveCourseLevel: course, LearningGoals: ["Travel", "Everyday conversation"], DeviceAvailability: ["Laptop"],
        StrongestSkill: null, WeakestSkill: null, ActiveWeaknesses: ["Past tense", "Articles"], LastMentorFeedback: null,
        PlacementEvidence: placement, SkillLevels: levels);

    private static readonly AdaptivePlacementResult Placement = new(
        1, 10, Measured, "Completed", "StudentFinished", "Provisional", "B2", 10, 20, "adaptive-placement-rule-v3",
        [new(1, "Grammar", 10, 8, 10, "B2", [new("B2", 4, 3, 4)])]);

    internal static readonly AiRecordedMistakeItem[] Mistakes =
    [
        new() { Id = "m1", SessionId = 1, MistakeType = "Grammar", OriginalExcerpt = "I am agree", CorrectedExcerpt = "I agree", Explanation = "Do not use 'am' before the verb 'agree'.", GrammarRuleTag = "be-verb-misuse" },
        new() { Id = "m2", SessionId = 1, MistakeType = "Vocabulary", OriginalExcerpt = "make a photo", CorrectedExcerpt = "take a photo", Explanation = "The verb that goes with 'photo' is 'take'.", GrammarRuleTag = "collocation-photo" },
    ];

    internal sealed record Scenario(string Name, StudentAiContextSummaryDto Student, string TargetSkill, string Mode, bool WithMistakes);

    internal static readonly Scenario[] All =
    [
        new("default-level-no-state", Student(null), "Grammar", "adaptive_mix", false),
        new("measured-level-no-state", Student(null, "B1", "Intermediate"), "Grammar & Vocabulary", "direct_errors", true),
        new("no-state-with-placement-evidence", Student(null, placement: Placement), "Reading", "similar_patterns", true),
        new("state-grammar-measured", Student([Level("Grammar", "B2"), Level("Vocabulary", null), Level("Reading", "C1"), Level("Speaking", null)]), "Grammar", "adaptive_mix", true),
        new("state-combined-target", Student([Level("Grammar", "B2"), Level("Vocabulary", null)]), "Grammar & Vocabulary", "adaptive_mix", false),
        new("state-held-level", Student([Level("Grammar", "B2", held: "B1"), Level("Vocabulary", "B1")]), "Vocabulary", "direct_errors", true),
        new("state-unknown-skill", Student([Level("Grammar", "B2")]), "Cooking", "adaptive_mix", false),
        new("state-empty", Student([]), "Reading", "adaptive_mix", false),
    ];
}
