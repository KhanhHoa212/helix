using System.Net;
using Helix.API.Extensions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.API;

public class ForwardedHeadersExtensionsTests
{
    private static ForwardedHeadersOptions Options(Dictionary<string, string?> settings)
    {
        var services = new ServiceCollection();
        services.AddForwardedHeadersPolicy(new ConfigurationBuilder().AddInMemoryCollection(settings).Build());
        using var provider = services.BuildServiceProvider();
        return provider.GetRequiredService<IOptions<ForwardedHeadersOptions>>().Value;
    }

    [Theory]
    [InlineData("10.20.30.40", true, "https")]
    [InlineData("::ffff:10.20.30.40", true, "https")]
    [InlineData("172.20.0.1", true, "https")]
    [InlineData("192.168.1.1", true, "https")]
    [InlineData("203.0.113.10", true, "http")]
    [InlineData("10.20.30.40", false, "http")]
    public async Task ForwardedHeaders_OnlyExplicitlyTrustedProxy_ChangesSchemeAndClientIp(string proxy, bool azure, string expected)
    {
        var options = Options(new() { ["ForwardedHeaders:UseAzureAppServiceDefaults"] = azure.ToString() });
        var context = new DefaultHttpContext();
        context.Request.Scheme = "http";
        context.Connection.RemoteIpAddress = IPAddress.Parse(proxy);
        context.Request.Headers["X-Forwarded-Proto"] = "https";
        context.Request.Headers["X-Forwarded-For"] = "198.51.100.12";
        var middleware = new ForwardedHeadersMiddleware(_ => Task.CompletedTask, NullLoggerFactory.Instance, Microsoft.Extensions.Options.Options.Create(options));
        await middleware.Invoke(context);
        Assert.Equal(expected, context.Request.Scheme);
        Assert.Equal(expected == "https" ? "198.51.100.12" : IPAddress.Parse(proxy).ToString(), context.Connection.RemoteIpAddress!.ToString());
        Assert.Equal(1, options.ForwardLimit);
    }

    [Theory]
    [InlineData("ForwardedHeaders:KnownNetworks:0", "not-a-network")]
    [InlineData("ForwardedHeaders:KnownNetworks:0", "0.0.0.0/0")]
    [InlineData("ForwardedHeaders:KnownNetworks:0", "::/0")]
    [InlineData("ForwardedHeaders:KnownProxies:0", "invalid")]
    [InlineData("ForwardedHeaders:KnownProxies:0", "0.0.0.0")]
    public void ForwardedHeaders_InvalidOrUnboundedTrust_IsRejected(string key, string value)
    {
        Assert.Throws<InvalidOperationException>(() => Options(new() { [key] = value }));
    }
}
