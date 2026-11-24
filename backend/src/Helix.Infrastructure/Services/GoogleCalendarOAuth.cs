using System.Security.Cryptography;
using System.Text;
using Helix.Infrastructure.Options;
using Microsoft.AspNetCore.WebUtilities;

namespace Helix.Infrastructure.Services;

public static class GoogleCalendarOAuth
{
    /// <param name="loginHint">The account to preselect (the Google account the user just signed in with). Without it Google
    /// shows its account chooser. Consent is always asked: Google only issues a refresh token after it.</param>
    public static string Url(GoogleCalendarOptions options, string state, string verifier, string? loginHint = null)
    {
        var query = new Dictionary<string, string?>
        {
            ["client_id"] = options.ClientId, ["redirect_uri"] = options.RedirectUri, ["response_type"] = "code",
            ["scope"] = "openid email " + GoogleCalendarOptions.Scope, ["access_type"] = "offline",
            ["prompt"] = string.IsNullOrWhiteSpace(loginHint) ? "consent select_account" : "consent", ["state"] = state,
            ["code_challenge"] = WebEncoders.Base64UrlEncode(SHA256.HashData(Encoding.ASCII.GetBytes(verifier))),
            ["code_challenge_method"] = "S256"
        };
        if (!string.IsNullOrWhiteSpace(loginHint)) query["login_hint"] = loginHint.Trim();
        return QueryHelpers.AddQueryString("https://accounts.google.com/o/oauth2/v2/auth", query);
    }
}
