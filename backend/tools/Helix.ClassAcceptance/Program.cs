// Opt-in loopback acceptance host: real auth/controllers/DI/PostgreSQL/R2.
// Never migrates/seeds the project DB. Only this run's disposable DB is dropped.
using System.Security.Cryptography;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using dotenv.net;
using Helix.API.Controllers;
using Helix.API.DependencyInjection;
using Helix.API.Extensions;
using Helix.API.Middlewares;
using Helix.Application;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;

if (!args.Contains("--serve"))
{
    Console.WriteLine("Opt in with --serve. Requires local backend/.env PostgreSQL CREATE DATABASE and R2 access.");
    return;
}
var directory = new DirectoryInfo(Directory.GetCurrentDirectory());
while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "backend", "Helix.slnx"))) directory = directory.Parent;
var root = directory?.FullName ?? throw new InvalidOperationException("Cannot locate repository root.");
var envPath = Environment.GetEnvironmentVariable("HELIX_ACCEPTANCE_ENV") ?? Path.Combine(root, "backend", ".env");
if (!File.Exists(envPath)) throw new InvalidOperationException("Missing local acceptance configuration.");
DotEnv.Load(new DotEnvOptions(envFilePaths: [envPath]));
var configuration = new ConfigurationBuilder()
    .AddJsonFile(Path.Combine(root, "backend/src/Helix.API/appsettings.json"))
    .AddEnvironmentVariables().Build();
var overrides = new Dictionary<string, string?>();
foreach (var (key, alias) in new[] {
    ("ConnectionStrings:DefaultConnection", "DEFAULT_CONNECTION"), ("Jwt:Secret", "JWT_SECRET"),
    ("R2:AccessKeyId", "R2_ACCESS_KEY_ID"), ("R2:SecretAccessKey", "R2_SECRET_ACCESS_KEY"),
    ("R2:Endpoint", "R2_ENDPOINT"), ("R2:BucketName", "R2_BUCKET_NAME"), ("R2:PublicUrl", "R2_PUBLIC_URL") })
{
    var value = Environment.GetEnvironmentVariable(key.Replace(":", "__")) ?? Environment.GetEnvironmentVariable(alias);
    if (!string.IsNullOrWhiteSpace(value)) overrides[key] = value.Trim().Trim('"', '\'');
}
configuration = new ConfigurationBuilder().AddConfiguration(configuration).AddInMemoryCollection(overrides).Build();
var sourceConnection = configuration.GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException("Missing database configuration.");
var database = "helix_class_verify_" + Guid.NewGuid().ToString("N")[..12];
var sourceBuilder = new NpgsqlConnectionStringBuilder(sourceConnection);
var testConnection = new NpgsqlConnectionStringBuilder(sourceConnection) { Database = database, Pooling = true, MaxPoolSize = 4 }.ConnectionString;
WebApplication? app = null;
var created = false;
var cleanedStorage = false;
using var finish = new CancellationTokenSource(TimeSpan.FromMinutes(30));
var finishKey = Convert.ToHexString(RandomNumberGenerator.GetBytes(24));
try
{
    await Ddl(true);
    created = true;
    var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Acceptance" });
    builder.WebHost.UseUrls("http://127.0.0.1:4252");
    builder.Configuration.AddConfiguration(configuration).AddInMemoryCollection(new Dictionary<string, string?> {
        ["ConnectionStrings:DefaultConnection"] = testConnection,
        ["Jwt:Secret"] = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)),
        ["RateLimiting:Auth:PermitLimit"] = "100"
    });
    builder.Logging.ClearProviders(); // Avoid logging private payloads, tokens or provider connection details.
    builder.Services.AddApplicationServices();
    builder.Services.AddInfrastructureServices(builder.Configuration, builder.Environment);
    builder.Services.AddApiServices();
    builder.Services.AddRateLimitingPolicy(builder.Configuration);
    builder.Services.AddSignalR();
    builder.Services.AddScoped<INotificationRealtimeService, Helix.API.Services.NotificationRealtimeService>();
    builder.Services.AddControllers().AddApplicationPart(typeof(ClassesController).Assembly)
        .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
    builder.Services.RemoveAll<IHostedService>(); // No outbox/email/finalization/import/cleanup workers.
    app = builder.Build();
    object fixture;
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        await db.Database.MigrateAsync();
        var password = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)) + "a!";
        var hash = BCrypt.Net.BCrypt.HashPassword(password, 12);
        User Actor(string name, UserRole role) => new() {
            FullName = "Class Verify " + name, Email = Guid.NewGuid().ToString("N") + "@acceptance.invalid",
            Role = role, PasswordHash = hash
        };
        var admin = Actor("Admin", UserRole.Admin);
        var coordinator = Actor("Coordinator", UserRole.Coordinator);
        var mentor = Actor("Mentor", UserRole.Mentor);
        var outsider = Actor("Other Mentor", UserRole.Mentor);
        var substitute = Actor("Substitute", UserRole.Mentor);
        var student = Actor("Student", UserRole.Student);
        var representative = Actor("Representative", UserRole.HopeSchoolRepresentative);
        var actors = new[] { admin, coordinator, mentor, outsider, substitute, student, representative };
        db.Users.AddRange(actors);
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var program = new Helix.Domain.Entities.Program { Name = "Class acceptance only", Status = ProgramStatus.Active, Coordinator = coordinator };
        var course = new Course { Program = program, Name = "Acceptance English", Status = CourseStatus.Active };
        var main = new Class { Course = course, Mentor = mentor, Name = "Class Verify Main", StartDate = today, EndDate = today.AddDays(150) };
        var foreign = new Class { Course = course, Mentor = outsider, Name = "Class Verify Foreign" };
        var sessionClass = new Class { Course = course, Mentor = outsider, Name = "Class Verify Substitute" };
        db.Classes.AddRange(main, foreign, sessionClass);
        db.Classes.AddRange(Enumerable.Range(2, 20).Select(i => new Class { Course = course, Mentor = mentor, Name = $"Class Verify {i:00}" }));
        var sessions = Enumerable.Range(1, 105).Select(i => new Session {
            Class = main, Mentor = mentor, Title = $"Acceptance session {i:000}", SessionDate = today.AddDays(i),
            StartTime = new(17, 0), EndTime = new(18, 0), MeetingLink = "https://example.test/room", Notes = "Private teaching notes"
        }).ToArray();
        db.Sessions.AddRange(sessions);
        db.Sessions.AddRange(new Session { Class = sessionClass, Mentor = substitute, SessionDate = today.AddDays(1), StartTime = new(19, 0), EndTime = new(20, 0), Notes = "Substitute notes" },
            new Session { Class = sessionClass, Mentor = outsider, SessionDate = today.AddDays(2), StartTime = new(19, 0), EndTime = new(20, 0), Notes = "Other mentor notes" });
        db.Enrollments.AddRange(new Enrollment { Class = main, Student = student, EnrolledAt = DateTimeOffset.UtcNow.AddDays(-1) },
            new Enrollment { Class = foreign, Student = student, Status = EnrollmentStatus.Dropped, EnrolledAt = DateTimeOffset.UtcNow.AddDays(-1) });
        // Migrations seed SkillArea; only add if this schema has no seed.
        if (!await db.SkillAreas.AnyAsync()) db.SkillAreas.Add(new SkillArea { Name = "Reading" });
        await db.SaveChangesAsync();
        fixture = new {
            mainClassId = main.Id, foreignClassId = foreign.Id, substituteClassId = sessionClass.Id,
            firstSessionId = sessions[0].Id, lastSessionId = sessions[^1].Id,
            password, actors = actors.ToDictionary(a => a.FullName[13..], a => new { a.Id, a.Email }), finishKey
        };
    }
    app.UseMiddleware<ExceptionHandlingMiddleware>();
    app.UseRateLimiter(); app.UseAuthentication(); app.UseAuthorization();
    app.MapControllers(); app.MapHub<Helix.API.Hubs.NotificationHub>("/hubs/notifications");
    app.MapGet("/acceptance/fixture", () => fixture);
    app.MapPost("/acceptance/finish", (HttpRequest request) => {
        if (request.Headers["X-Acceptance-Key"] != finishKey) return Results.Unauthorized();
        finish.Cancel(); return Results.Ok();
    });
    await app.StartAsync();
    Console.WriteLine("CLASS_ACCEPTANCE_READY http://127.0.0.1:4252; isolated PostgreSQL, real R2, no project rows altered.");
    try { await Task.Delay(Timeout.Infinite, finish.Token); } catch (OperationCanceledException) { }
}
catch (Exception exception)
{
    Console.Error.WriteLine("Class acceptance failed: " + exception.GetType().Name + "; inner=" + exception.GetBaseException().GetType().Name + "; SQLSTATE=" + (exception.GetBaseException() as PostgresException)?.SqlState);
    Environment.ExitCode = 1;
}
finally
{
    if (app is not null)
    {
        try
        {
            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            var storage = scope.ServiceProvider.GetRequiredService<IFileStorageService>();
            // Each key comes ONLY from this run's isolated DB, never the project DB.
            var keys = await db.Materials.Where(m => m.FileType != FileType.Link).Select(m => m.FileUrl)
                .Union(db.AssetOperationLogs.Where(o => o.OperationType == "material-library-upload").Select(o => o.TargetKey))
                .Distinct().ToListAsync();
            foreach (var key in keys)
            {
                if (!await storage.DeleteFileAsync(key)) throw new InvalidOperationException("Owned storage cleanup failed.");
                await using var remaining = await storage.DownloadFileAsync(key);
                if (remaining is not null) throw new InvalidOperationException("Owned object still exists.");
            }
            cleanedStorage = true;
            Console.WriteLine("Owned R2 objects cleaned and absence verified.");
        }
        catch (Exception exception)
        {
            Console.Error.WriteLine("Cleanup needs attention: " + exception.GetType().Name + ". Disposable database retained for exact-key recovery.");
            Environment.ExitCode = 1;
        }
        await app.StopAsync(); await app.DisposeAsync();
    }
    if (created && (app is null || cleanedStorage))
    {
        NpgsqlConnection.ClearPool(new NpgsqlConnection(testConnection));
        await Ddl(false);
        Console.WriteLine("Owned disposable PostgreSQL database removed. No project records deleted.");
    }
}
async Task Ddl(bool create)
{
    if (!Regex.IsMatch(database, "^helix_class_verify_[a-f0-9]{12}$") || database == sourceBuilder.Database)
        throw new InvalidOperationException("Refusing unsafe database target.");
    await using var connection = new NpgsqlConnection(sourceConnection);
    await connection.OpenAsync();
    var identifier = new NpgsqlCommandBuilder().QuoteIdentifier(database);
    await using var command = new NpgsqlCommand(create ? "CREATE DATABASE " + identifier : "DROP DATABASE " + identifier + " WITH (FORCE)", connection);
    await command.ExecuteNonQueryAsync();
}
