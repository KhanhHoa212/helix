using System.Security.Cryptography;
using System.Text;
using System.Threading.RateLimiting;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Helix.API.Extensions;

/// <summary>
/// Configures in-memory IP rate limiting policies for public/sensitive API endpoints.
/// Executes at the ASP.NET Core middleware layer before authentication and controller dispatch,
/// protecting server CPU (BCrypt) and database connection pools from flood attacks.
/// </summary>
public static class RateLimitingExtensions
{
    public static IServiceCollection AddRateLimitingPolicy(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var permitLimit = configuration.GetValue("RateLimiting:Auth:PermitLimit", 10);
        var windowSeconds = configuration.GetValue("RateLimiting:Auth:WindowSeconds", 60);
        var segmentsPerWindow = configuration.GetValue("RateLimiting:Auth:SegmentsPerWindow", 3);

        var sessionPermitLimit = configuration.GetValue("RateLimiting:AuthSession:PermitLimit", 30);
        var sessionWindowSeconds = configuration.GetValue("RateLimiting:AuthSession:WindowSeconds", 60);
        var sessionSegmentsPerWindow = configuration.GetValue("RateLimiting:AuthSession:SegmentsPerWindow", 3);

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.OnRejected = HandleOnRejected;

            options.AddPolicy(RateLimitingPolicies.Auth, httpContext =>
                CreateAuthPartition(httpContext, permitLimit, windowSeconds, segmentsPerWindow));

            options.AddPolicy(RateLimitingPolicies.AuthSession, httpContext =>
                CreateSessionPartition(httpContext, sessionPermitLimit, sessionWindowSeconds, sessionSegmentsPerWindow));
        });

        return services;
    }

    public static RateLimitPartition<string> CreateAuthPartition(
        HttpContext httpContext,
        int permitLimit,
        int windowSeconds,
        int segmentsPerWindow)
    {
        // Partition key is the real client IP (resolved upstream by UseForwardedHeaders)
        return CreateSlidingWindowPartition(
            ResolveClientIp(httpContext), permitLimit, windowSeconds, segmentsPerWindow);
    }

    public static RateLimitPartition<string> CreateSessionPartition(
        HttpContext httpContext,
        int permitLimit,
        int windowSeconds,
        int segmentsPerWindow)
    {
        // Partition by a hash of the refresh cookie (never the raw token, so no live
        // credential is kept in limiter memory). Whole-school NAT IPs thus keep separate
        // quotas; cookie-less probes fall back to the client IP.
        var refreshCookie = httpContext.Request.Cookies["refreshToken"];
        var partitionKey = !string.IsNullOrWhiteSpace(refreshCookie)
            ? "session:" + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(refreshCookie)))[..32]
            : "ip:" + ResolveClientIp(httpContext);

        return CreateSlidingWindowPartition(partitionKey, permitLimit, windowSeconds, segmentsPerWindow);
    }

    private static string ResolveClientIp(HttpContext httpContext) =>
        httpContext.Connection.RemoteIpAddress?.ToString()
        ?? httpContext.Request.Headers["X-Forwarded-For"].FirstOrDefault()
        ?? "unknown_client";

    private static RateLimitPartition<string> CreateSlidingWindowPartition(
        string partitionKey,
        int permitLimit,
        int windowSeconds,
        int segmentsPerWindow) =>
        RateLimitPartition.GetSlidingWindowLimiter(
            partitionKey: partitionKey,
            factory: _ => new SlidingWindowRateLimiterOptions
            {
                PermitLimit = permitLimit,
                Window = TimeSpan.FromSeconds(windowSeconds),
                SegmentsPerWindow = segmentsPerWindow,
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                QueueLimit = 0 // Immediate rejection; zero queue memory consumption during flood
            });

    public static async ValueTask HandleOnRejected(OnRejectedContext context, CancellationToken cancellationToken)
    {
        context.HttpContext.Response.ContentType = "application/json";

        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
        {
            context.HttpContext.Response.Headers.RetryAfter = ((int)retryAfter.TotalSeconds).ToString();
        }

        var response = new
        {
            success = false,
            message = "Too many requests. Please try again later.",
            errors = (IDictionary<string, string[]>?)null
        };

        await context.HttpContext.Response.WriteAsJsonAsync(response, cancellationToken);
    }
}
