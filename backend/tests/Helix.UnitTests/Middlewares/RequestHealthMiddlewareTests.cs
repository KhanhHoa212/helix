using Helix.API.Middlewares;
using Helix.Infrastructure.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Routing.Patterns;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Moq;

namespace Helix.UnitTests.Middlewares;

public class RequestHealthMiddlewareTests
{
    private readonly ServerRuntimeState _state = new(
        new ConfigurationBuilder().Build(),
        Mock.Of<IHostEnvironment>(e => e.EnvironmentName == "Test"),
        new ServiceCollection().BuildServiceProvider());

    [Fact]
    public async Task ApiRequest_IsCountedWithItsStatusAndRouteTemplate()
    {
        var context = Context("/api/classes/42", "api/classes/{classId:long}");
        var middleware = new RequestHealthMiddleware(c =>
        {
            c.Response.StatusCode = 503;
            return Task.CompletedTask;
        }, _state);

        await middleware.InvokeAsync(context);

        var counts = _state.ReadRequests(DateTimeOffset.UtcNow);
        Assert.Equal((1, 1), (counts.Total, counts.ServerErrors));
        // The template, never the raw path: ids and query strings stay out of memory.
        Assert.Equal("GET api/classes/{classId:long}", Assert.Single(counts.TopErrorRoutes).Route);
    }

    [Fact]
    public async Task ExceptionThatEscapes_CountsAsServerErrorAndStillThrows()
    {
        var middleware = new RequestHealthMiddleware(_ => throw new InvalidOperationException("boom"), _state);

        await Assert.ThrowsAsync<InvalidOperationException>(() => middleware.InvokeAsync(Context("/api/reports")));

        Assert.Equal(1, _state.ReadRequests(DateTimeOffset.UtcNow).ServerErrors);
    }

    [Fact]
    public async Task RefusedRequest_CountsAsRateLimited()
    {
        var middleware = new RequestHealthMiddleware(c =>
        {
            c.Response.StatusCode = StatusCodes.Status429TooManyRequests;
            return Task.CompletedTask;
        }, _state);

        await middleware.InvokeAsync(Context("/api/auth/login"));

        Assert.Equal(1, _state.ReadRequests(DateTimeOffset.UtcNow).RateLimited);
    }

    [Theory]
    [InlineData("/health/ready")]
    [InlineData("/hubs/notifications")]
    [InlineData("/assets/index.js")]
    [InlineData("/apiary")]
    public async Task NonApiRequest_IsNotCounted(string path)
    {
        var middleware = new RequestHealthMiddleware(_ => Task.CompletedTask, _state);

        await middleware.InvokeAsync(Context(path));

        Assert.Equal(0, _state.ReadRequests(DateTimeOffset.UtcNow).Total);
    }

    [Fact]
    public async Task ClientThatHungUp_IsNotCounted()
    {
        using var aborted = new CancellationTokenSource();
        var context = Context("/api/materials/download");
        context.RequestAborted = aborted.Token;
        var middleware = new RequestHealthMiddleware(async _ =>
        {
            await aborted.CancelAsync();
        }, _state);

        await middleware.InvokeAsync(context);

        Assert.Equal(0, _state.ReadRequests(DateTimeOffset.UtcNow).Total);
    }

    private static DefaultHttpContext Context(string path, string? template = null)
    {
        var context = new DefaultHttpContext();
        context.Request.Method = HttpMethods.Get;
        context.Request.Path = path;
        if (template is not null)
            context.SetEndpoint(new RouteEndpoint(_ => Task.CompletedTask, RoutePatternFactory.Parse(template), 0,
                EndpointMetadataCollection.Empty, "test"));
        return context;
    }
}
