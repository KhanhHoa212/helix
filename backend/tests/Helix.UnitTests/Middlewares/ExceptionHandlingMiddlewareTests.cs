using System.Net;
using System.Text.Json;
using Helix.API.Middlewares;
using Helix.Application.Common.Exceptions;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging.Abstractions;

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
