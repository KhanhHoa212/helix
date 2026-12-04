using Helix.API.Middlewares;
using Helix.Application.Contracts.Services;
using Microsoft.AspNetCore.Authorization;

namespace Helix.API.DependencyInjection;

public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddApiServices(this IServiceCollection services)
    {
        services.AddHttpContextAccessor();
        services.AddScoped<ICurrentUserService, CurrentUserService>();
        // Replaces the application's no-op default: the chat turn reports its steps here, and only the streaming endpoint listens.
        services.AddScoped<Helix.API.Services.AssistantTurnProgressRelay>();
        services.AddScoped<Helix.Application.Contracts.Services.IAssistantTurnProgress>(
            provider => provider.GetRequiredService<Helix.API.Services.AssistantTurnProgressRelay>());
        services.AddSingleton<IAuthorizationMiddlewareResultHandler, CustomAuthorizationMiddlewareResultHandler>();

        return services;
    }
}
