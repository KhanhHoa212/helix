using System.Threading.RateLimiting;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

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
        var permitLimit = configuration.GetValue("RateLimiting:Auth:PermitLimit", 60);
        var windowSeconds = configuration.GetValue("RateLimiting:Auth:WindowSeconds", 60);
        var segmentsPerWindow = configuration.GetValue("RateLimiting:Auth:SegmentsPerWindow", 3);

        var recoveryPermitLimit = configuration.GetValue("RateLimiting:AuthRecovery:PermitLimit", 10);
        var recoveryWindowSeconds = configuration.GetValue("RateLimiting:AuthRecovery:WindowSeconds", 60);
        var recoverySegmentsPerWindow = configuration.GetValue("RateLimiting:AuthRecovery:SegmentsPerWindow", 3);

        var sessionPermitLimit = configuration.GetValue("RateLimiting:AuthSession:PermitLimit", 300);
        var sessionWindowSeconds = configuration.GetValue("RateLimiting:AuthSession:WindowSeconds", 60);
        var sessionSegmentsPerWindow = configuration.GetValue("RateLimiting:AuthSession:SegmentsPerWindow", 3);

        var aiPermitLimit = configuration.GetValue("RateLimiting:AiGeneration:PermitLimit", 15);
        var aiWindowSeconds = configuration.GetValue("RateLimiting:AiGeneration:WindowSeconds", 60);
        var aiSegmentsPerWindow = configuration.GetValue("RateLimiting:AiGeneration:SegmentsPerWindow", 3);

        var submitPermitLimit = configuration.GetValue("RateLimiting:SubmissionSubmit:PermitLimit", 10);
        var submitWindowSeconds = configuration.GetValue("RateLimiting:SubmissionSubmit:WindowSeconds", 60);
        var submitSegmentsPerWindow = configuration.GetValue("RateLimiting:SubmissionSubmit:SegmentsPerWindow", 3);

        var importFilePermitLimit = configuration.GetValue("RateLimiting:ImportFile:PermitLimit", 20);
        var importFileWindowSeconds = configuration.GetValue("RateLimiting:ImportFile:WindowSeconds", 60);
        var importFileSegmentsPerWindow = configuration.GetValue("RateLimiting:ImportFile:SegmentsPerWindow", 3);

        var importWritePermitLimit = configuration.GetValue("RateLimiting:ImportWrite:PermitLimit", 10);
        var importWriteWindowSeconds = configuration.GetValue("RateLimiting:ImportWrite:WindowSeconds", 60);
        var importWriteSegmentsPerWindow = configuration.GetValue("RateLimiting:ImportWrite:SegmentsPerWindow", 3);

        var ttsPermitLimit = configuration.GetValue("RateLimiting:TextToSpeech:PermitLimit", 600);
        var ttsWindowSeconds = configuration.GetValue("RateLimiting:TextToSpeech:WindowSeconds", 60);
        var ttsSegmentsPerWindow = configuration.GetValue("RateLimiting:TextToSpeech:SegmentsPerWindow", 3);

        // A hands-free call cannot exceed ~10 turns a minute; 300 a day is ~20 full calls plus drills.
        var speakingPerMinute = configuration.GetValue("RateLimiting:AiSpeaking:PermitLimit", 20);
        var speakingPerDay = configuration.GetValue("RateLimiting:AiSpeaking:DailyLimit", 300);

        // One chat turn is one Gemini call: 10 a minute is a fast typist, 200 a day is about ten full conversations.
        var assistantPerMinute = configuration.GetValue("RateLimiting:AiAssistant:PermitLimit", 10);
        var assistantPerDay = configuration.GetValue("RateLimiting:AiAssistant:DailyLimit", 200);

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.OnRejected = HandleOnRejected;
            options.AddPolicy(RateLimitingPolicies.PondWrite, context =>
                CreatePondPartition(context));

            options.AddPolicy(RateLimitingPolicies.Auth, httpContext =>
                CreateAuthPartition(httpContext, permitLimit, windowSeconds, segmentsPerWindow));

            options.AddPolicy(RateLimitingPolicies.AuthRecovery, httpContext =>
                CreateAuthPartition(httpContext, recoveryPermitLimit, recoveryWindowSeconds, recoverySegmentsPerWindow));

            options.AddPolicy(RateLimitingPolicies.AuthSession, httpContext =>
                CreateSessionPartition(httpContext, sessionPermitLimit, sessionWindowSeconds, sessionSegmentsPerWindow));

            options.AddPolicy(RateLimitingPolicies.AiGeneration, httpContext =>
                CreateAiGenerationPartition(httpContext, aiPermitLimit, aiWindowSeconds, aiSegmentsPerWindow));

            options.AddPolicy(RateLimitingPolicies.SubmissionSubmit, httpContext =>
                CreateSubmissionSubmitPartition(httpContext, submitPermitLimit, submitWindowSeconds, submitSegmentsPerWindow));

            options.AddPolicy(RateLimitingPolicies.ImportFile, httpContext =>
                CreateUserPartition(httpContext, "import_file", importFilePermitLimit, importFileWindowSeconds, importFileSegmentsPerWindow));

            options.AddPolicy(RateLimitingPolicies.ImportWrite, httpContext =>
                CreateUserPartition(httpContext, "import_write", importWritePermitLimit, importWriteWindowSeconds, importWriteSegmentsPerWindow));

            options.AddPolicy(RateLimitingPolicies.TextToSpeech, httpContext =>
                CreateSlidingWindowPartition(
                    "tts_ip:" + ResolveClientIp(httpContext), ttsPermitLimit, ttsWindowSeconds, ttsSegmentsPerWindow));

            options.AddPolicy(RateLimitingPolicies.AiSpeaking, httpContext =>
                CreateAiSpeakingPartition(httpContext, speakingPerMinute, speakingPerDay));

            options.AddPolicy(RateLimitingPolicies.AiAssistant, httpContext =>
                CreateAiAssistantPartition(httpContext, assistantPerMinute, assistantPerDay));
        });

        return services;
    }

    public static RateLimitPartition<string> CreatePondPartition(HttpContext context)
    {
        var studentId = context.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        var key = studentId is not null ? "pond_user:" + studentId : "pond_ip:" + ResolveClientIp(context);
        return CreateSlidingWindowPartition(key, 120, 60, 3);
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
        // Partition by client IP only. The refresh cookie is not authenticated when the limiter
        // runs, so keying on it would let a client mint a new limiter per random cookie (unbounded
        // partitions, memory DoS). The IP is bounded and resolved through trusted proxies.
        // Refresh happens about every 10 minutes per tab, so the default quota (300/min) leaves
        // room for a whole school behind one NAT address.
        return CreateSlidingWindowPartition(
            "session_ip:" + ResolveClientIp(httpContext), permitLimit, windowSeconds, segmentsPerWindow);
    }

    public static RateLimitPartition<string> CreateAiGenerationPartition(
        HttpContext httpContext,
        int permitLimit,
        int windowSeconds,
        int segmentsPerWindow)
    {
        var userId = httpContext.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
            ?? httpContext.User.FindFirst("sub")?.Value;
        var partitionKey = !string.IsNullOrWhiteSpace(userId)
            ? "user:" + userId
            : "ip:" + ResolveClientIp(httpContext);

        return CreateSlidingWindowPartition(partitionKey, permitLimit, windowSeconds, segmentsPerWindow);
    }

    public static RateLimitPartition<string> CreateSubmissionSubmitPartition(
        HttpContext httpContext,
        int permitLimit,
        int windowSeconds,
        int segmentsPerWindow)
    {
        var userId = httpContext.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
            ?? httpContext.User.FindFirst("sub")?.Value;
        var partitionKey = !string.IsNullOrWhiteSpace(userId)
            ? "submit_user:" + userId
            : "submit_ip:" + ResolveClientIp(httpContext);

        return CreateSlidingWindowPartition(partitionKey, permitLimit, windowSeconds, segmentsPerWindow);
    }

    /// <summary>
    /// Per-user budget for authenticated endpoints. Runs after authentication, so the user id is the
    /// validated JWT subject; the IP fallback only applies to a request that reaches the limiter
    /// unauthenticated (it is then rejected by authorization anyway).
    /// </summary>
    public static RateLimitPartition<string> CreateUserPartition(
        HttpContext httpContext,
        string prefix,
        int permitLimit,
        int windowSeconds,
        int segmentsPerWindow)
    {
        var userId = httpContext.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
            ?? httpContext.User.FindFirst("sub")?.Value;
        var partitionKey = !string.IsNullOrWhiteSpace(userId)
            ? $"{prefix}_user:{userId}"
            : $"{prefix}_ip:{ResolveClientIp(httpContext)}";

        return CreateSlidingWindowPartition(partitionKey, permitLimit, windowSeconds, segmentsPerWindow);
    }

    /// <summary>
    /// Per student: a sliding per-minute limit chained with a 24-hour budget. In memory like every
    /// other policy (one API instance), so a restart starts a fresh day; that only ever errs on the
    /// generous side.
    /// </summary>
    public static RateLimitPartition<string> CreateAiSpeakingPartition(
        HttpContext httpContext,
        int perMinute,
        int perDay) => CreateUserBudgetPartition(httpContext, "ai_speaking", perMinute, perDay);

    /// <summary>The class creation assistant: the same per-minute plus per-day shape, in its own partitions.</summary>
    public static RateLimitPartition<string> CreateAiAssistantPartition(
        HttpContext httpContext,
        int perMinute,
        int perDay) => CreateUserBudgetPartition(httpContext, "ai_assistant", perMinute, perDay);

    private static RateLimitPartition<string> CreateUserBudgetPartition(
        HttpContext httpContext,
        string prefix,
        int perMinute,
        int perDay)
    {
        var userId = httpContext.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
            ?? httpContext.User.FindFirst("sub")?.Value;
        var partitionKey = !string.IsNullOrWhiteSpace(userId)
            ? prefix + "_user:" + userId
            : prefix + "_ip:" + ResolveClientIp(httpContext);

        return RateLimitPartition.Get(partitionKey, _ => RateLimiter.CreateChained(
            new SlidingWindowRateLimiter(new SlidingWindowRateLimiterOptions
            {
                PermitLimit = Math.Max(1, perMinute),
                Window = TimeSpan.FromMinutes(1),
                SegmentsPerWindow = 3,
                QueueLimit = 0
            }),
            new FixedWindowRateLimiter(new FixedWindowRateLimiterOptions
            {
                PermitLimit = Math.Max(1, perDay),
                Window = TimeSpan.FromDays(1),
                QueueLimit = 0
            })));
    }

    private static string ResolveClientIp(HttpContext httpContext) =>
        // Forwarded headers are already resolved by UseForwardedHeaders (trusted proxies only);
        // the raw X-Forwarded-For header is client-controlled and must never pick the bucket.
        httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown_client";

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

        // Make 429s observable so quotas can be tuned after go-live (e.g. a school NAT hitting
        // the sign-in limit). Path and policy only: no query string (it may carry a link token)
        // and no client IP (personal data).
        var policy = context.HttpContext.GetEndpoint()?.Metadata
            .GetMetadata<EnableRateLimitingAttribute>()?.PolicyName ?? "global";
        context.HttpContext.RequestServices?.GetService<ILoggerFactory>()?
            .CreateLogger("Helix.RateLimiting")
            .LogWarning("Rate limit {Policy} rejected {Method} {Path} with 429.",
                policy, context.HttpContext.Request.Method, context.HttpContext.Request.Path.Value);

        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
        {
            context.HttpContext.Response.Headers.RetryAfter = ((int)retryAfter.TotalSeconds).ToString();
        }

        var response = new
        {
            success = false,
            message = policy == RateLimitingPolicies.AiSpeaking
                ? "Bạn đã gửi quá nhiều lượt luyện nói. Nghỉ một chút rồi thử lại nhé."
                : policy == RateLimitingPolicies.AiAssistant
                    ? "Bạn đã gửi quá nhiều yêu cầu cho trợ lý. Nghỉ một chút rồi thử lại nhé."
                    : "Too many requests. Please try again later.",
            errors = (IDictionary<string, string[]>?)null
        };

        await context.HttpContext.Response.WriteAsJsonAsync(response, cancellationToken);
    }
}
