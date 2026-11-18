using System.Text;

namespace Helix.Application.Features.QuestionCatalog;

// Tolerant comparison of an AI-supplied quotation with the source text. Word-processor extraction leaves double spaces,
// curly quotes and numbered blanks that a model naturally tidies, so the words are compared and never the typography.
public static class CatalogEvidenceText
{
    // Ignores case, spacing, quote and dash styles, numbered blanks and punctuation, but never the words themselves.
    public static string Normalize(string text)
    {
        var folded = text.Normalize(NormalizationForm.FormKC);
        var builder = new StringBuilder(folded.Length);
        foreach (var ch in folded)
            if (char.IsLetterOrDigit(ch)) builder.Append(char.ToLowerInvariant(ch));
        return builder.ToString();
    }

    // A quotation may skip text with "..." so every fragment of at least three letters or digits must appear in the
    // source. A quotation with nothing left to compare cannot be judged, so it is not reported as unsupported.
    public static bool IsSupportedBy(string source, string quotation)
    {
        var haystack = Normalize(source);
        foreach (var fragment in quotation.Split(["...", "\u2026"], StringSplitOptions.RemoveEmptyEntries))
        {
            var needle = Normalize(fragment);
            if (needle.Length >= 3 && !haystack.Contains(needle, StringComparison.Ordinal)) return false;
        }
        return true;
    }
}
