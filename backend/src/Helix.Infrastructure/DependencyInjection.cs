using System.Text;
using Amazon.Runtime;
using Amazon.S3;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Identity;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Persistence;
using Helix.Infrastructure.Services;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace Helix.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructureServices(
        this IServiceCollection services,
        IConfiguration configuration,
        IHostEnvironment environment)
    {
        // Database
        var connectionString = configuration.GetConnectionString("DefaultConnection");

        services.AddDbContext<ApplicationDbContext>(options =>
            options.UseNpgsql(connectionString));

        services.AddScoped<IApplicationDbContext>(provider =>
            provider.GetRequiredService<ApplicationDbContext>());

        services.AddScoped<ApplicationDbContextInitializer>();

        // JWT Authentication.
        // Fail-closed: every environment except Development must provide a real secret.
        // The old guard only reacted to the literal "Production" string, so deploying with
        // DOTNET_ENVIRONMENT=Production (or any custom env name) silently signed tokens with
        // the committed placeholder. R2 already fails fast; JWT now does the same.
        var jwtSecret = configuration["Jwt:Secret"];
        if (string.IsNullOrWhiteSpace(jwtSecret))
        {
            throw new InvalidOperationException(
                "JWT Secret is not configured. Set a random secret of at least 32 bytes via Jwt__Secret.");
        }

        if (!environment.IsDevelopment()
            && (IsPlaceholderSecret(jwtSecret) || Encoding.UTF8.GetByteCount(jwtSecret) < 32))
        {
            throw new InvalidOperationException(
                "JWT Secret is not configured for this environment. Set a random secret of at least 32 bytes via Jwt__Secret.");
        }

        services.AddAuthentication(options =>
        {
            options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
            options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
        })
        .AddJwtBearer(options =>
        {
            options.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret)),
                ValidateIssuer = true,
                ValidIssuer = configuration["Jwt:Issuer"],
                ValidateAudience = true,
                ValidAudience = configuration["Jwt:Audience"],
                ValidateLifetime = true,
                ClockSkew = TimeSpan.Zero
            };
            options.Events = new JwtBearerEvents
            {
                OnTokenValidated = CurrentAccountTokenValidator.ValidateAsync,
                OnMessageReceived = context =>
                {
                    var accessToken = context.Request.Query["access_token"];
                    var path = context.HttpContext.Request.Path;
                    if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/hubs"))
                    {
                        context.Token = accessToken;
                    }
                    return Task.CompletedTask;
                }
            };
        });

        // Authorization policies.
        // Role claims are issued in canonical PascalCase matching Roles.* (see Auth handlers) —
        // identical to DB enum names and frontend ROLES. See Policies for the mapping.
        services.AddAuthorizationBuilder()
            .AddPolicy(Policies.AdminOnly, policy => policy.RequireRole(Roles.Admin, "Admin"))
            .AddPolicy(Policies.CoordinatorOrAbove, policy => policy.RequireRole(Roles.Admin, "Admin", Roles.Coordinator, "Coordinator"))
            .AddPolicy(Policies.MentorOrAbove, policy => policy.RequireRole(Roles.Admin, "Admin", Roles.Coordinator, "Coordinator", Roles.Mentor, "Mentor"))
            .AddPolicy(Policies.StudentOrAbove, policy => policy.RequireRole(Roles.Admin, "Admin", Roles.Coordinator, "Coordinator", Roles.Mentor, "Mentor", Roles.Student, "Student"))
            .AddPolicy(Policies.StudentImportsRead, policy => policy.RequireRole(Roles.Admin, Roles.Coordinator, Roles.HopeSchoolRepresentative));

        // Services
        services.AddScoped<IIdentityService, IdentityService>();
        services.AddScoped<ITokenService, TokenService>();
        services.AddScoped<IGoogleAuthService, GoogleAuthService>();
        services.AddSingleton<IDateTimeService, DateTimeService>();
        services.AddSingleton<IAppUrlService, AppUrlService>();
        services.AddTransient<Microsoft.AspNetCore.Authentication.IClaimsTransformation, RoleClaimsTransformation>();
        services.Configure<GeminiOptions>(configuration.GetSection(GeminiOptions.SectionName));
        services.AddScoped<ICatalogDocumentReader, CatalogDocumentReader>();
        services.AddHttpClient<ICatalogQuestionGenerator, GeminiCatalogQuestionGenerator>((sp, client) =>
        {
            // Generating several questions takes longer than a quality check, so it has its own budget.
            var gemini = sp.GetRequiredService<IOptions<GeminiOptions>>().Value;
            client.Timeout = TimeSpan.FromSeconds(Math.Clamp(Math.Max(gemini.TimeoutSeconds, gemini.GenerationTimeoutSeconds), 30, 180));
        });
        services.AddHttpClient<IPlacementFeedbackGenerator, GeminiPlacementFeedbackGenerator>((sp, client) =>
            client.Timeout = TimeSpan.FromSeconds(Math.Clamp(sp.GetRequiredService<IOptions<GeminiOptions>>().Value.TimeoutSeconds, 10, 180)));
        services.AddHttpClient<ICatalogAiReviewer, GeminiCatalogReviewer>((sp, client) =>
            client.Timeout = TimeSpan.FromSeconds(sp.GetRequiredService<IOptions<GeminiOptions>>().Value.TimeoutSeconds));
        services.AddHttpClient<IAiPersonalizationService, GeminiPersonalizationService>(
            (sp, client) =>
            {
                var opts = sp.GetRequiredService<IOptions<GeminiOptions>>().Value;
                client.Timeout = TimeSpan.FromSeconds(opts.TimeoutSeconds);
            });

        // Self-hosted pronunciation-service (Wav2Vec2 GOP). Best-effort: failures return null.
        services.Configure<PronunciationServiceOptions>(configuration.GetSection(PronunciationServiceOptions.SectionName));
        services.AddHttpClient<IPronunciationAssessmentService, PronunciationAssessmentService>(
            (sp, client) =>
            {
                var opts = sp.GetRequiredService<IOptions<PronunciationServiceOptions>>().Value;
                client.BaseAddress = new Uri(opts.BaseUrl.TrimEnd('/') + "/");
                client.Timeout = TimeSpan.FromSeconds(opts.TimeoutSeconds);
            })
            .ConfigurePrimaryHttpMessageHandler(sp => new SocketsHttpHandler
            {
                // A stopped service is noticed within seconds, not after the whole request timeout.
                ConnectTimeout = TimeSpan.FromSeconds(
                    Math.Max(1, sp.GetRequiredService<IOptions<PronunciationServiceOptions>>().Value.ConnectTimeoutSeconds))
            });
        // Shared health state, so every scoring call backs off together while the service is down.
        services.AddSingleton<PronunciationServiceCircuit>();

        // Per-session caches (e.g. the student's AI context during a speaking call).
        services.AddMemoryCache();

        // Cloudflare R2 Storage (S3-compatible). Fail-fast on misconfiguration
        // instead of silently running with dummy credentials.
        services.AddOptions<R2Options>()
            .Bind(configuration.GetSection(R2Options.SectionName))
            .ValidateDataAnnotations()
            .ValidateOnStart();

        // Singleton: AmazonS3Client is thread-safe and reuses HTTP connections.
        services.AddSingleton<IAmazonS3>(provider =>
        {
            var r2Options = provider.GetRequiredService<IOptions<R2Options>>().Value;
            var s3Config = new AmazonS3Config
            {
                ServiceURL = r2Options.Endpoint,
                ForcePathStyle = true, // Required by Cloudflare R2.
                Timeout = TimeSpan.FromSeconds(100),
                MaxErrorRetry = 3
            };
            var credentials = new BasicAWSCredentials(r2Options.AccessKeyId, r2Options.SecretAccessKey);
            return new AmazonS3Client(credentials, s3Config);
        });

        services.AddScoped<CloudflareR2StorageService>();
        services.AddScoped<IFileStorageService>(provider => provider.GetRequiredService<CloudflareR2StorageService>());
        services.AddScoped<ICatalogDocumentStorage>(provider=>provider.GetRequiredService<CloudflareR2StorageService>());
        services.AddScoped<IExerciseSourceStorage>(provider => provider.GetRequiredService<CloudflareR2StorageService>());
        services.Configure<LocalOcrOptions>(configuration.GetSection("LocalOcr"));
        services.AddScoped<IExercisePdfService, LocalExercisePdfService>();
        services.AddScoped<IExerciseWordService, LocalExerciseWordService>();
        services.AddScoped<IAssetReconciliationService, AssetReconciliationService>();
        services.AddSingleton<IExerciseImportQueueNotifier, ExerciseImportQueueNotifier>();
        services.AddSingleton<ISubmissionAiFeedbackNotifier, SubmissionAiFeedbackNotifier>();
        // Explicit opt-out for isolated smoke tests/staging; normal operation stays enabled.
        var backgroundJobsEnabled = configuration.GetValue("BackgroundJobs:Enabled", true);
        if (backgroundJobsEnabled)
        {
            services.AddHostedService<ExerciseImportWorker>();
            services.AddHostedService<ExerciseTemplateImportWorker>();
            services.AddHostedService<AssignmentFileDeletionWorker>();
            services.AddHostedService<AttendanceFinalizationWorker>();
            services.AddHostedService<ScheduledAssignmentWorker>();
            services.AddHostedService<AttendanceExportWorker>();
            services.AddHostedService<SubmissionAiFeedbackWorker>();
        }

        // Pronunciation (GOP) scoring runs off the speaking-turn request path. With background
        // jobs opted out there is no worker, so jobs are dropped instead of left waiting.
        if (backgroundJobsEnabled)
        {
            services.AddSingleton<PronunciationScoringQueue>();
            services.AddSingleton<IPronunciationScoringQueue>(provider => provider.GetRequiredService<PronunciationScoringQueue>());
            services.AddHostedService<PronunciationScoringWorker>();
        }
        else
        {
            services.AddSingleton<IPronunciationScoringQueue, DisabledPronunciationScoringQueue>();
        }

        // SMTP email. Bound but NOT validated on startup:
        // email is best-effort and must never prevent the API from booting.
        // SmtpEmailService throws a clear error at send-time when unconfigured.
        services.Configure<SmtpOptions>(configuration.GetSection(SmtpOptions.SectionName));
        services.AddScoped<IEmailService, SmtpEmailService>();

        // Transactional Outbox processor for reliable, non-duplicated email delivery
        services.AddSingleton<OutboxEmailProcessor>();
        services.AddSingleton<IOutboxEmailProcessor>(provider => provider.GetRequiredService<OutboxEmailProcessor>());
        if (backgroundJobsEnabled)
        {
            services.AddHostedService(provider => provider.GetRequiredService<OutboxEmailProcessor>());
        }

        return services;
    }

    private static bool IsPlaceholderSecret(string secret) =>
        secret.Contains("YourSuperSecretKeyHere", StringComparison.OrdinalIgnoreCase)
        || secret.Contains("YourDevelopmentSecretKeyHere", StringComparison.OrdinalIgnoreCase);
}
