using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// The shared topic (<see cref="LearningTopics"/>) a speaking mistake is recorded under (learning-profile plan, slice 2.2). The call
/// report picks a grammar or vocabulary topic code itself; a code that is not one of those, or a report written before topics, falls
/// back to the mistake's rule tag through the reviewed table. A weak sound is always the topic of its sound, and only a measured weak
/// sound (type Pronunciation) gets a sound topic.
/// </summary>
public static class MistakeTopic
{
    public static string Of(string? mistakeType, string? topicCode, string? ruleTag)
    {
        if (string.Equals(mistakeType, "Pronunciation", StringComparison.OrdinalIgnoreCase))
            return LearningTopics.Of(CompanionSkills.Pronunciation, ruleTag) ?? LearningTopics.SoundOther;

        if (Spoken(topicCode?.Trim().ToLowerInvariant()) is { } picked)
            return picked;

        var vocabulary = string.Equals(mistakeType, "Vocabulary", StringComparison.OrdinalIgnoreCase);
        return Spoken(LearningTopics.Of(vocabulary ? CompanionSkills.Vocabulary : CompanionSkills.Grammar, ruleTag))
               ?? (vocabulary ? LearningTopics.VocabularyOther : LearningTopics.GrammarOther);
    }

    /// <summary>The topic of a stored mistake. One recorded before topics is filed by its rule tag, like a report written before them.</summary>
    public static string Of(AiRecordedMistakeItem mistake) =>
        mistake.TopicCode ?? Of(mistake.MistakeType, null, mistake.GrammarRuleTag);

    /// <summary>The code when it is a grammar or vocabulary topic: the only kinds of topic a mistake said aloud is filed under.</summary>
    private static string? Spoken(string? code) =>
        LearningTopics.Find(code) is { Skill: CompanionSkills.Grammar or CompanionSkills.Vocabulary } topic ? topic.Code : null;
}
