namespace Helix.Application.Features.Sessions;

/// <summary>Meeting links accept absolute HTTP or HTTPS addresses (approved requirement for HELIX-038).</summary>
public static class MeetingLinks
{
    public const string InvalidMessage = "Meeting link must be a valid HTTP or HTTPS URL.";

    public static bool IsValidOrEmpty(string? link) =>
        string.IsNullOrWhiteSpace(link)
        || Uri.TryCreate(link.Trim(), UriKind.Absolute, out var uri)
            && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp)
            && !string.IsNullOrEmpty(uri.Host);
}
