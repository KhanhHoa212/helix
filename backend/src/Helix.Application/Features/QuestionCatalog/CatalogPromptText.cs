using System.Text.RegularExpressions;

namespace Helix.Application.Features.QuestionCatalog;

/// <summary>
/// Question text must not carry the source document's own numbering ("8.What do...", "Question 31. What..."): the test page
/// numbers the questions itself, so the student would read "1. 8.What...". Every path that stores a question prompt (document
/// extraction and manual or accepted drafts) goes through <see cref="StripQuestionNumber"/>, because stored versions are
/// sealed and a number saved once can never be edited out.
/// </summary>
internal static class CatalogPromptText
{
    // Only the number is removed and the words stay verbatim, so the extraction check against the source still passes.
    // Left alone: a decimal ("3.14 is pi"), a time ("1:30..."), a sentence that merely starts with a number, and a bare
    // label such as "Question 1:" that names a blank in a cloze passage (nothing would remain after it).
    private static readonly Regex QuestionNumber = new(@"^\s*(?:question\s*)?\d{1,3}\s*[.):](?!\d)\s*(?=\S)",
        RegexOptions.Compiled | RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    internal static string StripQuestionNumber(string? prompt)
    {
        if (string.IsNullOrEmpty(prompt)) return prompt!;
        var match = QuestionNumber.Match(prompt);
        return match.Success ? prompt[match.Length..] : prompt;
    }
}
