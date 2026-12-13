using System.Reflection;
using FluentValidation;
using Helix.Application.Common.Behaviors;
using Helix.Application.Common.Security;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

namespace Helix.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplicationServices(this IServiceCollection services)
    {
        var assembly = Assembly.GetExecutingAssembly();

        services.AddMediatR(cfg =>
        {
            cfg.RegisterServicesFromAssembly(assembly);
            // Pre/post processors (e.g. Hope School placement notifications) are found by scanning.
            cfg.AutoRegisterRequestProcessors = true;
        });

        services.AddValidatorsFromAssembly(assembly);
        services.AddSingleton<Features.DolphinPond.Commands.UpgradeDolphin.IPondUpgradeRandom,
            Features.DolphinPond.Commands.UpgradeDolphin.PondUpgradeRandom>();

        services.AddTransient(typeof(IPipelineBehavior<,>), typeof(UnhandledExceptionBehavior<,>));
        // MediatR 14 registers processors but not the steps that run them; without these two
        // lines IRequestPreProcessor/IRequestPostProcessor implementations are silently ignored.
        // Post-processors run after validation, the handler and auditing have completed.
        services.AddTransient(typeof(IPipelineBehavior<,>), typeof(MediatR.Pipeline.RequestPreProcessorBehavior<,>));
        services.AddTransient(typeof(IPipelineBehavior<,>), typeof(MediatR.Pipeline.RequestPostProcessorBehavior<,>));
        services.AddTransient(typeof(IPipelineBehavior<,>), typeof(ValidationBehavior<,>));
        services.AddTransient(typeof(IPipelineBehavior<,>), typeof(AuditBehavior<,>));

        // Per-request audit enrichment bridge (scoped: carries the pending AuditLog row).
        services.AddScoped<IAuditScope, AuditScope>();
        // Default: chat-turn progress goes nowhere. The streaming endpoint replaces it for its own request scope.
        services.AddScoped<Helix.Application.Contracts.Services.IAssistantTurnProgress>(_ => Helix.Application.Contracts.Services.NoOpAssistantTurnProgress.Instance);
        services.AddScoped<Helix.Application.Contracts.Services.IAppNotificationPublisher, Helix.Application.Common.Notifications.AppNotificationPublisher>();

        // Hope School placement notifications (transfer, class completed).
        services.AddScoped<Features.HopeSchool.Notifications.HopeSchoolPlacementNotifier>();
        services.AddScoped<Features.HopeSchool.Notifications.ClassStatusBeforeUpdate>();

        // Speeds up placement answers on this server (held in memory): prepares the next group while the student reads, remembers the open
        // block. Each preparation gets its own scope, so its database context never meets a request's.
        services.AddSingleton(provider => new Features.AdaptivePlacement.PlacementAccelerator(() =>
        {
            var scope = provider.GetRequiredService<IServiceScopeFactory>().CreateAsyncScope();
            return (scope.ServiceProvider.GetRequiredService<Contracts.Persistence.IApplicationDbContext>(), scope);
        }, provider.GetService<Microsoft.Extensions.Logging.ILogger<Features.AdaptivePlacement.PlacementAccelerator>>()));

        services.AddAutoMapper(cfg => cfg.AddMaps(assembly));

        // The approved self-study bank, kept for a minute in this process (see SelfStudyBankCache).
        services.AddSingleton<Features.SelfStudy.SelfStudyBankCache>();
        // The shared placement setup, kept for a minute in this process (see PlacementLiveSetupCache).
        services.AddSingleton(_ => new Features.AdaptivePlacement.PlacementLiveSetupCache());
        // The learning snapshot runs its independent reads at once, each on a context (and connection) of its own scope.
        services.AddSingleton(provider => new Features.LearningCompanion.Snapshot.LearningSnapshotContexts(() =>
        {
            var scope = provider.GetRequiredService<IServiceScopeFactory>().CreateAsyncScope();
            return (scope.ServiceProvider.GetRequiredService<Contracts.Persistence.IApplicationDbContext>(), scope);
        }));
        return services;
    }
}
