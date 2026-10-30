using System.Security.Claims;
using Helix.API.Hubs;
using Microsoft.AspNetCore.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Helix.UnitTests.API;

public class SignalRUserIdProviderTests
{
    private readonly SignalRUserIdProvider _provider = new();

    private static HubConnectionContext CreateContext(ClaimsPrincipal? user)
    {
        var connection = new DefaultConnectionContext
        {
            User = user
        };
        return new HubConnectionContext(connection, new HubConnectionContextOptions(), NullLoggerFactory.Instance);
    }

    [Fact]
    public void GetUserId_WhenNameIdentifierHasValidPositiveLong_ReturnsUserIdString()
    {
        var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, "42")]);
        var principal = new ClaimsPrincipal(identity);
        var context = CreateContext(principal);

        var result = _provider.GetUserId(context);

        Assert.Equal("42", result);
    }

    [Fact]
    public void GetUserId_WhenSubClaimHasValidPositiveLong_ReturnsUserIdString()
    {
        var identity = new ClaimsIdentity([new Claim("sub", "108")]);
        var principal = new ClaimsPrincipal(identity);
        var context = CreateContext(principal);

        var result = _provider.GetUserId(context);

        Assert.Equal("108", result);
    }

    [Fact]
    public void GetUserId_WhenOnlyAmbiguousIdClaimPresent_ReturnsNull()
    {
        var identity = new ClaimsIdentity([new Claim("id", "999")]);
        var principal = new ClaimsPrincipal(identity);
        var context = CreateContext(principal);

        var result = _provider.GetUserId(context);

        Assert.Null(result);
    }

    [Theory]
    [InlineData("not-a-number")]
    [InlineData("0")]
    [InlineData("-15")]
    [InlineData("")]
    public void GetUserId_WhenClaimValueIsNotPositiveLong_ReturnsNull(string invalidValue)
    {
        var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, invalidValue)]);
        var principal = new ClaimsPrincipal(identity);
        var context = CreateContext(principal);

        var result = _provider.GetUserId(context);

        Assert.Null(result);
    }

    [Fact]
    public void GetUserId_WhenUserIsNull_ReturnsNull()
    {
        var context = CreateContext(null);

        var result = _provider.GetUserId(context);

        Assert.Null(result);
    }
}
