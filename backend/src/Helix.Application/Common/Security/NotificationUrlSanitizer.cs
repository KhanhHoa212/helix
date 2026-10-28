namespace Helix.Application.Common.Security;

/// <summary>
/// Sanitizes and validates link URLs for notifications to prevent XSS, open redirects,
/// and dangerous URI schemes (e.g. javascript:, data:, vbscript:, file:).
/// </summary>
public static class NotificationUrlSanitizer
{
    /// <summary>
    /// Sanitizes the link URL. Returns a safe relative route, a valid HTTP/HTTPS URL,
    /// or null if the input is unsafe, malformed, or blank.
    /// </summary>
    public static string? Sanitize(string? url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return null;
        }

        var trimmed = url.Trim();

        // Disallow control characters
        if (trimmed.Any(char.IsControl))
        {
            return null;
        }

        // Relative internal route: must start with "/" and not "//" or "/\" or contain "\"
        if (trimmed.StartsWith('/') && !trimmed.StartsWith("//") && !trimmed.StartsWith("/\\") && !trimmed.Contains('\\'))
        {
            return trimmed;
        }

        // Absolute URL: allow HTTPS for all hosts, or HTTP only for local development (localhost / 127.0.0.1)
        if (Uri.TryCreate(trimmed, UriKind.Absolute, out var uri))
        {
            if (uri.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase))
            {
                return uri.AbsoluteUri;
            }

            if (uri.Scheme.Equals(Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase) &&
                (uri.IsLoopback || uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase)))
            {
                return uri.AbsoluteUri;
            }
        }

        return null;
    }
}
