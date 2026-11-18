using System.Net;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Auth.Commands.GoogleLogin;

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

            if (ex is ConflictException conflict)
            {
                // Code identifies which specific conflict reason occurred (revision conflict, block
                // changed, time expired, etc.) — without it every conflict logs identically and the
                // reason has to be re-derived from context.
                _logger.LogWarning(
                    "Request rejected by {ExceptionType} ({Code}): {Message}",
                    ex.GetType().Name,
                    conflict.Code,
                    ex.Message);
            }
            else if (ex is ValidationException or NotFoundException or UnauthorizedAccessException
                or ForbiddenAccessException or AiQuotaExceededException)
            {
                _logger.LogWarning(
                    "Request rejected by {ExceptionType}: {Message}",
                    ex.GetType().Name,
                    ex.Message);
            }
            else
            {
                _logger.LogError(ex, "An unexpected exception occurred.");
            }

            await HandleExceptionAsync(context, ex);
        }
    }

    private static async Task HandleExceptionAsync(HttpContext context, Exception exception)
    {
        context.Response.ContentType = "application/json";

        var (statusCode, message, errors) = exception switch
        {
            ValidationException validationEx => (
                HttpStatusCode.BadRequest,
                "Validation failed.",
                validationEx.Errors),
            NotFoundException => (
                HttpStatusCode.NotFound,
                exception.Message,
                (IDictionary<string, string[]>?)null),
            UnauthorizedAccessException => (
                HttpStatusCode.Unauthorized,
                exception.Message,
                (IDictionary<string, string[]>?)null),
            ForbiddenAccessException => (
                HttpStatusCode.Forbidden,
                exception.Message,
                (IDictionary<string, string[]>?)null),
            AiQuotaExceededException => (
                HttpStatusCode.TooManyRequests,
                exception.Message,
                (IDictionary<string, string[]>?)null),
            ConflictException => (
                HttpStatusCode.Conflict,
                exception.Message,
                (IDictionary<string, string[]>?)null),
            ServiceUnavailableException => (
                HttpStatusCode.ServiceUnavailable,
                exception.Message,
                (IDictionary<string, string[]>?)null),
            _ => (
                HttpStatusCode.InternalServerError,
                "An unexpected error occurred.",
                (IDictionary<string, string[]>?)null)
        };

        context.Response.StatusCode = (int)statusCode;

        var response = new
        {
            success = false,
            message,
            errors,
            code = exception switch
            {
                UnauthorizedAccessException when exception.Message == "Invalid email or password." => "AUTH_INVALID_CREDENTIALS",
                UnauthorizedAccessException when exception.Message == GoogleLoginCommandHandler.SignInUnavailableMessage => "AUTH_GOOGLE_SIGN_IN_UNAVAILABLE",
                ConflictException conflict => conflict.Code,
                ServiceUnavailableException unavailable => unavailable.Code,
                AiQuotaExceededException quota => quota.Code,
                NotFoundException missing => missing.Code,
                ForbiddenAccessException forbidden => forbidden.Code,
                _ => null
            },
            validationIssues = (exception as ValidationException)?.Issues
        };

        var json = JsonSerializer.Serialize(response, new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase
        });

        await context.Response.WriteAsync(json);
    }
}
