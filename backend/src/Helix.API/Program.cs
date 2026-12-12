using dotenv.net;
using Helix.API.DependencyInjection;
using Helix.API.Extensions;
using Helix.API.Middlewares;
using Helix.Application;
using Helix.Infrastructure;
using Helix.Infrastructure.Persistence;
using Serilog;

// Resolve command-line/DOTNET_/ASPNETCORE_ precedence before considering local secrets.
var builder = WebApplication.CreateBuilder(args);

// Only explicit Development may read a local .env. Production and Staging never do.
if (builder.Environment.IsDevelopment())
{
    var envPath = FindEnvFilePath();
    if (envPath is not null)
    {
        DotEnv.Load(options: new DotEnvOptions(envFilePaths: new[] { envPath }));
        builder.Configuration.AddEnvironmentVariables();
        builder.Configuration.AddCommandLine(args);
    }
}

// Ensure .env variables properly override Configuration sections.
// Each setting accepts the hierarchical name (Jwt__Secret) or the flat alias (JWT_SECRET).
var inMemoryOverrides = new Dictionary<string, string?>();

void AddOverride(string configKey, string primaryVar, string fallbackVar)
{
    var value = (Environment.GetEnvironmentVariable(primaryVar)
        ?? Environment.GetEnvironmentVariable(fallbackVar))?.Trim().Trim('\r', '\n', ' ', '"', '\'');
    if (!string.IsNullOrWhiteSpace(value))
    {
        inMemoryOverrides[configKey] = value;
    }
}

AddOverride("ConnectionStrings:DefaultConnection", "ConnectionStrings__DefaultConnection", "DEFAULT_CONNECTION");
AddOverride("Jwt:Secret", "Jwt__Secret", "JWT_SECRET");
AddOverride("Google:ClientId", "Google__ClientId", "GOOGLE_CLIENT_ID");
AddOverride("Google:ClientSecret", "Google__ClientSecret", "GOOGLE_CLIENT_SECRET");

// Cloudflare R2 (non-secret knobs fall back to appsettings.json defaults when unset)
AddOverride("R2:AccessKeyId", "R2__AccessKeyId", "R2_ACCESS_KEY_ID");
AddOverride("R2:SecretAccessKey", "R2__SecretAccessKey", "R2_SECRET_ACCESS_KEY");
AddOverride("R2:Endpoint", "R2__Endpoint", "R2_ENDPOINT");
AddOverride("R2:BucketName", "R2__BucketName", "R2_BUCKET_NAME");
AddOverride("R2:PublicUrl", "R2__PublicUrl", "R2_PUBLIC_URL");
AddOverride("R2:MaxFileSizeBytes", "R2__MaxFileSizeBytes", "R2_MAX_FILE_SIZE_BYTES");
AddOverride("R2:PresignedUrlExpiryMinutes", "R2__PresignedUrlExpiryMinutes", "R2_PRESIGNED_URL_EXPIRY_MINUTES");

// SMTP email (optional best-effort infra — unset values fall back to appsettings.json defaults)
AddOverride("Smtp:Host", "Smtp__Host", "SMTP_HOST");
AddOverride("Smtp:Port", "Smtp__Port", "SMTP_PORT");
AddOverride("Smtp:Username", "Smtp__Username", "SMTP_USERNAME");
AddOverride("Smtp:Password", "Smtp__Password", "SMTP_PASSWORD");
AddOverride("Smtp:FromEmail", "Smtp__FromEmail", "SMTP_FROM_EMAIL");
AddOverride("Smtp:FromName", "Smtp__FromName", "SMTP_FROM_NAME");
AddOverride("Smtp:EnableSsl", "Smtp__EnableSsl", "SMTP_ENABLE_SSL");
AddOverride("Smtp:CheckCertificateRevocation", "Smtp__CheckCertificateRevocation", "SMTP_CHECK_CERTIFICATE_REVOCATION");
AddOverride("Smtp:TimeoutSeconds", "Smtp__TimeoutSeconds", "SMTP_TIMEOUT_SECONDS");

// Gemini AI configuration (supports both hierarchical Gemini__* and flat GEMINI_* aliases)
AddOverride("Gemini:ApiKey", "Gemini__ApiKey", "GEMINI_API_KEY");
AddOverride("Gemini:Model", "Gemini__Model", "GEMINI_MODEL");
AddOverride("Gemini:FeedbackApiKey", "Gemini__FeedbackApiKey", "GEMINI_FEEDBACK_API_KEY");
AddOverride("Gemini:FeedbackModel", "Gemini__FeedbackModel", "GEMINI_FEEDBACK_MODEL");
AddOverride("Gemini:TimeoutSeconds", "Gemini__TimeoutSeconds", "GEMINI_TIMEOUT_SECONDS");

if (inMemoryOverrides.Count > 0)
{
    builder.Configuration.AddInMemoryCollection(inMemoryOverrides);
}

// Serilog
builder.Host.UseSerilog((context, configuration) =>
    configuration.ReadFrom.Configuration(context.Configuration));

// Add services
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter());
    });
builder.Services.AddEndpointsApiExplorer();

// Layer DI registration
builder.Configuration.ValidateDeploymentConfiguration(builder.Environment);
builder.Services.AddApplicationServices();
builder.Services.AddInfrastructureServices(builder.Configuration, builder.Environment);
builder.Services.AddApiServices();

// Extensions
builder.Services.AddCorsPolicy(builder.Configuration);
builder.Services.AddForwardedHeadersPolicy(builder.Configuration);
builder.Services.AddRateLimitingPolicy(builder.Configuration);
builder.Services.AddSwaggerConfiguration();
builder.Services.AddHealthChecks()
    .AddCheck<Helix.API.HealthChecks.DatabaseReadinessHealthCheck>(
        "database", tags: ["ready"], timeout: TimeSpan.FromSeconds(5));

builder.Services.AddSignalR();
builder.Services.AddSingleton<Microsoft.AspNetCore.SignalR.IUserIdProvider, Helix.API.Hubs.SignalRUserIdProvider>();
builder.Services.AddScoped<Helix.Application.Contracts.Services.INotificationRealtimeService, Helix.API.Services.NotificationRealtimeService>();
builder.Services.AddScoped<Helix.Application.Contracts.Services.IClassMessageRealtimeService, Helix.API.Services.ClassMessageRealtimeService>();

var app = builder.Build();
if (!app.Configuration.GetValue("BackgroundJobs:Enabled", true))
    app.Logger.LogWarning("Background jobs are explicitly disabled. Email, import and maintenance queues will not be processed by this host.");

// Must be FIRST: resolves the real client IP before any middleware/handler reads it.
app.UseForwardedHeaders();

// Local startup is convenient during development; deployment applies migrations explicitly.
if (app.Environment.IsDevelopment() && app.Configuration.GetValue("Database:InitializeOnStartup", true))
{
    try
    {
        using var scope = app.Services.CreateScope();
        var initializer = scope.ServiceProvider.GetRequiredService<ApplicationDbContextInitializer>();
        await initializer.InitializeAsync();
        await initializer.SeedAsync();
    }
    catch (Exception ex)
    {
        var logger = app.Services.GetRequiredService<ILogger<Program>>();
        logger.LogError(ex, "⚠️ Không thể khởi tạo Database ({Reason}). API vẫn chạy nhưng migration và seed đã bị bỏ qua. " +
            "Chỉ kiểm tra Username/Password trong 'backend/.env' khi lỗi bên dưới là xác thực; " +
            "DATABASE_BASELINE_MISMATCH nghĩa là DB chung có migration của nhánh khác, EMAXCONNSESSION nghĩa là hết kết nối pooler.",
            ex.Message.Split(':')[0]);
    }
}

// Middleware pipeline
// Outside the exception handler and the rate limiter, so the monitoring page counts their 500s and 429s too.
app.UseMiddleware<RequestHealthMiddleware>();
app.UseMiddleware<ExceptionHandlingMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/swagger/v1/swagger.json", "HELIX API v1");
    });
}

app.UseSerilogRequestLogging(options =>
{
    // The database is remote, so the line says how much of the time was database work: commands (count and time) and
    // connection opens (count and time, pool wait included). Many commands, a slow command and a wait for a connection each
    // call for a different fix.
    options.MessageTemplate =
        "HTTP {RequestMethod} {RequestPath} responded {StatusCode} in {Elapsed:0} ms (db {DbCommands} cmd {DbMs:0} ms, open {DbOpens} {DbOpenMs:0} ms)";
    options.EnrichDiagnosticContext = (diagnostics, httpContext) =>
    {
        var usage = httpContext.RequestServices.GetService<DbUsage>();
        diagnostics.Set("DbCommands", usage?.Commands ?? 0);
        diagnostics.Set("DbMs", usage?.CommandMilliseconds ?? 0);
        diagnostics.Set("DbOpens", usage?.Opens ?? 0);
        diagnostics.Set("DbOpenMs", usage?.OpenMilliseconds ?? 0);
    };
    // A request the browser cancelled (closed tab, superseded search, pressed stop) is not a server failure: the exception
    // that unwinds it is a cancellation of the caller's own token, and no response was wanted. Everything else keeps the
    // default levels: an exception or a 5xx is an error.
    options.GetLevel = (httpContext, _, exception) =>
        httpContext.RequestAborted.IsCancellationRequested && (exception is null or OperationCanceledException)
            ? Serilog.Events.LogEventLevel.Debug
            : exception is not null || httpContext.Response.StatusCode > 499
                ? Serilog.Events.LogEventLevel.Error
                : Serilog.Events.LogEventLevel.Information;
});

if (!app.Environment.IsDevelopment()) app.UseHsts();
app.UseHttpsRedirection();
app.UseFrontendHosting();

app.UseCors(CorsExtensions.AllowFrontend);

app.UseAuthentication();
app.UseAuthorization();

app.UseRateLimiter();

app.MapControllers();
// The JWT is validated only when the socket connects. Closing the connection when that token
// expires bounds how long a deactivated, re-roled or signed-out account keeps receiving pushes;
// the client reconnects with a refreshed token, which runs the account checks again.
app.MapHub<Helix.API.Hubs.NotificationHub>("/hubs/notifications",
    options => options.CloseOnAuthenticationExpiration = true);
app.MapDeploymentHealthChecks();
app.UseFrontendFallback();

app.Run();

// Finds backend/.env regardless of the working directory:
// - `dotnet run` from repo root (CWD = root, .env is one level DOWN in backend/)
// - F5 / VS (CWD = Helix.API project dir, .env is two levels UP)
// - published output (CWD anywhere, binary sits under backend/.../bin/...)
// Probes both the app-binary directory tree and the CWD tree.
static string? FindEnvFilePath()
{
    var candidates = new List<string>();
    var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

    void AddTree(DirectoryInfo? dir, int levels)
    {
        for (var i = 0; i < levels && dir is not null; i++, dir = dir.Parent)
        {
            foreach (var path in new[]
            {
                Path.Combine(dir.FullName, ".env"),
                Path.Combine(dir.FullName, "backend", ".env")
            })
            {
                if (seen.Add(path))
                {
                    candidates.Add(path);
                }
            }
        }
    }

    AddTree(new DirectoryInfo(AppContext.BaseDirectory), 8);
    try
    {
        AddTree(new DirectoryInfo(Directory.GetCurrentDirectory()), 6);
    }
    catch
    {
        // Non-critical: binary-directory probing above already covers published runs.
    }

    return candidates.FirstOrDefault(File.Exists);
}
