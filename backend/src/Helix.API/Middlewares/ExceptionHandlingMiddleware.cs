using System.Text.Json;

namespace Helix.API.Middlewares;

public class ExceptionHandlingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionHandlingMiddleware> _logger;

    public ExceptionHandlingMiddleware(RequestDelegate next, ILogger<ExceptionHandlingMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (Exception ex)
        {
            // Client went away (cancelled download, closed tab): nothing to
            // write back to, and logging it as an error would be pure noise.
            if (context.RequestAborted.IsCancellationRequested)
            {
                _logger.LogDebug("Request aborted by client: {Path}", context.Request.Path);
                return;
            }

            ExceptionResponseMapper.Log(_logger, ex, context.Request.Path);

            await HandleExceptionAsync(context, ex);
        }
    }

    private static async Task HandleExceptionAsync(HttpContext context, Exception exception)
    {
        context.Response.ContentType = "application/json";
        var mapped = ExceptionResponseMapper.Map(exception);
        context.Response.StatusCode = mapped.Status;

        var json = JsonSerializer.Serialize(mapped.ToBody(), new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase
        });

        await context.Response.WriteAsync(json);
    }
}
