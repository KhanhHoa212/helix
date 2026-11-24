using System.IO;
using System.Net;
using System.Text.Json;
using System.Threading.RateLimiting;
using Helix.API.Extensions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Xunit;

namespace Helix.UnitTests.API;

public class RateLimitingExtensionsTests
{
    private static IConfiguration CreateConfiguration(
        int permitLimit = 10,
        int windowSeconds = 60,
        int segmentsPerWindow = 3)
    {
        var inMemory = new Dictionary<string, string?>
        {
            ["RateLimiting:Auth:PermitLimit"] = permitLimit.ToString(),
            ["RateLimiting:Auth:WindowSeconds"] = windowSeconds.ToString(),
            ["RateLimiting:Auth:SegmentsPerWindow"] = segmentsPerWindow.ToString()
        };

        return new ConfigurationBuilder()
            .AddInMemoryCollection(inMemory)
            .Build();
    }

    [Fact]
    public void AddRateLimitingPolicy_RegistersOptionsWithStatus429()
    {
        // Arrange
        var services = new ServiceCollection();
        var configuration = CreateConfiguration();

        // Act
        services.AddRateLimitingPolicy(configuration);
        var provider = services.BuildServiceProvider();
        var options = provider.GetRequiredService<IOptions<RateLimiterOptions>>().Value;

        // Assert
        Assert.NotNull(options);
        Assert.Equal(StatusCodes.Status429TooManyRequests, options.RejectionStatusCode);
        Assert.NotNull(options.OnRejected);
    }

    [Fact]
    public void CreateAiSpeakingPartition_KeysOnStudentAndEnforcesTheDailyCap()
    {
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse("10.0.0.1"); // a school NAT: never the key
        context.User = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity(
            [new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.NameIdentifier, "42")], "TestAuth"));

        // 10 a minute, 3 a day: the daily budget runs out first.
        var partition = RateLimitingExtensions.CreateAiSpeakingPartition(context, perMinute: 10, perDay: 3);
        using var limiter = partition.Factory(partition.PartitionKey);

        Assert.Equal("ai_speaking_user:42", partition.PartitionKey);
        Assert.All(Enumerable.Range(0, 3), _ => Assert.True(limiter.AttemptAcquire().IsAcquired));
        Assert.False(limiter.AttemptAcquire().IsAcquired);
    }

    [Fact]
    public void CreateAuthPartition_PartitionsByClientRemoteIpAddress()
    {
        // Arrange
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse("192.168.1.50");

        // Act
        var partition = RateLimitingExtensions.CreateAuthPartition(context, 10, 60, 3);

        // Assert
        Assert.Equal("192.168.1.50", partition.PartitionKey);
        Assert.NotNull(partition.Factory);
        var limiter = partition.Factory("192.168.1.50");
        Assert.NotNull(limiter);
    }

    [Fact]
    public void CreateAuthPartition_WhenRemoteIpNull_IgnoresSpoofableForwardedForHeader()
    {
        // Arrange - forwarded headers are resolved by UseForwardedHeaders (trusted proxies only);
        // a raw client-supplied X-Forwarded-For must never choose the rate-limit bucket.
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = null;
        context.Request.Headers["X-Forwarded-For"] = "203.0.113.195";

        // Act
        var partition = RateLimitingExtensions.CreateAuthPartition(context, 10, 60, 3);

        // Assert
        Assert.Equal("unknown_client", partition.PartitionKey);
        Assert.NotNull(partition.Factory);
        var limiter = partition.Factory("unknown_client");
        Assert.NotNull(limiter);
    }

    [Fact]
    public void CreateAuthPartition_WhenBothIpAndHeaderNull_FallsBackToUnknownClient()
    {
        // Arrange
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = null;

        // Act
        var partition = RateLimitingExtensions.CreateAuthPartition(context, 10, 60, 3);

        // Assert
        Assert.Equal("unknown_client", partition.PartitionKey);
    }

    [Fact]
    public void CreateSessionPartition_PartitionsByClientIp()
    {
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse("10.20.30.40");

        var partition = RateLimitingExtensions.CreateSessionPartition(context, 300, 60, 3);

        Assert.Equal("session_ip:10.20.30.40", partition.PartitionKey);
    }

    [Fact]
    public void CreateSessionPartition_RandomCookiesFromOneClient_ShareOnePartition()
    {
        // The cookie is unauthenticated when the limiter runs: varying it must not create new
        // limiters (unbounded partitions would let a client exhaust memory).
        var keys = Enumerable.Range(0, 50).Select(i =>
        {
            var context = new DefaultHttpContext();
            context.Connection.RemoteIpAddress = IPAddress.Parse("192.168.1.50");
            context.Request.Headers.Cookie = $"refreshToken=random-{i}";
            return RateLimitingExtensions.CreateSessionPartition(context, 300, 60, 3).PartitionKey;
        }).Distinct().ToList();

        Assert.Equal(["session_ip:192.168.1.50"], keys);
    }

    [Fact]
    public void CreateAiGenerationPartition_WithAuthenticatedUser_PartitionsByUserId()
    {
        // Arrange
        var context = new DefaultHttpContext();
        var claims = new[]
        {
            new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.NameIdentifier, "42")
        };
        context.User = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity(claims, "TestAuth"));
        context.Connection.RemoteIpAddress = IPAddress.Parse("192.168.1.100");

        // Act
        var partition = RateLimitingExtensions.CreateAiGenerationPartition(context, 15, 60, 3);

        // Assert — User ID must be used so different mentors on the same NAT don't share quota
        Assert.Equal("user:42", partition.PartitionKey);
    }

    [Fact]
    public void CreateAiGenerationPartition_WhenUnauthenticated_FallsBackToClientIp()
    {
        // Arrange
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse("192.168.1.100");

        // Act
        var partition = RateLimitingExtensions.CreateAiGenerationPartition(context, 15, 60, 3);

        // Assert
        Assert.Equal("ip:192.168.1.100", partition.PartitionKey);
    }

    [Fact]
    public void CreateSubmissionSubmitPartition_WithAuthenticatedUser_PartitionsByUserId()
    {
        // Arrange
        var context = new DefaultHttpContext();
        var claims = new[]
        {
            new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.NameIdentifier, "99")
        };
        context.User = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity(claims, "TestAuth"));
        context.Connection.RemoteIpAddress = IPAddress.Parse("10.0.0.5");

        // Act
        var partition = RateLimitingExtensions.CreateSubmissionSubmitPartition(context, 10, 60, 3);

        // Assert — Student submissions partitioned by user
        Assert.Equal("submit_user:99", partition.PartitionKey);
    }

    [Fact]
    public void CreateSubmissionSubmitPartition_WhenUnauthenticated_FallsBackToClientIp()
    {
        // Arrange
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse("10.0.0.5");

        // Act
        var partition = RateLimitingExtensions.CreateSubmissionSubmitPartition(context, 10, 60, 3);

        // Assert
        Assert.Equal("submit_ip:10.0.0.5", partition.PartitionKey);
    }

    [Fact]
    public async Task HandleOnRejected_LogsPathAndPolicy_WithoutQueryStringOrIp()
    {
        // 429s must be observable to tune quotas, without logging link tokens or client IPs.
        var logs = new List<string>();
        var services = new ServiceCollection()
            .AddLogging(builder => builder.AddProvider(new ListLoggerProvider(logs)))
            .BuildServiceProvider();
        var context = new DefaultHttpContext { RequestServices = services };
        context.Response.Body = new MemoryStream();
        context.Request.Method = "POST";
        context.Request.Path = "/api/auth/reset-password";
        context.Request.QueryString = new QueryString("?token=secret-link-token");
        context.Connection.RemoteIpAddress = IPAddress.Parse("203.0.113.9");

        await RateLimitingExtensions.HandleOnRejected(
            new OnRejectedContext { HttpContext = context, Lease = new MockRateLimitLease() }, CancellationToken.None);

        var line = Assert.Single(logs);
        Assert.Contains("/api/auth/reset-password", line);
        Assert.Contains("429", line);
        Assert.DoesNotContain("secret-link-token", line);
        Assert.DoesNotContain("203.0.113.9", line);
    }

    private sealed class ListLoggerProvider(List<string> lines) : Microsoft.Extensions.Logging.ILoggerProvider
    {
        public Microsoft.Extensions.Logging.ILogger CreateLogger(string categoryName) => new ListLogger(lines);
        public void Dispose() { }

        private sealed class ListLogger(List<string> lines) : Microsoft.Extensions.Logging.ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
            public bool IsEnabled(Microsoft.Extensions.Logging.LogLevel logLevel) => true;
            public void Log<TState>(Microsoft.Extensions.Logging.LogLevel logLevel, Microsoft.Extensions.Logging.EventId eventId,
                TState state, Exception? exception, Func<TState, Exception?, string> formatter) => lines.Add(formatter(state, exception));
        }
    }

    [Fact]
    public async Task HandleOnRejected_WritesStandardHelixErrorEnvelope()
    {
        // Arrange
        var context = new DefaultHttpContext();
        var responseBody = new MemoryStream();
        context.Response.Body = responseBody;

        var onRejectedContext = new OnRejectedContext
        {
            HttpContext = context,
            Lease = new MockRateLimitLease()
        };

        // Act
        await RateLimitingExtensions.HandleOnRejected(onRejectedContext, CancellationToken.None);

        // Assert
        responseBody.Seek(0, SeekOrigin.Begin);
        using var doc = await JsonDocument.ParseAsync(responseBody);
        var root = doc.RootElement;

        Assert.StartsWith("application/json", context.Response.ContentType);
        Assert.False(root.GetProperty("success").GetBoolean());
        Assert.Contains("Too many requests", root.GetProperty("message").GetString());
    }

    [Fact]
    public async Task SlidingWindowLimiter_AllowsUpToPermitLimit_ThenRejects()
    {
        // Arrange
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse("10.0.0.1");

        // Limit = 3 requests per 10 seconds
        var partition = RateLimitingExtensions.CreateAuthPartition(context, permitLimit: 3, windowSeconds: 10, segmentsPerWindow: 2);
        var limiter = partition.Factory(partition.PartitionKey);

        // Act & Assert
        // Requests 1, 2, 3 should be acquired
        using var lease1 = limiter.AttemptAcquire(1);
        Assert.True(lease1.IsAcquired);

        using var lease2 = limiter.AttemptAcquire(1);
        Assert.True(lease2.IsAcquired);

        using var lease3 = limiter.AttemptAcquire(1);
        Assert.True(lease3.IsAcquired);

        // Request 4 should be rejected (exceeded permit limit)
        using var lease4 = limiter.AttemptAcquire(1);
        Assert.False(lease4.IsAcquired);
    }

    private class MockRateLimitLease : RateLimitLease
    {
        public override bool IsAcquired => false;
        public override IEnumerable<string> MetadataNames => Enumerable.Empty<string>();

        public override bool TryGetMetadata(string metadataName, out object? metadata)
        {
            metadata = null;
            return false;
        }
    }
}
