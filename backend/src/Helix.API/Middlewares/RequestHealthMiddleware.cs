using System.Diagnostics;
using Helix.Infrastructure.Services;
using Microsoft.AspNetCore.Routing;

namespace Helix.API.Middlewares;

/// <summary>
/// Counts every finished <c>/api</c> request (status and duration) for the admin monitoring page.
/// Sits outside <see cref="ExceptionHandlingMiddleware"/> so it sees the 500 that middleware writes, and outside the
/// rate limiter so refused requests show up as 429. Only the route template is kept, never the path or query,
/// so no id or e-mail address ends up in memory.
/// </summary>
public sealed class RequestHealthMiddleware(RequestDelegate next, ServerRuntimeState state)
{
    public async Task InvokeAsync(HttpContext context)
    {
        if (!context.Request.Path.StartsWithSegments("/api"))
        {
            await next(context);
            return;
        }

        var started = Stopwatch.GetTimestamp();
        var threw = false;
        try
        {
            await next(context);
        }
        catch
        {
            threw = true;
            throw;
        }
        finally
        {
            // A client that hung up is not a server fault; its status code means nothing.
            if (!context.RequestAborted.IsCancellationRequested)
            {
                var status = threw ? StatusCodes.Status500InternalServerError : context.Response.StatusCode;
                state.RecordRequest(RouteOf(context), status, Stopwatch.GetElapsedTime(started), DateTimeOffset.UtcNow,
                    IsStreamed(context.Response.ContentType));
            }
        }
    }

    /// <summary>The AI chat answers are streamed as NDJSON while the model writes; server-sent events likewise.</summary>
    private static bool IsStreamed(string? contentType) =>
        contentType is not null
        && (contentType.StartsWith("application/x-ndjson", StringComparison.OrdinalIgnoreCase)
            || contentType.StartsWith("text/event-stream", StringComparison.OrdinalIgnoreCase));

    private static string? RouteOf(HttpContext context) =>
        context.GetEndpoint() is RouteEndpoint { RoutePattern.RawText: { } template }
            ? $"{context.Request.Method} {template.TrimStart('/')}"
            : null;
}
