using System.Security.Cryptography;
using System.Text;
using Helix.Infrastructure.Options;
using Microsoft.AspNetCore.WebUtilities;

namespace Helix.Infrastructure.Services;

public static class GoogleCalendarOAuth
{
    public static string Url(GoogleCalendarOptions options, string state, string verifier) =>
        QueryHelpers.AddQueryString("https://accounts.google.com/o/oauth2/v2/auth", new Dictionary<string,string?>
        {
            ["client_id"] = options.ClientId, ["redirect_uri"] = options.RedirectUri, ["response_type"] = "code",
            ["scope"] = "openid email " + GoogleCalendarOptions.Scope, ["access_type"] = "offline",
            ["prompt"] = "consent select_account", ["state"] = state,
            ["code_challenge"] = WebEncoders.Base64UrlEncode(SHA256.HashData(Encoding.ASCII.GetBytes(verifier))),
            ["code_challenge_method"] = "S256"
        });
}
