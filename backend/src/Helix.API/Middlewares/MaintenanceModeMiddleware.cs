using System.Globalization;
using System.Text;
using Helix.API.Extensions;

namespace Helix.API.Middlewares;

/// <summary>
/// While maintenance is on, answers every request except <c>/health/*</c> with 503: the JSON error
/// envelope for <c>/api</c> and <c>/hubs</c>, the standalone maintenance page for everything else.
/// </summary>
public sealed class MaintenanceModeMiddleware(
    RequestDelegate next,
    MaintenanceSettings settings,
    string pageHtml,
    TimeProvider timeProvider)
{
    public const string Code = "MAINTENANCE";
    public const string Message = "HELIX is under maintenance. Please try again later.";

    public async Task InvokeAsync(HttpContext context)
    {
        var path = context.Request.Path;
        if (path.StartsWithSegments("/health", StringComparison.OrdinalIgnoreCase))
        {
            await next(context);
            return;
        }

        var response = context.Response;
        response.StatusCode = StatusCodes.Status503ServiceUnavailable;
        response.Headers.CacheControl = "no-store";
        response.Headers.RetryAfter = settings.RetryAfterSeconds(timeProvider.GetUtcNow()).ToString(CultureInfo.InvariantCulture);
        response.Headers.XContentTypeOptions = "nosniff";

        if (path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase)
            || path.StartsWithSegments("/hubs", StringComparison.OrdinalIgnoreCase))
        {
            await response.WriteAsJsonAsync(new MappedException(StatusCodes.Status503ServiceUnavailable, Message, null, Code, null).ToBody());
            return;
        }

        response.ContentType = "text/html; charset=utf-8";
        if (HttpMethods.IsHead(context.Request.Method)) return;
        await response.WriteAsync(pageHtml, Encoding.UTF8);
    }
}
