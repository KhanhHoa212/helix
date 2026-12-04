using Helix.Domain.Enums;

namespace Helix.Application.Features.ClassAssistant.Drafts;

/// <summary>
/// Turns what the coordinator wrote about a course level into a <see cref="CourseLevel"/>. The model never guesses a
/// level: only the three names below count, as whole words, with or without diacritics. Anything else (for example
/// "co ban"), or two different levels in one text, gives null and the assistant asks with buttons.
/// </summary>
public static class CourseLevelText
{
    private static readonly (string[] Words, CourseLevel Level)[] Names =
    [
        (["nhap", "mon"], CourseLevel.Beginner),
        (["beginner"], CourseLevel.Beginner),
        (["so", "cap"], CourseLevel.Elementary),
        (["elementary"], CourseLevel.Elementary),
        (["trung", "cap"], CourseLevel.Intermediate),
        (["intermediate"], CourseLevel.Intermediate)
    ];

    public static CourseLevel? Parse(string? text)
    {
        var words = AssistantText.Words(text);
        if (words.Count == 0) return null;

        var found = new HashSet<CourseLevel>();
        foreach (var (name, level) in Names)
            for (var start = 0; start + name.Length <= words.Count; start++)
                if (name.Where((word, offset) => words[start + offset] == word).Count() == name.Length)
                    found.Add(level);

        return found.Count == 1 ? found.Single() : null;
    }
}
