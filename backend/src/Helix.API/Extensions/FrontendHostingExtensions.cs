using System.Text.RegularExpressions;
using Microsoft.AspNetCore.StaticFiles;

namespace Helix.API.Extensions;

public static partial class FrontendHostingExtensions
{
    public static bool IsFrontendEnabled(IConfiguration configuration, IHostEnvironment environment) =>
        configuration.GetValue<bool?>("Frontend:Enabled") ?? !environment.IsDevelopment();

    public static WebApplication UseFrontendHosting(this WebApplication app)
    {
        if (!IsFrontendEnabled(app.Configuration, app.Environment)) return app;
        if (!app.Environment.WebRootFileProvider.GetFileInfo("index.html").Exists)
            throw new InvalidOperationException("Frontend is enabled but wwwroot/index.html is missing. Use the Azure packaging script or set Frontend__Enabled=false for an API-only host.");

        // Public assets must never shadow an API, hub or health endpoint.
        app.UseWhen(context => !FrontendRoutePolicy.IsBackendPath(context.Request.Path), branch =>
        {
            // /maintenance serves the same standalone page as /maintenance.html (query string kept).
            branch.Use((context, next) =>
            {
                if ((HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method))
                    && FrontendRoutePolicy.IsMaintenancePagePath(context.Request.Path))
                    context.Request.Path = "/maintenance.html";
                return next(context);
            });
            branch.UseDefaultFiles();
            branch.UseStaticFiles(CreateStaticFileOptions());
        });
        return app;
    }

    public static void UseFrontendFallback(this WebApplication app)
    {
        if (!IsFrontendEnabled(app.Configuration, app.Environment)) return;
        var files = ((IApplicationBuilder)app).New();
        files.UseStaticFiles(CreateStaticFileOptions());
        files.Run(context => { context.Response.StatusCode = StatusCodes.Status404NotFound; return Task.CompletedTask; });
        var serveIndex = files.Build();
        app.Use(async (context, next) =>
        {
            await next(context);
            // Keep the SPA fallback OUT of endpoint matching: even a constrained GET
            // endpoint changes HttpMethodMatcherPolicy's 405 into 404 for POST-only APIs.
            if (context.Response.StatusCode != StatusCodes.Status404NotFound || context.Response.HasStarted
                || context.GetEndpoint() is not null
                || !(HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method))
                || !FrontendRoutePolicy.IsSpaPath(context.Request.Path)) return;

            var originalPath = context.Request.Path;
            context.Request.Path = "/index.html";
            context.Response.StatusCode = StatusCodes.Status200OK;
            try { await serveIndex(context); }
            finally { context.Request.Path = originalPath; }
        });
    }

    public static void ApplyStaticCacheHeaders(StaticFileResponseContext context)
    {
        var path = context.Context.Request.Path;
        var fingerprinted = path.StartsWithSegments("/assets", StringComparison.OrdinalIgnoreCase)
            && path.Value?.Count(character => character == '/') == 2
            && FingerprintedAsset().IsMatch(context.File.Name);
        context.Context.Response.Headers.CacheControl = fingerprinted
            ? "public,max-age=31536000,immutable" : "no-cache";
        context.Context.Response.Headers.XContentTypeOptions = "nosniff";
    }

    private static StaticFileOptions CreateStaticFileOptions() => new() { OnPrepareResponse = ApplyStaticCacheHeaders };

    [GeneratedRegex(@"^.+-[A-Za-z0-9_-]{8}\.[A-Za-z0-9.]+$", RegexOptions.CultureInvariant)]
    private static partial Regex FingerprintedAsset();
}

public static class FrontendRoutePolicy
{
    public static bool IsBackendPath(PathString path) =>
        new[] { "/api", "/hubs", "/health", "/swagger" }
            .Any(prefix => path.StartsWithSegments(prefix, StringComparison.OrdinalIgnoreCase));

    public static bool IsMaintenancePagePath(PathString path) =>
        string.Equals(path.Value?.TrimEnd('/'), "/maintenance", StringComparison.OrdinalIgnoreCase)
        && (path.Value!.Length == "/maintenance".Length || path.Value.Length == "/maintenance".Length + 1);

    public static bool IsSpaPath(PathString path)
    {
        return !IsBackendPath(path)
            && !Path.GetFileName(path.Value ?? "").Contains('.')
            && !new[] { "/assets", "/templates", "/licenses", "/.git", "/.env" }
                .Any(prefix => path.StartsWithSegments(prefix, StringComparison.OrdinalIgnoreCase));
    }
}
