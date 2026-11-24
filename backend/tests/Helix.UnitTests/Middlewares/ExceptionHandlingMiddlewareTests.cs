using System.Net;
using System.Text.Json;
using Helix.API.Middlewares;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Auth.Commands.GoogleLogin;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;

namespace Helix.UnitTests.Middlewares;

public class ExceptionHandlingMiddlewareTests
{
    [Fact]
    public async Task InvokeAsync_WhenConflictIsThrown_ReturnsConflictContract()
    {
        // Arrange
        var middleware = CreateMiddleware(new ConflictException("Resource changed."));
        var context = CreateContext();

        // Act
        await middleware.InvokeAsync(context);

        // Assert
        Assert.Equal((int)HttpStatusCode.Conflict, context.Response.StatusCode);
        using var response = await ReadResponseAsync(context);
        Assert.False(response.RootElement.GetProperty("success").GetBoolean());
        Assert.Equal("Resource changed.", response.RootElement.GetProperty("message").GetString());
    }

    [Fact]
    public async Task InvokeAsync_WhenUnexpectedExceptionIsThrown_HidesInternalMessage()
    {
        // Arrange
        var middleware = CreateMiddleware(new InvalidOperationException("database password leaked"));
        var context = CreateContext();

        // Act
        await middleware.InvokeAsync(context);

        // Assert
        Assert.Equal((int)HttpStatusCode.InternalServerError, context.Response.StatusCode);
        using var response = await ReadResponseAsync(context);
        Assert.Equal("An unexpected error occurred.", response.RootElement.GetProperty("message").GetString());
        Assert.DoesNotContain("password", response.RootElement.GetRawText(), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task InvokeAsync_WhenCodedConflictIsThrown_PreservesLegacyAndMachineReadableCode()
    {
        var middleware = CreateMiddleware(new ConflictException("Question changed.", "QUESTION_CHANGED"));
        var context = CreateContext();
        await middleware.InvokeAsync(context);
        using var response = await ReadResponseAsync(context);
        Assert.Equal(409, context.Response.StatusCode);
        Assert.Equal("QUESTION_CHANGED", response.RootElement.GetProperty("code").GetString());
        Assert.Equal("Question changed.", response.RootElement.GetProperty("message").GetString());
    }

    [Fact]
    public async Task InvokeAsync_WhenUpstreamIsUnavailable_Returns503WithCode()
    {
        var middleware = CreateMiddleware(new ServiceUnavailableException(
            "Google sign-in is temporarily unavailable. Please try again in a moment.", "AUTH_GOOGLE_UNAVAILABLE",
            new HttpRequestException("connection reset")));
        var context = CreateContext();
        await middleware.InvokeAsync(context);
        using var response = await ReadResponseAsync(context);
        Assert.Equal(503, context.Response.StatusCode);
        Assert.Equal("AUTH_GOOGLE_UNAVAILABLE", response.RootElement.GetProperty("code").GetString());
        Assert.DoesNotContain("connection reset", response.RootElement.GetRawText());
    }

    [Fact]
    public async Task InvokeAsync_WhenGoogleAccountCannotSignIn_ReturnsUnifiedCode()
    {
        var middleware = CreateMiddleware(new UnauthorizedAccessException(GoogleLoginCommandHandler.SignInUnavailableMessage));
        var context = CreateContext();
        await middleware.InvokeAsync(context);
        using var response = await ReadResponseAsync(context);
        Assert.Equal(401, context.Response.StatusCode);
        Assert.Equal("AUTH_GOOGLE_SIGN_IN_UNAVAILABLE", response.RootElement.GetProperty("code").GetString());
    }

    [Fact]
    public async Task InvokeAsync_WhenInvalidCredentials_ReturnsUnauthorizedWithCode()
    {
        var middleware = CreateMiddleware(new UnauthorizedAccessException("Invalid email or password."));
        var context = CreateContext();
        await middleware.InvokeAsync(context);
        using var response = await ReadResponseAsync(context);
        Assert.Equal(401, context.Response.StatusCode);
        Assert.Equal("AUTH_INVALID_CREDENTIALS", response.RootElement.GetProperty("code").GetString());
        Assert.Equal("Invalid email or password.", response.RootElement.GetProperty("message").GetString());
    }

    [Fact]
    public async Task InvokeAsync_WhenValidationFails_ReturnsFieldCodeAndSafeBoundsWithoutRequestValues()
    {
        var failure = new FluentValidation.Results.ValidationFailure("HopeSchoolLink", "Legacy limit message")
        {
            ErrorCode = "MaximumLengthValidator",
            AttemptedValue = "private-request-value",
            FormattedMessagePlaceholderValues = new Dictionary<string, object>
            {
                ["MaxLength"] = 255,
                ["PropertyValue"] = "private-request-value",
                ["ComparisonValue"] = "secret-comparison-value"
            }
        };
        var middleware = CreateMiddleware(new ValidationException([failure]));
        var context = CreateContext();
        await middleware.InvokeAsync(context);
        using var response = await ReadResponseAsync(context);
        Assert.Equal(400, context.Response.StatusCode);
        Assert.Equal("Legacy limit message", response.RootElement.GetProperty("errors").GetProperty("HopeSchoolLink")[0].GetString());
        var issue = response.RootElement.GetProperty("validationIssues")[0];
        Assert.Equal("HopeSchoolLink", issue.GetProperty("field").GetString());
        Assert.Equal("MaximumLengthValidator", issue.GetProperty("code").GetString());
        Assert.Equal(255, issue.GetProperty("parameters").GetProperty("MaxLength").GetInt32());
        Assert.DoesNotContain("private-request-value", response.RootElement.GetRawText());
        Assert.DoesNotContain("secret-comparison-value", response.RootElement.GetRawText());
    }

    [Theory]
    [InlineData(false, 404, "IMPORT_BATCH_NOT_FOUND")]
    [InlineData(true, 403, "IMPORT_ACCESS_DENIED")]
    public async Task InvokeAsync_KnownImportFailure_PreservesMessageAndCode(bool forbidden, int expectedStatus, string code)
    {
        Exception error = forbidden
            ? new ForbiddenAccessException("Original permission message", code)
            : new NotFoundException("ImportBatch", 99, code);
        var context = CreateContext();
        await CreateMiddleware(error).InvokeAsync(context);
        using var response = await ReadResponseAsync(context);
        Assert.Equal(expectedStatus, context.Response.StatusCode);
        Assert.Equal(code, response.RootElement.GetProperty("code").GetString());
        Assert.Equal(error.Message, response.RootElement.GetProperty("message").GetString());
    }

    [Theory]
    [InlineData("XX000", "(EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 15")]
    [InlineData("53300", "remaining connection slots are reserved")]
    public async Task InvokeAsync_WhenDatabasePoolIsSaturated_Returns503WithCodeAndSafeMessage(string sqlState, string detail)
    {
        var exception = new PostgresException(detail, "FATAL", "FATAL", sqlState);
        var context = CreateContext();

        await CreateMiddleware(exception).InvokeAsync(context);

        Assert.Equal(503, context.Response.StatusCode);
        using var response = await ReadResponseAsync(context);
        Assert.Equal("DATABASE_BUSY", response.RootElement.GetProperty("code").GetString());
        Assert.DoesNotContain("EMAXCONNSESSION", response.RootElement.GetRawText(), StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("pool_size", response.RootElement.GetRawText(), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task InvokeAsync_WhenNpgsqlTimesOutWaitingForPool_Returns503WithCode()
    {
        var exception = new NpgsqlException("The connection pool has been exhausted.", new TimeoutException("timed out"));
        var context = CreateContext();

        await CreateMiddleware(exception).InvokeAsync(context);

        Assert.Equal(503, context.Response.StatusCode);
        using var response = await ReadResponseAsync(context);
        Assert.Equal("DATABASE_BUSY", response.RootElement.GetProperty("code").GetString());
    }

    private static ExceptionHandlingMiddleware CreateMiddleware(Exception exception) =>
        new(_ => Task.FromException(exception), NullLogger<ExceptionHandlingMiddleware>.Instance);

    private static DefaultHttpContext CreateContext()
    {
        var context = new DefaultHttpContext();
        context.Response.Body = new MemoryStream();
        return context;
    }

    private static async Task<JsonDocument> ReadResponseAsync(HttpContext context)
    {
        context.Response.Body.Position = 0;
        return await JsonDocument.ParseAsync(context.Response.Body);
    }
}
