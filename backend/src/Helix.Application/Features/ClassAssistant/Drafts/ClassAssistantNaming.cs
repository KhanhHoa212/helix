using System.Text.RegularExpressions;

namespace Helix.Application.Features.ClassAssistant.Drafts;

public static class ClassAssistantNaming
{
    public const int MaxNameLength = 200;
    private static readonly Regex Numbered = new(@"^(?<base>.*) - (?:Lớp|Class) (?<n>\d+)$",
        RegexOptions.Compiled | RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    /// <summary>
    /// "{course} - Lớp NN" (vi) or "{course} - Class NN" (en). NN is the highest number already used plus one,
    /// never an existing name, and the result never exceeds 200 characters: the course part is cut, not the suffix.
    /// </summary>
    public static string TemplateName(string courseName, IEnumerable<string> existingClassNames, string language)
    {
        var course = (courseName ?? string.Empty).Trim();
        var word = string.Equals(language, "en", StringComparison.OrdinalIgnoreCase) ? "Class" : "Lớp";
        var existing = existingClassNames.Where(n => !string.IsNullOrWhiteSpace(n)).Select(n => n.Trim()).ToList();
        var taken = new HashSet<string>(existing, StringComparer.OrdinalIgnoreCase);

        var highest = 0;
        foreach (var name in existing)
        {
            var match = Numbered.Match(name);
            if (!match.Success || !int.TryParse(match.Groups["n"].Value, out var n)) continue;
            var prefix = match.Groups["base"].Value;
            // A long course name was cut when that class was named, so accept its cut form as well.
            var sameCourse = string.Equals(prefix, course, StringComparison.OrdinalIgnoreCase)
                || course.Length > MaxNameLength - 12 && course.StartsWith(prefix, StringComparison.OrdinalIgnoreCase);
            if (sameCourse) highest = Math.Max(highest, n);
        }

        var next = highest + 1;
        while (true)
        {
            var suffix = $" - {word} {next:00}";
            var baseName = course.Length + suffix.Length > MaxNameLength
                ? course[..(MaxNameLength - suffix.Length)].Trim()
                : course;
            var candidate = baseName + suffix;
            if (!taken.Contains(candidate)) return candidate;
            next++;
        }
    }
}
