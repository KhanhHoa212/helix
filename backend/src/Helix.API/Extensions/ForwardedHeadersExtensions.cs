using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Helix.API.Extensions;

/// <summary>
/// Reverse-proxy client-IP resolution for the audit trail (and request logs).
/// Without this, <c>HttpContext.Connection.RemoteIpAddress</c> behind Nginx/Azure
/// Front Door reports the PROXY address instead of the real client.
/// Security (BR-06): X-Forwarded-For is client-controlled, so it is honored ONLY
/// from explicitly configured proxy networks. Defaults trust loopback alone,
/// which makes header spoofing impossible on a direct deployment.
/// Configure production proxies in appsettings / environment:
/// "ForwardedHeaders": { "KnownNetworks": ["10.0.0.0/8"], "KnownProxies": ["203.0.113.10"] }
/// Must run FIRST in the pipeline (Program.cs) — before anything reads RemoteIpAddress.
/// </summary>
public static class ForwardedHeadersExtensions
{
    public static IServiceCollection AddForwardedHeadersPolicy(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var knownNetworks = configuration.GetSection("ForwardedHeaders:KnownNetworks").Get<string[]>()
            ?? Array.Empty<string>();
        var knownProxies = configuration.GetSection("ForwardedHeaders:KnownProxies").Get<string[]>()
            ?? Array.Empty<string>();

        services.Configure<ForwardedHeadersOptions>(options =>
        {
            options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;

            foreach (var network in knownNetworks)
            {
                if (System.Net.IPNetwork.TryParse(network, out var parsed))
                {
                    options.KnownIPNetworks.Add(parsed);
                }
            }

            foreach (var proxy in knownProxies)
            {
                if (IPAddress.TryParse(proxy, out var address))
                {
                    options.KnownProxies.Add(address);
                }
            }
        });

        return services;
    }
}
