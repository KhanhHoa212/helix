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
        });

        services.AddValidatorsFromAssembly(assembly);

        services.AddTransient(typeof(IPipelineBehavior<,>), typeof(UnhandledExceptionBehavior<,>));
        services.AddTransient(typeof(IPipelineBehavior<,>), typeof(ValidationBehavior<,>));
        services.AddTransient(typeof(IPipelineBehavior<,>), typeof(AuditBehavior<,>));
        services.AddTransient(typeof(IPipelineBehavior<,>), typeof(LoggingBehavior<,>));

        services.AddTransient(typeof(IPipelineBehavior<,>), typeof(MonitoringReadBehavior<,>));

        // Per-request audit enrichment bridge (scoped: carries the pending AuditLog row).
        services.AddScoped<IAuditScope, AuditScope>();
        services.AddScoped<Helix.Application.Contracts.Services.IAppNotificationPublisher, Helix.Application.Common.Notifications.AppNotificationPublisher>();

        services.AddScoped<Helix.Application.Features.Dashboard.Reports.MonitoringReportService>();

        services.AddAutoMapper(cfg => cfg.AddMaps(assembly));

        return services;
    }
}
