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
        var azureAppServiceDefaults = configuration.GetValue<bool>("ForwardedHeaders:UseAzureAppServiceDefaults");

        services.Configure<ForwardedHeadersOptions>(options =>
        {
            options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            options.ForwardLimit = 1;

            // Explicit App Service-only opt-in. Keep loopback defaults and never trust the public Internet.
            // Include IPv4-mapped IPv6 because Kestrel may report the platform proxy in either form.
            if (azureAppServiceDefaults)
            {
                foreach (var network in new[]
                {
                    "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16",
                    "::ffff:10.0.0.0/104", "::ffff:172.16.0.0/108", "::ffff:192.168.0.0/112"
                })
                    options.KnownIPNetworks.Add(System.Net.IPNetwork.Parse(network));
            }

            foreach (var network in knownNetworks)
            {
                if (!System.Net.IPNetwork.TryParse(network, out var parsed) || parsed.PrefixLength == 0)
                    throw new InvalidOperationException("ForwardedHeaders:KnownNetworks must contain valid, bounded CIDR ranges.");
                options.KnownIPNetworks.Add(parsed);
            }

            foreach (var proxy in knownProxies)
            {
                if (!IPAddress.TryParse(proxy, out var address) || address.Equals(IPAddress.Any) || address.Equals(IPAddress.IPv6Any))
                    throw new InvalidOperationException("ForwardedHeaders:KnownProxies must contain valid, specific IP addresses.");
                options.KnownProxies.Add(address);
            }
        });

        return services;
    }
}
