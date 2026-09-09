using dotenv.net;
using Helix.API.DependencyInjection;
using Helix.API.Extensions;
using Helix.API.Middlewares;
using Helix.Application;
using Helix.Infrastructure;
using Helix.Infrastructure.Persistence;
using Serilog;

// Load environment variables from .env file (searching upwards if in subdirectory)
DotEnv.Load(options: new DotEnvOptions(probeForEnv: true, probeLevelsToSearch: 4));

var builder = WebApplication.CreateBuilder(args);

// Ensure .env variables properly override Configuration sections
var inMemoryOverrides = new Dictionary<string, string?>();

var connectionString = (Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection")
    ?? Environment.GetEnvironmentVariable("DEFAULT_CONNECTION"))?.Trim().Trim('\r', '\n', ' ', '"', '\'');
if (!string.IsNullOrWhiteSpace(connectionString))
{
    inMemoryOverrides["ConnectionStrings:DefaultConnection"] = connectionString;
}

var jwtSecret = (Environment.GetEnvironmentVariable("Jwt__Secret")
    ?? Environment.GetEnvironmentVariable("JWT_SECRET"))?.Trim().Trim('\r', '\n', ' ', '"', '\'');
if (!string.IsNullOrWhiteSpace(jwtSecret))
{
    inMemoryOverrides["Jwt:Secret"] = jwtSecret;
}

var googleClientId = (Environment.GetEnvironmentVariable("Google__ClientId")
    ?? Environment.GetEnvironmentVariable("GOOGLE_CLIENT_ID"))?.Trim().Trim('\r', '\n', ' ', '"', '\'');
if (!string.IsNullOrWhiteSpace(googleClientId))
{
    inMemoryOverrides["Google:ClientId"] = googleClientId;
}

var googleClientSecret = (Environment.GetEnvironmentVariable("Google__ClientSecret")
    ?? Environment.GetEnvironmentVariable("GOOGLE_CLIENT_SECRET"))?.Trim().Trim('\r', '\n', ' ', '"', '\'');
if (!string.IsNullOrWhiteSpace(googleClientSecret))
{
    inMemoryOverrides["Google:ClientSecret"] = googleClientSecret;
}

if (inMemoryOverrides.Count > 0)
{
    builder.Configuration.AddInMemoryCollection(inMemoryOverrides);
}

// Serilog
builder.Host.UseSerilog((context, configuration) =>
    configuration.ReadFrom.Configuration(context.Configuration));

// Add services
builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();

// Layer DI registration
builder.Services.AddApplicationServices();
builder.Services.AddInfrastructureServices(builder.Configuration);
builder.Services.AddApiServices();

// Extensions
builder.Services.AddCorsPolicy(builder.Configuration);
builder.Services.AddSwaggerConfiguration();

var app = builder.Build();

// Local startup is convenient during development; deployment applies migrations explicitly.
if (app.Environment.IsDevelopment())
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
        logger.LogError(ex, "⚠️ Không thể kết nối Database hoặc chạy Migration. Vui lòng kiểm tra lại Username/Password trong file 'backend/.env'.");
    }
}

// Middleware pipeline
app.UseMiddleware<ExceptionHandlingMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/swagger/v1/swagger.json", "HELIX API v1");
    });
}

app.UseSerilogRequestLogging();

app.UseHttpsRedirection();

app.UseCors(CorsExtensions.AllowFrontend);

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();
