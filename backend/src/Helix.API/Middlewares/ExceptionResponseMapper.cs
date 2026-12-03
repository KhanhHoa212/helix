using System.Net;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Auth.Commands.GoogleLogin;
using Npgsql;

namespace Helix.API.Middlewares;

/// <summary>What the client is told about a failed request: the HTTP status and the error envelope fields.</summary>
public sealed record MappedException(
    int Status,
    string Message,
    IDictionary<string, string[]>? Errors,
    string? Code,
    object? ValidationIssues)
{
    /// <summary>The standard error envelope: { success, message, errors, code, validationIssues }.</summary>
    public object ToBody() => new { success = false, message = Message, errors = Errors, code = Code, validationIssues = ValidationIssues };
}

/// <summary>
/// One place that turns an exception into a status, message and code, shared by <see cref="ExceptionHandlingMiddleware"/>
/// and by endpoints that stream (which can only report a late failure as a line in the body).
/// </summary>
public static class ExceptionResponseMapper
{
    public static MappedException Map(Exception exception)
    {
        var databaseBusy = IsTransientDatabaseSaturation(exception);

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
            _ when databaseBusy => (
                HttpStatusCode.ServiceUnavailable,
                "The service is temporarily busy. Please try again in a moment.",
                (IDictionary<string, string[]>?)null),
            _ => (
                HttpStatusCode.InternalServerError,
                "An unexpected error occurred.",
                (IDictionary<string, string[]>?)null)
        };

        var code = exception switch
        {
            UnauthorizedAccessException when exception.Message == "Invalid email or password." => "AUTH_INVALID_CREDENTIALS",
            UnauthorizedAccessException when exception.Message == GoogleLoginCommandHandler.SignInUnavailableMessage => "AUTH_GOOGLE_SIGN_IN_UNAVAILABLE",
            ConflictException conflict => conflict.Code,
            ServiceUnavailableException unavailable => unavailable.Code,
            AiQuotaExceededException quota => quota.Code,
            NotFoundException missing => missing.Code,
            ForbiddenAccessException forbidden => forbidden.Code,
            _ when databaseBusy => "DATABASE_BUSY",
            _ => null
        };

        return new MappedException((int)statusCode, message, errors, code, (exception as ValidationException)?.Issues);
    }

    /// <summary>Expected rejections log as warnings, anything else as an error.</summary>
    public static void Log(ILogger logger, Exception ex, PathString path)
    {
        if (ex is ConflictException conflict)
        {
            // Code identifies which specific conflict reason occurred (revision conflict, block
            // changed, time expired, etc.) — without it every conflict logs identically and the
            // reason has to be re-derived from context.
            logger.LogWarning(
                "Request rejected by {ExceptionType} ({Code}): {Message}",
                ex.GetType().Name,
                conflict.Code,
                ex.Message);
        }
        else if (ex is ValidationException or NotFoundException or UnauthorizedAccessException
            or ForbiddenAccessException or AiQuotaExceededException)
        {
            logger.LogWarning(
                "Request rejected by {ExceptionType}: {Message}",
                ex.GetType().Name,
                ex.Message);
        }
        else if (IsTransientDatabaseSaturation(ex))
        {
            logger.LogWarning(ex, "Database connection saturation on {Path}.", path);
        }
        else
        {
            logger.LogError(ex, "An unexpected exception occurred.");
        }
    }

    public static bool IsTransientDatabaseSaturation(Exception exception)
    {
        var current = exception;
        for (var depth = 0; current is not null && depth < 16; depth++, current = current.InnerException)
        {
            if (current is PostgresException pg)
            {
                if (pg.SqlState is "53300" or "53400")
                    return true;
                if (pg.SqlState == "XX000"
                    && (pg.MessageText.Contains("EMAXCONNSESSION", StringComparison.OrdinalIgnoreCase)
                        || pg.MessageText.Contains("max clients reached", StringComparison.OrdinalIgnoreCase)
                        || pg.MessageText.Contains("connection pool", StringComparison.OrdinalIgnoreCase)))
                    return true;
            }
            else if (current is NpgsqlException npg
                && (npg.IsTransient
                    || npg.InnerException is TimeoutException
                    || npg.Message.Contains("connection pool", StringComparison.OrdinalIgnoreCase)))
            {
                return true;
            }
        }

        return false;
    }
}
