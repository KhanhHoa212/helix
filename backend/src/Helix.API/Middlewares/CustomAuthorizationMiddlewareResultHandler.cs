using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Infrastructure;
using Microsoft.AspNetCore.Authorization.Policy;

namespace Helix.API.Middlewares;

/// <summary>
/// Intercepts 401 Unauthorized and 403 Forbidden responses to return clear, actionable JSON bodies
/// instead of empty HTTP responses, providing developer and user visibility into required permissions.
/// </summary>
public class CustomAuthorizationMiddlewareResultHandler : IAuthorizationMiddlewareResultHandler
{
    private readonly AuthorizationMiddlewareResultHandler _defaultHandler = new();

    public async Task HandleAsync(
        RequestDelegate next,
        HttpContext context,
        AuthorizationPolicy policy,
        PolicyAuthorizationResult authorizeResult)
    {
        if (authorizeResult.Forbidden)
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            context.Response.ContentType = "application/json";

            var userRoles = context.User.Claims
                .Where(c => c.Type == ClaimTypes.Role || c.Type == "role")
                .Select(c => c.Value)
                .Distinct()
                .ToList();

            var requiredRoles = policy.Requirements
                .OfType<RolesAuthorizationRequirement>()
                .SelectMany(r => r.AllowedRoles)
                .Distinct()
                .ToList();

            var response = new
            {
                success = false,
                statusCode = StatusCodes.Status403Forbidden,
                message = "Bạn không có quyền thực hiện chức năng này (403 Forbidden).",
                userRoles,
                requiredRoles
            };

            var json = JsonSerializer.Serialize(response, new JsonSerializerOptions
            {
                PropertyNamingPolicy = JsonNamingPolicy.CamelCase
            });

            await context.Response.WriteAsync(json);
            return;
        }

        if (authorizeResult.Challenged)
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            context.Response.ContentType = "application/json";

            var response = new
            {
                success = false,
                statusCode = StatusCodes.Status401Unauthorized,
                message = "Phiên đăng nhập không hợp lệ hoặc đã hết hạn (401 Unauthorized)."
            };

            var json = JsonSerializer.Serialize(response, new JsonSerializerOptions
            {
                PropertyNamingPolicy = JsonNamingPolicy.CamelCase
            });

            await context.Response.WriteAsync(json);
            return;
        }

        // Fall back to default handler for success / normal evaluation
        await _defaultHandler.HandleAsync(next, context, policy, authorizeResult);
    }
}
