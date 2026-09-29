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

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.OnRejected = HandleOnRejected;

            options.AddPolicy(RateLimitingPolicies.Auth, httpContext =>
                CreateAuthPartition(httpContext, permitLimit, windowSeconds, segmentsPerWindow));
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
        var clientIp = httpContext.Connection.RemoteIpAddress?.ToString()
            ?? httpContext.Request.Headers["X-Forwarded-For"].FirstOrDefault()
            ?? "unknown_client";

        return RateLimitPartition.GetSlidingWindowLimiter(
            partitionKey: clientIp,
            factory: _ => new SlidingWindowRateLimiterOptions
            {
                PermitLimit = permitLimit,
                Window = TimeSpan.FromSeconds(windowSeconds),
                SegmentsPerWindow = segmentsPerWindow,
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                QueueLimit = 0 // Immediate rejection; zero queue memory consumption during flood
            });
    }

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
