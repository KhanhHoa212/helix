using System.Security.Claims;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Services;

namespace Helix.API.DependencyInjection;

public class CurrentUserService : ICurrentUserService
{
    private readonly IHttpContextAccessor _httpContextAccessor;

    public CurrentUserService(IHttpContextAccessor httpContextAccessor)
    {
        _httpContextAccessor = httpContextAccessor;
    }

    public string? UserId =>
        _httpContextAccessor.HttpContext?.User?.FindFirstValue(ClaimTypes.NameIdentifier);

    public string? Email =>
        _httpContextAccessor.HttpContext?.User?.FindFirstValue(ClaimTypes.Email);

    public bool IsAuthenticated =>
        _httpContextAccessor.HttpContext?.User?.Identity?.IsAuthenticated ?? false;

    public string? IpAddress => Normalize(
        _httpContextAccessor.HttpContext?.Connection.RemoteIpAddress?.ToString());

    public string? UserAgent => Normalize(
        _httpContextAccessor.HttpContext?.Request.Headers.UserAgent.ToString());

    // A WebSocket connection keeps one HttpContext for hours: its snapshot would go stale, so
    // that traffic always reads the account again.
    public AuthenticatedActor? ValidatedActor =>
        _httpContextAccessor.HttpContext is { } context && !context.WebSockets.IsWebSocketRequest
            ? context.Items[Helix.Application.Common.Security.ValidatedActor.HttpItemKey] as AuthenticatedActor
            : null;

    private static string? Normalize(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value;
}
