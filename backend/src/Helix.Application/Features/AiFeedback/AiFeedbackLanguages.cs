namespace Helix.Application.Features.AiFeedback;

/// <summary>The languages AI feedback can be written in. Codes are stored as-is in drafts and feedback rows.</summary>
public static class AiFeedbackLanguages
{
    public const string Vietnamese = "vi";
    public const string English = "en";
    public const string Default = Vietnamese;

    public static bool IsSupported(string? language) =>
        language is not null &&
        (string.Equals(language.Trim(), Vietnamese, StringComparison.OrdinalIgnoreCase) ||
         string.Equals(language.Trim(), English, StringComparison.OrdinalIgnoreCase));

    /// <summary>A supported code (case-insensitive, trimmed) or <see cref="Default"/>.</summary>
    public static string Normalize(string? language) =>
        IsSupported(language) ? language!.Trim().ToLowerInvariant() : Default;
}
