using System.Data.Common;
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
using Helix.Infrastructure.Services.AiUsage;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Npgsql;

namespace Helix.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructureServices(
        this IServiceCollection services,
        IConfiguration configuration,
        IHostEnvironment environment)
    {
        // Database
        var connectionString = ApplyPoolLimits(configuration.GetConnectionString("DefaultConnection"), configuration);

        // No automatic retry: EnableRetryOnFailure rejects the transactions ExecuteLockedAsync opens, and replaying
        // a locked unit of work could write twice. Stale pooled connections, the usual cause of transient Supabase
        // errors, are prevented instead by TCP keepalive and a short idle lifetime (see ApplyPoolLimits).
        // Each scope (a request, a worker run) counts its own commands and connection waits for the request log.
        services.AddScoped<DbUsage>();
        services.AddDbContext<ApplicationDbContext>((provider, options) =>
        {
            var usage = provider.GetRequiredService<DbUsage>();
            options.UseNpgsql(connectionString)
                .AddInterceptors(new DbUsageCommandInterceptor(usage), new DbUsageConnectionInterceptor(usage));
        });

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

        JwtSettings.Validate(configuration, environment.IsDevelopment());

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

        var calendarOptions = GoogleCalendarOptions.Read(configuration);
        services.AddSingleton(calendarOptions);
        services.AddHttpClient<GoogleCalendarClient>(client => client.Timeout = TimeSpan.FromSeconds(20))
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false, ConnectTimeout = TimeSpan.FromSeconds(10) });
        services.AddScoped<IGoogleCalendarService, GoogleCalendarService>();
        if (calendarOptions.Available) services.AddHostedService<GoogleCalendarWorker>();
        services.AddSingleton<IBackgroundWorkState, BackgroundWorkState>();
        services.AddSingleton<ServerRuntimeState>();
        services.AddSingleton<IServerRuntimeState>(provider => provider.GetRequiredService<ServerRuntimeState>());
        services.AddSingleton<WorkerHeartbeat>();
        services.AddSingleton<IWorkerHealth>(provider => provider.GetRequiredService<WorkerHeartbeat>());
        services.AddSingleton<AiProviderTraffic>();
        services.AddSingleton<IAiProviderTraffic>(provider => provider.GetRequiredService<AiProviderTraffic>());
        // Every HttpClient gets the handler; it counts only calls to Gemini and passes the rest straight through.
        services.AddTransient<AiProviderTrafficHandler>();
        services.ConfigureHttpClientDefaults(builder => builder.AddHttpMessageHandler<AiProviderTrafficHandler>());

        // Services
        services.AddScoped<IIdentityService, IdentityService>();
        services.AddScoped<ITokenService, TokenService>();
        services.AddScoped<IGoogleAuthService, GoogleAuthService>();
        services.AddSingleton<IDateTimeService, DateTimeService>();
        services.AddSingleton<IAppUrlService, AppUrlService>();
        services.AddTransient<Microsoft.AspNetCore.Authentication.IClaimsTransformation, RoleClaimsTransformation>();
        services.Configure<GeminiOptions>(configuration.GetSection(GeminiOptions.SectionName));
        services.Configure<AssistantOptions>(configuration.GetSection(AssistantOptions.SectionName));
        services.Configure<AuditArchiveOptions>(configuration.GetSection(AuditArchiveOptions.SectionName));
        // Content-free AI usage log: scopes and the HTTP handler feed one queue, a background writer saves it.
        services.Configure<AiUsageOptions>(configuration.GetSection(AiUsageOptions.SectionName));
        services.PostConfigure<AiUsageOptions>(o => o.PurgeEnabled = configuration.GetValue("BackgroundJobs:Enabled", true));
        services.AddSingleton<AiUsageQueue>();
        services.AddTransient<IAiUsageTracker, AiUsageTracker>();
        services.AddTransient<IAiOperationTracker, AiUsageTracker>();
        services.AddSingleton<IAiFeatureCatalog, AiFeatureCatalog>();
        services.AddHostedService<AiUsageWriter>();
        services.AddScoped<ICatalogDocumentReader, CatalogDocumentReader>();
        // Text AI (catalog, placement, assignment feedback) runs on Gemini; see AiTextProviderRegistration.
        AiTextProviderRegistration.Add(services);
        services.AddHttpClient<IAiPersonalizationService, GeminiPersonalizationService>(
            (sp, client) =>
            {
                var opts = sp.GetRequiredService<IOptions<GeminiOptions>>().Value;
                client.Timeout = TimeSpan.FromSeconds(opts.TimeoutSeconds);
            })
            .AddAiUsageHandler(null, readGeminiUsage: true);
        // The two practice question sets reuse the Gemini AI Practice service.
        AiTextProviderRegistration.AddPractice(services);

        // Self-hosted pronunciation-service (Wav2Vec2 GOP). Best-effort: failures return null.
        services.Configure<PronunciationServiceOptions>(configuration.GetSection(PronunciationServiceOptions.SectionName));
        services.AddHttpClient<IPronunciationAssessmentService, PronunciationAssessmentService>(
            (sp, client) =>
            {
                var opts = sp.GetRequiredService<IOptions<PronunciationServiceOptions>>().Value;
                opts.ConfigureClient(client);
                client.Timeout = TimeSpan.FromSeconds(opts.TimeoutSeconds);
            })
            .ConfigurePrimaryHttpMessageHandler(sp => new SocketsHttpHandler
            {
                // A stopped service is noticed within seconds, not after the whole request timeout.
                ConnectTimeout = TimeSpan.FromSeconds(
                    Math.Max(1, sp.GetRequiredService<IOptions<PronunciationServiceOptions>>().Value.ConnectTimeoutSeconds))
            })
            .AddAiUsageHandler(AiFeature.PronunciationScoring, readGeminiUsage: false);
        // Shared health state, so every scoring call backs off together while the service is down.
        services.AddSingleton<PronunciationServiceCircuit>();
        // The same service also speaks the AI Speaking replies (Edge TTS); the backend passes the audio through.
        services.AddHttpClient<ISpeechSynthesisService, PronunciationSpeechSynthesisService>(
            (sp, client) =>
            {
                var opts = sp.GetRequiredService<IOptions<PronunciationServiceOptions>>().Value;
                opts.ConfigureClient(client);
                // Time to the first audio byte only: the body is streamed after the headers arrive.
                client.Timeout = TimeSpan.FromSeconds(Math.Max(5, opts.TimeoutSeconds));
            })
            .ConfigurePrimaryHttpMessageHandler(sp => new SocketsHttpHandler
            {
                ConnectTimeout = TimeSpan.FromSeconds(
                    Math.Max(1, sp.GetRequiredService<IOptions<PronunciationServiceOptions>>().Value.ConnectTimeoutSeconds))
            })
            .AddAiUsageHandler(AiFeature.SpeechSynthesis, readGeminiUsage: false);

        // Listening practice: the curated videos with their transcripts; Gemini writes each level's questions.
        services.AddSingleton<IListeningVideoLibrary, ListeningVideoLibrary>();
        // Quizzes are not saved: their answer keys travel with them, protected by Data Protection.
        services.AddDataProtection();
        services.AddSingleton<IListeningAnswerKeyProtector, ListeningAnswerKeyProtector>();
        // Mistake-review sets are not saved either: their answer keys travel with them the same way.
        services.AddSingleton<IWorkoutAnswerKeyProtector, WorkoutAnswerKeyProtector>();
        services.AddSingleton<IWorkoutFirstAnswers, WorkoutFirstAnswers>();
        AiTextProviderRegistration.AddListening(services);
        // Self-study AI questions: off unless SelfStudyAi:Enabled is true.
        SelfStudyAiRegistration.Add(services, configuration);
        // Reads that every start of a set needs are kept warm in the background (see SelfStudyBankWarmer).
        if (configuration.GetValue("SelfStudy:BankWarmer:Enabled", true)) services.AddHostedService<SelfStudyBankWarmer>();
        // Adaptive placement retake cooldown: defaults to 5 days; set AdaptivePlacement:RetakeCooldownDays=0 in local dev if needed.
        var retakeCooldownDays = Math.Max(0,
            configuration.GetValue<int?>("AdaptivePlacement:RetakeCooldownDays")
            ?? Application.Features.AdaptivePlacement.AdaptivePlacementPolicy.RetakeCooldownDays);
        services.AddSingleton(
            new Application.Features.AdaptivePlacement.AdaptivePlacementPolicy.RuntimeCooldown(
                TimeSpan.FromDays(retakeCooldownDays)));

        // Per-session caches (e.g. the student's AI context during a speaking call).
        services.AddMemoryCache();
        services.AddSingleton<IStudentAiContextCache, StudentAiContextCache>();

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
        services.AddScoped<IProfileAvatarStorage>(provider => provider.GetRequiredService<CloudflareR2StorageService>());
        services.AddScoped<IExerciseSourceReader, ExerciseSourceReader>();
        services.AddScoped<IAssetReconciliationService, AssetReconciliationService>();
        services.AddSingleton<ISubmissionAiFeedbackNotifier, SubmissionAiFeedbackNotifier>();
        // Explicit opt-out for isolated smoke tests/staging; normal operation stays enabled.
        var backgroundJobsEnabled = configuration.GetValue("BackgroundJobs:Enabled", true);
        if (backgroundJobsEnabled)
        {
            services.AddHostedService<AssignmentFileDeletionWorker>();
            services.AddHostedService<AttendanceFinalizationWorker>();
            services.AddHostedService<RefreshTokenCleanupWorker>();
            services.AddHostedService<AssistantConversationRetentionWorker>();
            services.AddHostedService<ScheduledAssignmentWorker>();
            services.AddHostedService<AttendanceExportWorker>();
            services.AddHostedService<SubmissionAiFeedbackWorker>();
            if (configuration.GetValue("AuditArchive:Enabled", true))
            {
                services.AddHostedService<AuditLogArchiveWorker>();
            }
            services.AddHostedService<ExerciseTopicTaggingWorker>();
        }

        // Pronunciation (GOP) scoring runs off the speaking-turn request path. It is part of AI
        // Speaking, not a maintenance job: the turn request feeds the queue and the report waits on
        // it, so it follows PronunciationService:Enabled rather than BackgroundJobs:Enabled (which
        // Development turns off). With scoring off there is no worker, so jobs are dropped instead
        // of left waiting.
        var pronunciationScoringEnabled = configuration.GetValue(
            $"{PronunciationServiceOptions.SectionName}:{nameof(PronunciationServiceOptions.Enabled)}", true);
        if (pronunciationScoringEnabled)
        {
            services.AddSingleton<PronunciationScoringQueue>();
            services.AddSingleton<IPronunciationScoringQueue>(provider => provider.GetRequiredService<PronunciationScoringQueue>());
            services.AddHostedService<PronunciationScoringWorker>();
        }
        else
        {
            services.AddSingleton<IPronunciationScoringQueue, DisabledPronunciationScoringQueue>();
        }

        // SMTP email. Development and hosts without background jobs may boot without it
        // (SmtpEmailService throws a clear error at send-time). A real host that runs the outbox
        // worker must have it: activation and password-reset links only arrive by email, and the
        // API answers those requests with a generic success, so a missing SMTP setup would fail
        // silently for every user.
        services.Configure<SmtpOptions>(configuration.GetSection(SmtpOptions.SectionName));
        var smtp = configuration.GetSection(SmtpOptions.SectionName).Get<SmtpOptions>() ?? new SmtpOptions();
        if (!environment.IsDevelopment()
            && configuration.GetValue("BackgroundJobs:Enabled", true)
            && !smtp.IsConfigured)
        {
            throw new InvalidOperationException(
                "SMTP is not configured for this environment. Set Smtp__Host, Smtp__Username and Smtp__Password, "
                + "or set BackgroundJobs__Enabled=false for a host that must not send email.");
        }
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

    /// <summary>
    /// Keeps one API host inside a small shared database pooler. The Supabase session pooler allows only 15 clients for
    /// every developer and worker together, while Npgsql would otherwise open up to 100 per process (EMAXCONNSESSION).
    /// Applies only the limits configured under <c>Database:</c>, and never overrides a value written in the
    /// connection string itself, so deployments that set nothing keep their current behaviour.
    /// </summary>
    internal static string? ApplyPoolLimits(string? connectionString, IConfiguration configuration)
    {
        if (string.IsNullOrWhiteSpace(connectionString)) return connectionString;
        var maxPoolSize = configuration.GetValue<int?>("Database:MaxPoolSize");
        // Connections kept open even when idle, so a request after a pause does not wait about a second for a new one.
        var minPoolSize = configuration.GetValue<int?>("Database:MinPoolSize");
        var idleLifetime = configuration.GetValue<int?>("Database:ConnectionIdleLifetimeSeconds");
        // TCP keepalive stops the pooler and NAT routers from silently dropping an idle pooled connection.
        var keepAlive = configuration.GetValue<int?>("Database:KeepAliveSeconds");
        if (maxPoolSize is not > 0 && minPoolSize is not > 0 && idleLifetime is not > 0 && keepAlive is not > 0) return connectionString;
        try
        {
            var written = new DbConnectionStringBuilder { ConnectionString = connectionString };
            var builder = new NpgsqlConnectionStringBuilder(connectionString);
            if (maxPoolSize is > 0 && !written.ContainsKey("Maximum Pool Size") && !written.ContainsKey("MaxPoolSize"))
                builder.MaxPoolSize = maxPoolSize.Value;
            if (minPoolSize is > 0 && !written.ContainsKey("Minimum Pool Size") && !written.ContainsKey("MinPoolSize"))
                builder.MinPoolSize = Math.Min(minPoolSize.Value, builder.MaxPoolSize);
            if (idleLifetime is > 0 && !written.ContainsKey("Connection Idle Lifetime") && !written.ContainsKey("ConnectionIdleLifetime"))
                builder.ConnectionIdleLifetime = idleLifetime.Value;
            if (keepAlive is > 0 && !written.ContainsKey("Keepalive") && !written.ContainsKey("Keep Alive") && !written.ContainsKey("KeepAlive"))
                builder.KeepAlive = keepAlive.Value;
            return builder.ConnectionString;
        }
        catch (ArgumentException)
        {
            // Not a key/value connection string; leave it exactly as configured.
            return connectionString;
        }
    }
}
