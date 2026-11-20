namespace Helix.Application.Common.Security;

/// <summary>
/// Sanitizes notification link URLs. Only internal application routes are kept: a notification
/// always points to a page of HELIX, never to another site. That rules out XSS through dangerous
/// schemes (javascript:, data:, vbscript:, file:), open redirects through absolute or
/// protocol-relative URLs, and links that would bypass a page's own rules (for example an online
/// room link sent directly, which BR-18 only opens 15 minutes before the session).
/// </summary>
public static class NotificationUrlSanitizer
{
    /// <summary>
    /// Returns the trimmed internal route ("/..."), or null when the input is blank, absolute,
    /// protocol-relative, contains a backslash or a control character.
    /// </summary>
    public static string? Sanitize(string? url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return null;
        }

        var trimmed = url.Trim();

        if (trimmed.Any(char.IsControl))
        {
            return null;
        }

        // "/x" is an app route; "//host" and "/\host" are read by browsers as another site.
        return trimmed.StartsWith('/') && !trimmed.StartsWith("//") && !trimmed.Contains('\\')
            ? trimmed
            : null;
    }
}
