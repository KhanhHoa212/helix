using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;

namespace Helix.Infrastructure.Services;

/// <summary>Checks that an extracted question is copied from the text it was read from.</summary>
internal static partial class ExerciseExtractionGuard
{
    [GeneratedRegex(@"[^\p{L}\p{N}]+")]
    private static partial Regex NonWord();

    private static string Words(string text) => NonWord().Replace(text.ToLowerInvariant().Replace("<u>", "").Replace("</u>", ""), " ").Trim();

    /// <summary>The first words of the prompt (blanks and markup ignored) appear in the source text.</summary>
    internal static bool ComesFrom(ExtractedExerciseQuestion question, string source)
    {
        var prompt = Words(question.Prompt ?? "");
        if (prompt.Length == 0) return false;
        var words = prompt.Split(' ', StringSplitOptions.RemoveEmptyEntries).Take(6).ToArray();
        var body = " " + Words(source) + " ";
        return body.Contains(" " + string.Join(" ", words) + " ", StringComparison.Ordinal)
            || words.Length >= 3 && body.Contains(" " + string.Join(" ", words.Take(3)) + " ", StringComparison.Ordinal);
    }
}
