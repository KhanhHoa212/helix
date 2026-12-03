using System.Text;
using System.Text.RegularExpressions;

namespace Helix.Application.Features.ClassAssistant.Replies;

/// <summary>
/// Pure helpers applied to the model's free-text reply before it is stored: the chat shows plain text, and a chat turn
/// never creates anything in the database, so a reply that says otherwise is not allowed through.
/// </summary>
public static partial class AssistantReplySanitizer
{
    /// <summary>
    /// Removes the markdown Gemini likes to add (<c>**bold**</c>, <c>__bold__</c>, <c># headings</c>, <c>* bullets</c>,
    /// code fences). Ordinary punctuation, times such as 19:00, dates such as 1/12 and a lone asterisk inside a sentence stay.
    /// </summary>
    public static string ToPlainText(string text)
    {
        if (string.IsNullOrEmpty(text)) return string.Empty;

        var value = text.Replace("\r\n", "\n").Replace('\r', '\n')
            .Replace("```", string.Empty)
            ;

        // Emphasis pairs only: a lone "**" is dropped, but "__" inside identifiers such as my__var__x stays.
        value = BoldStars().Replace(value, "$1").Replace("**", string.Empty);
        value = BoldUnderscores().Replace(value, "$1");

        var lines = value.Split('\n').Select(line =>
        {
            line = HeadingMarker().Replace(line, string.Empty);
            line = BulletMarker().Replace(line, "- ");
            return line.TrimEnd();
        });

        value = string.Join('\n', lines);
        value = ExtraBlankLines().Replace(value, "\n\n");
        return value.Trim();
    }

    /// <summary>
    /// True when the reply says something was already created ("đã tạo", "has been created", ...). Instructions such as
    /// "Bấm Tạo để tạo lớp" or "Click Create to create the class" are not claims.
    /// </summary>
    public static bool ClaimsCreation(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return false;
        var normalized = text.Normalize(NormalizationForm.FormC).ToLowerInvariant();

        // Something that really is created in the chat is the draft: "đã tạo bản nháp lớp" is not a claim.
        foreach (Match match in CreationClaim().Matches(normalized))
        {
            var before = normalized[..match.Index];
            var after = normalized[(match.Index + match.Length)..];
            var windowBefore = LastChars(before[(LastSentenceEnd(before) + 1)..], DraftWindow);
            var windowAfter = after[..FirstSentenceEnd(after)];
            windowAfter = windowAfter[..Math.Min(windowAfter.Length, DraftWindow)];
            if (!MentionsDraft(windowBefore) && !MentionsDraft(windowAfter)) return true;
        }

        return false;
    }

    private const int DraftWindow = 30;

    private static bool MentionsDraft(string text) => text.Contains("nháp") || text.Contains("draft");

    private static readonly char[] SentenceEnds = ['.', '!', '?', '\n'];

    private static int LastSentenceEnd(string text) => text.LastIndexOfAny(SentenceEnds);

    private static int FirstSentenceEnd(string text)
    {
        var index = text.IndexOfAny(SentenceEnds);
        return index < 0 ? text.Length : index;
    }

    private static string LastChars(string text, int count) => text.Length <= count ? text : text[^count..];

    [GeneratedRegex(@"\*\*(.+?)\*\*")]
    private static partial Regex BoldStars();

    [GeneratedRegex(@"(?<!\w)__(?=\S)(.+?)(?<=\S)__(?!\w)")]
    private static partial Regex BoldUnderscores();

    [GeneratedRegex(@"^[ \t]*#{1,6}[ \t]+")]
    private static partial Regex HeadingMarker();

    [GeneratedRegex(@"^[ \t]*[*+][ \t]+")]
    private static partial Regex BulletMarker();

    [GeneratedRegex(@"\n{3,}")]
    private static partial Regex ExtraBlankLines();

    [GeneratedRegex(@"đã tạo|đã được tạo|tạo thành công|đã khởi tạo|has been created|have been created|was created|successfully created|\bi created\b")]
    private static partial Regex CreationClaim();
}
