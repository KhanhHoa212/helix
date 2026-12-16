using System.Globalization;
using System.Net;
using Helix.API.Middlewares;
using Helix.Application.Features.Maintenance;
using MediatR;

namespace Helix.API.Extensions;

/// <summary>Maintenance switch read once at startup from <c>Maintenance:*</c> settings.</summary>
public sealed record MaintenanceSettings(bool Enabled, string? Message, DateTimeOffset? EndsAt, bool EndsAtInvalid)
{
    public const int MaxMessageLength = 500;

    public static MaintenanceSettings Read(IConfiguration configuration)
    {
        var section = configuration.GetSection("Maintenance");
        var message = section["Message"]?.Trim();
        if (string.IsNullOrEmpty(message)) message = null;
        else if (message.Length > MaxMessageLength) message = message[..MaxMessageLength];

        DateTimeOffset? endsAt = null;
        var invalid = false;
        var rawEndsAt = section["EndsAt"]?.Trim();
        if (!string.IsNullOrEmpty(rawEndsAt))
        {
            if (DateTimeOffset.TryParse(rawEndsAt, CultureInfo.InvariantCulture,
                    DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var parsed))
                endsAt = parsed;
            else
                invalid = true;
        }

        return new MaintenanceSettings(section.GetValue<bool>("Enabled"), message, endsAt, invalid);
    }

    /// <summary>
    /// Fills a missing message or end time from the Admin's window. App Settings win per field;
    /// the window counts from 24 hours before it starts until 6 hours after it ends.
    /// </summary>
    public static MaintenanceSettings Merge(MaintenanceSettings appSettings, UpcomingMaintenanceDto? window, DateTimeOffset now)
    {
        if (window is null) return appSettings;

        var startsAt = new DateTimeOffset(DateTime.SpecifyKind(window.StartsAt, DateTimeKind.Utc));
        var endsAt = new DateTimeOffset(DateTime.SpecifyKind(window.EndsAt, DateTimeKind.Utc));
        if (now < startsAt.AddHours(-24) || now > endsAt.Add(MaintenanceScheduleCache.EndedGrace))
            return appSettings;

        return appSettings with
        {
            Message = appSettings.Message ?? window.Message,
            EndsAt = appSettings.EndsAt ?? endsAt,
        };
    }

    public int RetryAfterSeconds(DateTimeOffset now)
    {
        if (EndsAt is null) return 300;
        var seconds = (EndsAt.Value - now).TotalSeconds;
        return (int)Math.Clamp(seconds, 60, 3600);
    }
}

public static class MaintenancePage
{
    public const string FileName = "maintenance.html";
    public const string DetailsToken = "<!--helix:maintenance-details-->";

    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    private const string BuiltInPage =
        "<!DOCTYPE html><html lang=\"vi\"><head><meta charset=\"utf-8\">"
        + "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
        + "<title>HELIX đang bảo trì · Under maintenance</title></head>"
        + "<body><main><h1>HELIX đang bảo trì</h1>"
        + "<p>HELIX is under maintenance. Please come back later.</p>"
        + DetailsToken + "</main></body></html>";

    public static string Render(string? template, MaintenanceSettings settings)
    {
        var page = template ?? BuiltInPage;
        var details = new System.Text.StringBuilder();
        if (settings.Message is not null)
            details.Append("<p class=\"maintenance-note\">").Append(WebUtility.HtmlEncode(settings.Message)).Append("</p>");
        if (settings.EndsAt is { } endsAt)
        {
            var local = endsAt.ToOffset(VietnamOffset).ToString("HH:mm, dd/MM/yyyy", CultureInfo.InvariantCulture);
            var encoded = WebUtility.HtmlEncode(local);
            details.Append("<p class=\"maintenance-eta\" lang=\"vi\">Dự kiến hoạt động lại lúc ").Append(encoded).Append(" (giờ Việt Nam).</p>")
                .Append("<p class=\"maintenance-eta\" lang=\"en\">Expected back at ").Append(encoded).Append(" (Vietnam time).</p>")
                .Append("<p class=\"maintenance-remaining\" data-ends-at=\"")
                .Append(endsAt.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture))
                .Append("\" hidden></p>");
        }

        return page.Replace(DetailsToken, details.ToString(), StringComparison.Ordinal);
    }
}

public static class MaintenanceModeExtensions
{
    /// <summary>Reads the planned window with a timeout; any failure falls back to App Settings only.</summary>
    internal static MaintenanceSettings ResolveSettings(
        MaintenanceSettings appSettings,
        Func<CancellationToken, Task<UpcomingMaintenanceDto?>> readWindow,
        DateTimeOffset now,
        TimeSpan timeout,
        ILogger logger)
    {
        try
        {
            using var cts = new CancellationTokenSource(timeout);
            var window = readWindow(cts.Token).GetAwaiter().GetResult();
            return MaintenanceSettings.Merge(appSettings, window, now);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not read the maintenance schedule; using App Settings only.");
            return appSettings;
        }
    }

    public static WebApplication UseMaintenanceMode(this WebApplication app)
    {
        var settings = MaintenanceSettings.Read(app.Configuration);
        if (settings.EndsAtInvalid)
            app.Logger.LogWarning("Maintenance:EndsAt is not a valid ISO-8601 date and is ignored.");
        if (!settings.Enabled) return app;

        app.Logger.LogWarning("Maintenance mode is ON: every page and API request answers 503 until Maintenance__Enabled is turned off.");

        var appSettings = settings;
        using (var scope = app.Services.CreateScope())
        {
            var mediator = scope.ServiceProvider.GetRequiredService<IMediator>();
            settings = ResolveSettings(
                appSettings,
                async ct => (await mediator.Send(new GetUpcomingMaintenanceQuery(), ct)).Schedule,
                TimeProvider.System.GetUtcNow(),
                TimeSpan.FromSeconds(5),
                app.Logger);
        }

        var messageSource = appSettings.Message is not null ? "app settings"
            : settings.Message is not null ? "schedule" : "none";
        var endsAtSource = appSettings.EndsAt is not null ? "app settings"
            : settings.EndsAt is not null ? "schedule" : "none";
        app.Logger.LogInformation("Maintenance page details: message from {MessageSource}, end time from {EndsAtSource}.", messageSource, endsAtSource);

        string? template = null;
        var file = app.Environment.WebRootFileProvider.GetFileInfo(MaintenancePage.FileName);
        if (file.Exists)
        {
            using var reader = new StreamReader(file.CreateReadStream(), System.Text.Encoding.UTF8);
            template = reader.ReadToEnd();
        }

        app.UseMiddleware<MaintenanceModeMiddleware>(settings, MaintenancePage.Render(template, settings), TimeProvider.System);
        return app;
    }

    public static WebApplication MapMaintenanceStatus(this WebApplication app)
    {
        app.MapGet("/api/system/maintenance", (HttpContext context) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            return Results.Json(new { maintenance = false });
        }).AllowAnonymous();
        return app;
    }
}
