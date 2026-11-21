using System.Text.Json;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// What the two practice-question generators ask the model, whichever provider answers. Pure text: nothing here calls a provider, so
/// Gemini and DeepSeek are asked the same thing and only the way the answer is requested and read differs. Lines end with a line feed on
/// every machine.
/// </summary>
public static class PracticePrompts
{
    /// <summary>The skills a mistake workout is about: the rules the student's recorded mistakes belong to are grammar and vocabulary.</summary>
    private static readonly IReadOnlyList<string> MistakeWorkoutSkills = [CompanionSkills.Grammar, CompanionSkills.Vocabulary];

    /// <summary>The system prompt of a practice set about one skill ("Grammar", or a combined area such as "Grammar &amp; Vocabulary").</summary>
    public static string SkillWorkout(StudentAiContextSummaryDto context, string targetSkillName) => Lf($"""
        You are an English assessment designer for Hope School (HELIX platform).
        Create 5 single-choice practice questions tailored to this student:
        {LevelSection(context, TargetSkillsOf(targetSkillName))}
        - Target Weak Skill: {targetSkillName}
        - Student Interests/Goals: {string.Join(", ", context.LearningGoals)}
        - Recurring Mistakes to target: {string.Join("; ", context.ActiveWeaknesses)}

        Rules:
        - Each question must have 4 options with IDs "A", "B", "C", "D" and 1 correct answer in 'acceptedAnswers'.
        - 'explanation' must be written in clear, encouraging English explaining why the answer is correct.
        """);

    /// <summary>The system prompt of a practice set built from the student's recorded mistakes.</summary>
    public static string MistakeWorkout(StudentAiContextSummaryDto context, string mode, IReadOnlyList<AiRecordedMistakeItem> targetMistakes)
    {
        var mistakesContext = targetMistakes.Select(m =>
            $"- [ID: {m.Id}] Rule: {m.GrammarRuleTag} ({m.MistakeType}). Student said: \"{m.OriginalExcerpt}\" -> Correct: \"{m.CorrectedExcerpt}\". Note: {m.Explanation}");

        var modeInstruction = mode switch
        {
            "direct_errors" => "Create questions directly testing the student's ability to spot and fix their exact past mistakes.",
            "similar_patterns" => "Create fresh, new questions that test the same grammar/vocabulary rules (grammarRuleTag) in new everyday contexts.",
            _ => "Combine both: 2-3 questions directly reviewing the student's mistakes and 2-3 questions testing similar patterns in new situations."
        };

        return Lf($"""
            You are an English assessment designer for Hope School (HELIX platform).
            Generate exactly 5 multiple-choice workout questions targeted at these student mistakes:
            {LevelSection(context, MistakeWorkoutSkills)}
            - Practice Mode: {mode} ({modeInstruction})
            - Target Mistakes to address:
            {(targetMistakes.Count > 0 ? string.Join("\n", mistakesContext) : "No previous mistakes recorded yet. Target general weaknesses: " + string.Join("; ", context.ActiveWeaknesses))}

            Rules:
            1. Return exactly 5 questions.
            2. Each question has:
               - id: a unique string like "q_1", "q_2", etc.
               - mistakeId: the exact [ID: ...] from the target mistake this question addresses (or null if it's a general question).
               - grammarRuleTag: the relevant rule slug (e.g. "past-simple-irregular").
               - skillAreaName: e.g. "Grammar" or "Vocabulary" or "Speaking".
               - type: "SingleChoice".
               - prompt: the question prompt (e.g. "Choose the correct sentence to complete the sentence: ...").
               - options: array of 4 options with id "A", "B", "C", "D" and content string.
               - acceptedAnswers: array with the 1 correct option id like ["A"].
               - explanation: a warm, clear explanation of why the correct option is right.
            """);
    }

    /// <summary>The companion skills a skill-area name stands for ("Grammar &amp; Vocabulary" is two). A name it does not know is none.</summary>
    public static IReadOnlyList<string> TargetSkillsOf(string skillAreaName) =>
        CompanionSkills.FromSkillArea(skillAreaName).Select(share => share.Skill).ToList();

    /// <summary>
    /// The level section of a practice prompt. A student with a skill state gets the level of each skill the task is about. A student
    /// without one gets exactly what every student got before, so nothing changes until the ledger has measured something.
    /// </summary>
    public static string LevelSection(StudentAiContextSummaryDto context, IReadOnlyList<string> targetSkills) =>
        context.SkillLevels is { } levels
            ? StudentLevelWording.PracticeLevelBlock(levels, targetSkills)
            : $"""
              - Student level: {StudentLevelWording.Describe(context.EffectiveCefrLevel, context.EffectiveCourseLevel)}
              - Provisional placement evidence: {AdaptivePlacementPracticeContext(context)}
              Use placement evidence only for the skills it covers. Do not infer Speaking/Writing ability,
              convert raw scores directly to CEFR, or treat this evidence as a certified overall level.
              """;

    public static string AdaptivePlacementPracticeContext(StudentAiContextSummaryDto context)
    {
        var evidence = context.PlacementEvidence;
        if (evidence?.Skills is null) return "No structured adaptive-placement evidence is available.";
        return JsonSerializer.Serialize(new
        {
            evidence.EstimationStatus,
            evidence.MethodVersion,
            meaning = "Provisional question-level evidence; never reuse protected Placement content for practice.",
            // The student's level across their tests: when the newest result is lower than this it is not yet confirmed, so do not assume lower.
            currentLevel = context.PlacementLevel,
            newestResultNotYetConfirmed = context.PlacementLevelHolding,
            skills = evidence.Skills.Select(s => new { s.SkillCode, s.Count, s.SupportedQuestionLevel, s.Bands }),
        });
    }

    private static string Lf(string text) => text.Replace("\r\n", "\n");
}
