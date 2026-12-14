using System.Text;
using System.Text.Json;
using Helix.API.Extensions;
using Helix.API.Middlewares;
using Microsoft.AspNetCore.Http;

namespace Helix.UnitTests.Middlewares;

public class MaintenanceModeMiddlewareTests
{
    private const string PageHtml = "<html>MAINTENANCE-PAGE</html>";
    private static readonly DateTimeOffset Now = new(2026, 12, 20, 0, 0, 0, TimeSpan.Zero);

    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private sealed class Probe
    {
        public bool NextCalled { get; private set; }

        public RequestDelegate Next => context =>
        {
            NextCalled = true;
            context.Response.StatusCode = StatusCodes.Status200OK;
            return Task.CompletedTask;
        };
    }

    private static (MaintenanceModeMiddleware Middleware, Probe Probe) Create(DateTimeOffset? endsAt = null)
    {
        var probe = new Probe();
        var settings = new MaintenanceSettings(true, null, endsAt, false);
        return (new MaintenanceModeMiddleware(probe.Next, settings, PageHtml, new FixedTimeProvider(Now)), probe);
    }

    private static DefaultHttpContext CreateContext(string path, string method = "GET")
    {
        var context = new DefaultHttpContext();
        context.Request.Method = method;
        context.Request.Path = path;
        context.Response.Body = new MemoryStream();
        return context;
    }

    private static string ReadBody(DefaultHttpContext context)
    {
        context.Response.Body.Position = 0;
        return new StreamReader(context.Response.Body, Encoding.UTF8).ReadToEnd();
    }

    [Theory]
    [InlineData("/health/live")]
    [InlineData("/health/ready")]
    public async Task InvokeAsync_HealthPaths_PassThrough(string path)
    {
        var (middleware, probe) = Create();
        var context = CreateContext(path);

        await middleware.InvokeAsync(context);

        Assert.True(probe.NextCalled);
        Assert.Equal(StatusCodes.Status200OK, context.Response.StatusCode);
    }

    [Fact]
    public async Task InvokeAsync_HealthLookAlike_IsBlocked()
    {
        var (middleware, probe) = Create();
        var context = CreateContext("/healthcheck");

        await middleware.InvokeAsync(context);

        Assert.False(probe.NextCalled);
        Assert.Equal(StatusCodes.Status503ServiceUnavailable, context.Response.StatusCode);
    }

    [Theory]
    [InlineData("/api/programs")]
    [InlineData("/API/programs")]
    [InlineData("/api/system/maintenance")]
    [InlineData("/hubs/notifications/negotiate")]
    public async Task InvokeAsync_ApiPaths_Return503Envelope(string path)
    {
        var (middleware, probe) = Create();
        var context = CreateContext(path);

        await middleware.InvokeAsync(context);

        Assert.False(probe.NextCalled);
        Assert.Equal(StatusCodes.Status503ServiceUnavailable, context.Response.StatusCode);
        Assert.StartsWith("application/json", context.Response.ContentType);
        using var json = JsonDocument.Parse(ReadBody(context));
        Assert.False(json.RootElement.GetProperty("success").GetBoolean());
        Assert.Equal("MAINTENANCE", json.RootElement.GetProperty("code").GetString());
        Assert.Equal("HELIX is under maintenance. Please try again later.", json.RootElement.GetProperty("message").GetString());
        Assert.Equal("no-store", context.Response.Headers.CacheControl.ToString());
        Assert.Equal("300", context.Response.Headers.RetryAfter.ToString());
    }

    [Theory]
    [InlineData("/")]
    [InlineData("/coordinator/classes/1")]
    [InlineData("/assets/index-Abcd1234.js")]
    [InlineData("/swagger")]
    public async Task InvokeAsync_BrowserPaths_ReturnPage(string path)
    {
        var (middleware, probe) = Create();
        var context = CreateContext(path);

        await middleware.InvokeAsync(context);

        Assert.False(probe.NextCalled);
        Assert.Equal(StatusCodes.Status503ServiceUnavailable, context.Response.StatusCode);
        Assert.Equal("text/html; charset=utf-8", context.Response.ContentType);
        Assert.Equal(PageHtml, ReadBody(context));
        Assert.Equal("no-store", context.Response.Headers.CacheControl.ToString());
        Assert.Equal("nosniff", context.Response.Headers.XContentTypeOptions.ToString());
    }

    [Fact]
    public async Task InvokeAsync_HeadRequest_ReturnsHeadersWithoutBody()
    {
        var (middleware, _) = Create();
        var context = CreateContext("/", "HEAD");

        await middleware.InvokeAsync(context);

        Assert.Equal(StatusCodes.Status503ServiceUnavailable, context.Response.StatusCode);
        Assert.Equal(0, context.Response.Body.Length);
    }

    [Fact]
    public async Task InvokeAsync_EndsAtTenMinutesAhead_RetryAfterFollowsEndsAt()
    {
        var (middleware, _) = Create(Now.AddMinutes(10));
        var context = CreateContext("/api/programs");

        await middleware.InvokeAsync(context);

        Assert.Equal("600", context.Response.Headers.RetryAfter.ToString());
    }
}
