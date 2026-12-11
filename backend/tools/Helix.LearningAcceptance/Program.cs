// Opt-in live acceptance of the student learning flow: Learning Hub, proficiency profile, self-study and the daily plan, on the real
// API and a disposable PostgreSQL database. Never seeds or migrates the project database. See README.md.
using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using dotenv.net;
using Helix.API.Controllers;
using Helix.API.DependencyInjection;
using Helix.API.Extensions;
using Helix.API.Middlewares;
using Helix.Application;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Application.Features.QuestionCatalog.Queries;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure;
using Helix.Infrastructure.Persistence;
using Helix.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;

if (!args.Contains("--verify") && !args.Contains("--serve"))
{
    Console.WriteLine("Opt in with --verify or --serve. Creates and removes only a fresh disposable PostgreSQL database.");
    return;
}

const string ApiOrigin = "http://127.0.0.1:4256";
var directory = new DirectoryInfo(Directory.GetCurrentDirectory());
while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "backend", "Helix.slnx"))) directory = directory.Parent;
var root = directory?.FullName ?? throw new InvalidOperationException("Repository root not found.");
DotEnv.Load(new DotEnvOptions(envFilePaths: [Environment.GetEnvironmentVariable("HELIX_ACCEPTANCE_ENV") ?? Path.Combine(root, "backend/.env")]));
var configuration = new ConfigurationBuilder().AddJsonFile(Path.Combine(root, "backend/src/Helix.API/appsettings.json")).AddEnvironmentVariables().Build();
var sourceConnection = configuration.GetConnectionString("DefaultConnection") ?? throw new InvalidOperationException("Missing database configuration.");
var database = "helix_learning_verify_" + Guid.NewGuid().ToString("N")[..12];
var isolated = new NpgsqlConnectionStringBuilder(sourceConnection) { Database = database, MaxPoolSize = 20, Pooling = true }.ConnectionString;
var created = false;
WebApplication? app = null;
using var finish = new CancellationTokenSource(TimeSpan.FromMinutes(45));
var finishKey = Convert.ToHexString(RandomNumberGenerator.GetBytes(24));
var writer = new ScriptedWriter();
try
{
    await Ddl(true);
    created = true;
    Console.WriteLine("Created owned disposable database: " + database);
    var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Acceptance" });
    builder.WebHost.UseUrls(ApiOrigin);
    builder.Configuration.AddConfiguration(configuration).AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["ConnectionStrings:DefaultConnection"] = isolated,
        ["Jwt:Secret"] = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)),
        ["RateLimiting:Auth:PermitLimit"] = "200",
        // The AI path of self-study runs for real (queue, worker, job, catalog writer, triggers) with a scripted writer, judge and
        // reviewer below: no network call, no cost, nothing outside this disposable database.
        ["SelfStudyAi:Enabled"] = "true",
        ["SelfStudyAi:Model"] = "scripted-writer",
        ["SelfStudyAi:JudgeModel"] = "scripted-judge",
        // No Gemini key: every other AI feature reports itself as not configured instead of calling the provider.
        ["Gemini:ApiKey"] = "",
        ["Gemini:FeedbackApiKey"] = "",
        ["BackgroundJobs:Enabled"] = "false",
        // The learning flow stores no file. Storage points at a closed loopback port, so nothing can reach the real bucket.
        ["R2:AccessKeyId"] = "acceptance-unused",
        ["R2:SecretAccessKey"] = "acceptance-unused",
        ["R2:Endpoint"] = "http://127.0.0.1:9",
        ["R2:BucketName"] = "acceptance-unused",
        ["R2:PublicUrl"] = "http://127.0.0.1:9",
    });
    builder.Logging.ClearProviders();
    builder.Services.AddApplicationServices();
    builder.Services.AddInfrastructureServices(builder.Configuration, builder.Environment);
    builder.Services.AddApiServices();
    builder.Services.AddRateLimitingPolicy(builder.Configuration);
    builder.Services.AddSignalR();
    builder.Services.AddScoped<INotificationRealtimeService, Helix.API.Services.NotificationRealtimeService>();
    builder.Services.AddControllers().AddApplicationPart(typeof(StudentSelfStudyController).Assembly)
        .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
    // Never run mail, import, cleanup or other workers; only the self-study AI worker under test.
    builder.Services.RemoveAll<IHostedService>();
    builder.Services.AddHostedService<SelfStudyAiWorker>();
    builder.Services.RemoveAll<ISelfStudyQuestionWriter>();
    builder.Services.AddSingleton<ISelfStudyQuestionWriter>(writer);
    builder.Services.RemoveAll<ISelfStudyOptionJudge>();
    builder.Services.AddSingleton<ISelfStudyOptionJudge>(new ScriptedJudge());
    builder.Services.RemoveAll<ICatalogAiReviewer>();
    builder.Services.AddSingleton<ICatalogAiReviewer>(new ScriptedReviewer());
    app = builder.Build();

    // ---- 1. Accounts, the shared catalogs, a placement bank and a self-study bank, made with the application's own handlers.
    var password = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)) + "a!";
    User coordinator, fresh, resume, placed, placedAi;
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        await db.Database.MigrateAsync();
        foreach (var skill in AdaptivePlacementPolicy.Skills.Concat(AdaptivePlacementPolicy.DeferredSkills))
            if (!await db.SkillAreas.AnyAsync(s => s.Name == skill)) db.SkillAreas.Add(new SkillArea { Name = skill });
        var hash = BCrypt.Net.BCrypt.HashPassword(password, 10);
        User Actor(string name, UserRole role) => new()
        {
            FullName = "Learning Verify " + name, Email = "learning-" + name.ToLowerInvariant() + "-" + Guid.NewGuid().ToString("N")[..8] + "@acceptance.invalid",
            PasswordHash = hash, Role = role, Status = UserStatus.Active,
        };
        coordinator = Actor("Coordinator", UserRole.Coordinator);
        fresh = Actor("Fresh", UserRole.Student);
        resume = Actor("Resume", UserRole.Student);
        placed = Actor("Placed", UserRole.Student);
        placedAi = Actor("Ai", UserRole.Student);
        db.Users.AddRange(coordinator, fresh, resume, placed, placedAi);
        await db.SaveChangesAsync();
    }
    var actor = new FixtureActor(coordinator.Id);
    async Task<T> With<T>(Func<ApplicationDbContext, Task<T>> work)
    {
        using var scope = app.Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<ApplicationDbContext>());
    }
    await With(async db => { await new InitializeCatalogsHandler(db, actor).Handle(new(), default); return 0; });
    var lookups = await With(db => new GetCatalogLookupsHandler(db, actor).Handle(new(), default));
    var watch = Stopwatch.StartNew();

    // Placement: every level for Grammar, Vocabulary and Reading. Option A is always right, B always wrong (as the native v3 suite).
    string[] levels = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"];
    foreach (var skill in AdaptivePlacementPolicy.Skills)
    foreach (var level in levels)
    {
        var area = lookups.Skills.Single(x => x.SkillCode == skill);
        CatalogQuestionInput Question(int number) => new()
        {
            BankType = BankType.Placement, SkillCode = skill, SkillAreaId = area.SkillAreaId, TargetCefr = level, DetailLabel = "Fixture detail",
            Prompt = $"{skill} {level} fixture {number}: choose the stated opening time.",
            Options = [new("A", "Eight o'clock.", 0, true), new("B", "Nine o'clock.", 1, false)],
            Explanation = new("The notice explicitly states eight o'clock."),
        };
        if (skill is "Grammar" or "Vocabulary")
            for (var n = 1; n <= 4; n++)
                await ApprovePlacement(await With(db => new SaveCatalogQuestionHandler(db, actor).Handle(new(Question(n)), default)));
        else
            for (var setIndex = 0; setIndex < 2; setIndex++)
            {
                var set = new CatalogSetInput
                {
                    BankType = BankType.Placement, SkillCode = skill, SkillAreaId = area.SkillAreaId, Title = $"{skill} {level} {setIndex}",
                    Stimulus = new(skill, $"{skill} {level}", $"{skill} {level} engineering fixture {setIndex}: The study room opens at eight o'clock.", null, null, null, 0),
                    Questions = [Question(setIndex * 2 + 1), Question(setIndex * 2 + 2)],
                };
                await ApprovePlacement(await With(db => new SaveCatalogSetHandler(db, actor).Handle(new(set), default)));
            }
    }
    var policy = new PlacementPolicyInput("A2", levels, 24, 40, 8, 30, 2, 4, 75, 50, 3);
    var published = await With(db => new PublishPlacementPolicyHandler(db, actor).Handle(new(policy, null), default));
    Require(published.Algorithm == AdaptivePlacementPolicy.AlgorithmV3, "The fixture placement policy was not published as v3.");
    await With(db => new ActivatePlacementHandler(db, actor).Handle(new(published.PublishedId!.Value), default));

    // Self-study: approved Grammar and Vocabulary at PreA1 and A1, made and approved the way coordinators do. Grammar has six per level, so
    // a first Grammar session leaves fewer unseen questions than the AI threshold and the AI path starts.
    foreach (var (skill, level, items) in SelfStudyContent.All)
    {
        var area = lookups.Skills.Single(x => x.SkillCode == skill);
        foreach (var item in items)
        {
            var input = new CatalogQuestionInput
            {
                BankType = BankType.Practice, SkillAreaId = area.SkillAreaId, SkillCode = skill, Type = QuestionType.SingleChoice,
                Prompt = item.Prompt, TargetCefr = level, DetailLabel = item.Label,
                Options = [new("A", item.Right, 0, true), new("B", item.Wrong[0], 1, false), new("C", item.Wrong[1], 2, false), new("D", item.Wrong[2], 3, false)],
                Explanation = new(item.Why),
            };
            var saved = await With(db => new SaveCatalogQuestionHandler(db, actor).Handle(new(input), default));
            await With(db => new ApproveCatalogEntryHandler(db, actor).Handle(new(BankType.Practice, saved.EntryId, saved.UpdatedAt, 0, null, SkipAiCheck: true), default));
        }
    }
    Console.WriteLine($"Fixture content approved in {watch.Elapsed.TotalSeconds:F1} s (placement bank, self-study bank).");

    app.UseMiddleware<ExceptionHandlingMiddleware>();
    app.UseRateLimiter();
    app.UseAuthentication();
    app.UseAuthorization();
    app.MapControllers();
    app.MapHub<Helix.API.Hubs.NotificationHub>("/hubs/notifications");
    var fixture = new JsonObject();
    app.MapGet("/acceptance/fixture", () => Results.Text(fixture.ToJsonString(), "application/json"));
    app.MapPost("/acceptance/finish", (HttpRequest request) =>
    {
        if (request.Headers["X-Acceptance-Key"] != finishKey) return Results.Unauthorized();
        finish.Cancel();
        return Results.Ok();
    });
    await app.StartAsync();

    // ---- 2. The students, through the real API.
    using var http = new HttpClient { BaseAddress = new Uri(ApiOrigin), Timeout = TimeSpan.FromSeconds(60) };
    string Token(User who)
    {
        using var scope = app.Services.CreateScope();
        return scope.ServiceProvider.GetRequiredService<ITokenService>().GenerateAccessToken(who.Id, who.Email, who.Role.ToString(), who.SecurityVersion);
    }
    async Task<JsonNode?> Call(HttpMethod method, string path, string token, object? body = null)
    {
        using var request = new HttpRequestMessage(method, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null) request.Content = JsonContent.Create(body);
        using var response = await http.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        if (response.StatusCode != HttpStatusCode.OK)
            throw new InvalidOperationException($"ASSERT: {method} {path} answered {(int)response.StatusCode}: {text[..Math.Min(400, text.Length)]}");
        return text.Length == 0 ? null : JsonNode.Parse(text);
    }
    var tokens = new[] { fresh, resume, placed, placedAi }.ToDictionary(s => s.Id, Token);

    // Every student owns a dolphin, so the pond adoption guide does not stand in front of the pages under test.
    foreach (var student in new[] { fresh, resume, placed, placedAi })
        await Call(HttpMethod.Post, "/api/student/pond/adopt", tokens[student.Id], new { species = "bottlenose", name = "Phin" });

    // A placement test answered through the API: always option B (wrong), so the learner sits at the bottom.
    async Task<JsonNode> TakePlacement(User student, int? stopAfter = null)
    {
        var state = (await Call(HttpMethod.Post, "/api/AdaptivePlacement/start", tokens[student.Id]))!;
        var answered = 0;
        while (state["status"]!.GetValue<string>() == "Running" && (stopAfter is null || answered < stopAfter))
        {
            var block = state["block"]!;
            var answers = block["questions"]!.AsArray().Select(q => new
            {
                itemId = q!["itemId"]!.GetValue<long>(),
                optionKeys = new[] { q["options"]!.AsArray().Select(o => o!["optionKey"]!.GetValue<string>()).Contains("B") ? "B" : q["options"]![0]!["optionKey"]!.GetValue<string>() },
            }).ToArray();
            state = (await Call(HttpMethod.Post, $"/api/AdaptivePlacement/attempts/{state["attemptId"]!.GetValue<long>()}/next", tokens[student.Id],
                new { blockId = block["id"]!.GetValue<long>(), expectedRevision = state["revision"]!.GetValue<long>(), answers }))!;
            answered += answers.Length;
            Require(answered <= 60, "A placement test did not end within 60 answers.");
        }
        return state;
    }
    watch.Restart();
    var placedState = await TakePlacement(placed);
    var aiState = await TakePlacement(placedAi);
    var openState = await TakePlacement(resume, stopAfter: 3);
    Require(placedState["status"]!.GetValue<string>() != "Running" && aiState["status"]!.GetValue<string>() != "Running", "A full placement test did not finish.");
    Require(openState["status"]!.GetValue<string>() == "Running", "The resume fixture's test was not left open.");
    Console.WriteLine($"Three placement tests through the API in {watch.Elapsed.TotalSeconds:F1} s.");

    // ---- 3. What the API tells each student: the same rules the browser check then looks for on screen.
    async Task<JsonNode> Recommendations(User student) => (await Call(HttpMethod.Get, "/api/student/self-study/recommendations", tokens[student.Id]))!;
    async Task<JsonNode> Availability(User student) => (await Call(HttpMethod.Get, "/api/AdaptivePlacement/availability", tokens[student.Id]))!;
    string First(JsonNode recommendations, string field) => recommendations["items"]![0]![field]!.GetValue<string>();

    var freshRecs = await Recommendations(fresh);
    Require(First(freshRecs, "kind") == "Placement" && First(freshRecs, "reason") == "PlacementNeeded",
        "A student with no placement was not sent to the placement test first: " + freshRecs["items"]!.ToJsonString());
    Require(freshRecs["selfStudyAvailable"]!.GetValue<bool>() && freshRecs["aiEnabled"]!.GetValue<bool>(),
        "Self-study was not available, or AI was not reported on, for the fresh student.");
    var resumeRecs = await Recommendations(resume);
    Require(First(resumeRecs, "kind") == "Placement" && First(resumeRecs, "reason") == "PlacementInProgress",
        "A student with an open placement test was not asked to continue it: " + resumeRecs["items"]!.ToJsonString());
    var resumeAvailability = await Availability(resume);
    Require(resumeAvailability["resumeAttemptId"]?.GetValue<long>() == openState["attemptId"]!.GetValue<long>(), "The open test is not offered for resuming.");

    var placedRecs = await Recommendations(placed);
    var placedAvailability = await Availability(placed);
    var placedLevel = placedAvailability["currentLevel"]?.GetValue<string>();
    Require(placedLevel is "PreA1" or "A1", $"A learner who answered everything wrong was placed at {placedLevel ?? "no level"}.");
    Require(placedAvailability["retakeAvailableAt"] is not null && placedRecs["retakeAvailableAt"] is not null,
        "The retake wait after a saved result is not reported.");
    Require(First(placedRecs, "target") == "self-study" && First(placedRecs, "kind") == "Practice",
        "A placed student waiting for the retake was not offered practice first: " + placedRecs["items"]!.ToJsonString());
    var placedSkill = First(placedRecs, "skill");
    var plan = (await Call(HttpMethod.Get, "/api/student/self-study/daily-plan", tokens[placed.Id]))!;
    Require(plan["ready"]!.GetValue<bool>() && plan["steps"]!.AsArray().Count >= 1 && plan["doneCount"]!.GetValue<int>() == 0,
        "Today's plan is not ready with at least one open step: " + plan.ToJsonString());
    var planAgain = (await Call(HttpMethod.Get, "/api/student/self-study/daily-plan", tokens[placed.Id]))!;
    Require(planAgain["steps"]!.ToJsonString() == plan["steps"]!.ToJsonString(), "Today's plan changed between two reads.");
    Require(plan["steps"]![0]!["skill"]!.GetValue<string>() == placedSkill,
        $"The plan's first step ({plan["steps"]![0]!["skill"]}) does not follow the Hub's first recommendation ({placedSkill}).");
    Console.WriteLine($"PASS API: fresh -> PlacementNeeded, open test -> PlacementInProgress, placed at {placedLevel} -> practise {placedSkill} " +
                      $"(retake from {placedAvailability["retakeAvailableAt"]}); today's plan has {plan["steps"]!.AsArray().Count} step(s) and starts with {placedSkill}.");

    // ---- 4. The AI path of self-study, switched on: a first Grammar session leaves few unseen questions, the worker writes drafts in the
    //         background (scripted writer), and the next session serves them with the AI label.
    var aiToken = tokens[placedAi.Id];
    var firstSession = (await Call(HttpMethod.Post, "/api/student/self-study/sessions", aiToken, new { skill = "Grammar" }))!;
    Require(firstSession["items"]!.AsArray().All(i => i!["source"]!.GetValue<string>() == "Approved"), "A first session served something other than approved questions.");
    var deadline = DateTime.UtcNow.AddSeconds(90);
    long savedDrafts = 0;
    while (DateTime.UtcNow < deadline)
    {
        savedDrafts = await With(db => db.Database.SqlQuery<long>(
            $"SELECT count(*) AS \"Value\" FROM question_content_versions v JOIN content_jobs j ON j.id = v.content_job_id WHERE j.kind = 'SelfStudyAi' AND j.requested_by = {placedAi.Id}").SingleAsync());
        if (savedDrafts > 0) break;
        await Task.Delay(500);
    }
    Require(savedDrafts > 0, "The background worker saved no AI draft within 90 seconds of a session that left too few unseen questions.");
    foreach (var item in firstSession["items"]!.AsArray())
        await Call(HttpMethod.Post, $"/api/student/self-study/sessions/{firstSession["id"]!.GetValue<long>()}/items/{item!["id"]!.GetValue<long>()}/answer", aiToken,
            new { selectedKeys = new[] { item["options"]![0]!["key"]!.GetValue<string>() } });
    var aiSession = (await Call(HttpMethod.Post, "/api/student/self-study/sessions", aiToken, new { skill = "Grammar" }))!;
    var aiItems = aiSession["items"]!.AsArray().Count(i => i!["source"]!.GetValue<string>() == "AiDraft");
    Require(aiItems > 0, "The session after the AI job served no AI question: " + aiSession["items"]!.ToJsonString());
    var jobs = await With(db => db.Database.SqlQuery<string>(
        $"SELECT string_agg(status, ',' ORDER BY id) AS \"Value\" FROM content_jobs WHERE kind = 'SelfStudyAi' AND requested_by = {placedAi.Id}").SingleAsync());
    Console.WriteLine($"PASS API: self-study AI on: worker jobs [{jobs}], {savedDrafts} draft(s) saved, next session serves {aiItems} AI question(s) of {aiSession["items"]!.AsArray().Count}; " +
                      $"writer called {writer.Calls} time(s).");

    fixture["password"] = password;
    fixture["finishKey"] = finishKey;
    JsonObject Person(User who) => new() { ["email"] = who.Email, ["id"] = who.Id };
    fixture["fresh"] = Person(fresh);
    fixture["resume"] = Person(resume);
    fixture["placed"] = Person(placed);
    fixture["placedAi"] = Person(placedAi);
    fixture["placedLevel"] = placedLevel;
    fixture["placedSkill"] = placedSkill;
    fixture["aiSessionId"] = aiSession["id"]!.GetValue<long>();
    fixture["aiItems"] = aiItems;
    Console.WriteLine("LEARNING_API_ACCEPTANCE_PASSED (real PostgreSQL, JWT/controllers, adaptive placement v3, recommendations, daily plan, self-study AI worker)");
    if (args.Contains("--serve"))
    {
        Console.WriteLine($"LEARNING_ACCEPTANCE_READY {ApiOrigin} (loopback disposable fixtures; expires after 45 minutes)");
        try { await Task.Delay(Timeout.Infinite, finish.Token); } catch (OperationCanceledException) { }
    }

    async Task ApprovePlacement(CatalogMutationResult saved)
    {
        var check = await With(db => new CheckCatalogEntryHandler(db, actor, new ScriptedReviewer()).Handle(new(BankType.Placement, saved.EntryId), default));
        Require(check.ExecutionStatus == "Succeeded" && !check.Findings.Any(f => f.Severity == "blocker"), "Fixture placement content failed authoring checks.");
        await With(db => new ApproveCatalogEntryHandler(db, actor).Handle(new(BankType.Placement, saved.EntryId, saved.UpdatedAt, check.Id, "Engineering fixture only."), default));
    }
}
catch (Exception failure)
{
    Console.Error.WriteLine("Learning acceptance failed: " + failure.GetType().Name + "; SQLSTATE=" + (failure.GetBaseException() as PostgresException)?.SqlState);
    Console.Error.WriteLine(failure.Message.StartsWith("ASSERT:", StringComparison.Ordinal) ? failure.Message : failure.ToString());
    if (failure.GetBaseException() is PostgresException postgresFailure) Console.Error.WriteLine("PostgreSQL diagnostic: " + postgresFailure.MessageText);
    Environment.ExitCode = 1;
}
finally
{
    if (app is not null)
    {
        await app.StopAsync();
        await app.DisposeAsync();
    }
    if (created)
    {
        NpgsqlConnection.ClearPool(new NpgsqlConnection(isolated));
        try
        {
            await Ddl(false);
            Console.WriteLine("Owned disposable database removed. No project records touched.");
        }
        catch (Exception cleanup)
        {
            Environment.ExitCode = 1;
            Console.Error.WriteLine($"Could not remove the owned database {database}: {cleanup.Message}");
        }
    }
}

async Task Ddl(bool create)
{
    var admin = new NpgsqlConnectionStringBuilder(sourceConnection) { Database = "postgres", Pooling = false }.ConnectionString;
    await using var connection = new NpgsqlConnection(admin);
    await connection.OpenAsync();
    await using var command = new NpgsqlCommand(create ? $"CREATE DATABASE \"{database}\"" : $"DROP DATABASE IF EXISTS \"{database}\" WITH (FORCE)", connection);
    await command.ExecuteNonQueryAsync();
}

static void Require(bool condition, string message)
{
    if (!condition) throw new InvalidOperationException("ASSERT: " + message);
}

sealed class FixtureActor(long id) : ICurrentUserService
{
    public string? UserId => id.ToString(System.Globalization.CultureInfo.InvariantCulture);
    public string? Email => null;
    public bool IsAuthenticated => true;
    public string? IpAddress => null;
    public string? UserAgent => null;
}

/// <summary>Finds nothing wrong: the fixture content is plain and the check under test is the self-study gate, not the reviewer.</summary>
sealed class ScriptedReviewer : ICatalogAiReviewer
{
    public Task<CatalogAiCheckResult> ReviewAsync(IReadOnlyList<CatalogReviewQuestion> questions, CancellationToken cancellationToken = default) =>
        Task.FromResult(new CatalogAiCheckResult("Succeeded", "scripted-reviewer", "test-v1", []));
}

/// <summary>Writes Grammar questions from a fixed pool, five new ones per call, as the real writer is asked to.</summary>
sealed class ScriptedWriter : ISelfStudyQuestionWriter
{
    private int _next;
    public int Calls;

    public Task<SelfStudyWriteResult> WriteAsync(SelfStudyWriteRequest request, CancellationToken cancellationToken = default)
    {
        Interlocked.Increment(ref Calls);
        var questions = new List<SelfStudyWrittenQuestion>();
        for (var i = 0; i < request.Count; i++)
        {
            var (prompt, right, wrong) = SelfStudyContent.WriterPool[Interlocked.Increment(ref _next) % SelfStudyContent.WriterPool.Length];
            questions.Add(new SelfStudyWrittenQuestion(prompt, [right, .. wrong], right, request.Labels.FirstOrDefault() ?? "Present simple",
                "Đáp án đúng theo ngữ pháp của câu.", ""));
        }
        return Task.FromResult(new SelfStudyWriteResult("Succeeded", "scripted-writer", "self-study-writer-scripted", questions));
    }
}

/// <summary>Accepts exactly the sentences that put the intended answer in the blank.</summary>
sealed class ScriptedJudge : ISelfStudyOptionJudge
{
    private static readonly HashSet<string> Right = SelfStudyContent.WriterPool
        .Select(q => q.Prompt.Replace("___", q.Right, StringComparison.Ordinal)).ToHashSet(StringComparer.Ordinal);

    public Task<SelfStudyJudgeResult> JudgeAsync(IReadOnlyList<SelfStudyJudgedSentence> sentences, CancellationToken cancellationToken = default) =>
        Task.FromResult(new SelfStudyJudgeResult("Succeeded", "scripted-judge", "test-v1", sentences.ToDictionary(s => s.Id, s => Right.Contains(s.Sentence))));
}

sealed record BankItem(string Prompt, string Right, string[] Wrong, string Label, string Why);

static class SelfStudyContent
{
    private static BankItem G(string prompt, string right, string w1, string w2, string w3, string label) =>
        new(prompt, right, [w1, w2, w3], label, "Câu này dùng \"" + right + "\" theo đúng ngữ pháp.");
    private static BankItem V(string prompt, string right, string w1, string w2, string w3) =>
        new(prompt, right, [w1, w2, w3], "Everyday words", "Từ \"" + right + "\" hợp nghĩa nhất với câu.");

    public static readonly (string Skill, string Level, BankItem[] Items)[] All =
    [
        ("Grammar", "PreA1",
        [
            G("My sister ___ a teacher.", "is", "are", "am", "be", "Be"),
            G("I ___ two brothers and one sister.", "have", "has", "having", "haves", "Have"),
            G("This is ___ apple.", "an", "a", "these", "those", "Articles"),
            G("They ___ from Vietnam.", "are", "is", "am", "be", "Be"),
            G("He ___ milk every morning.", "drinks", "drink", "drinking", "drinked", "Present simple"),
            G("Where ___ my pencil case?", "is", "are", "am", "be", "Be"),
        ]),
        ("Grammar", "A1",
        [
            G("She ___ to the park yesterday afternoon.", "went", "go", "goes", "going", "Past simple"),
            G("There ___ a small cat under the table.", "is", "are", "be", "am", "There is"),
            G("Can you ___ me the salt, please?", "pass", "passes", "passing", "passed", "Modal verbs"),
            G("My father ___ coffee in the evening.", "doesn't drink", "don't drink", "not drink", "isn't drink", "Present simple"),
            G("Look! The baby ___ right now.", "is sleeping", "sleeps", "sleep", "slept", "Present continuous"),
            G("I ___ my homework last night.", "did", "do", "does", "doing", "Past simple"),
        ]),
        ("Vocabulary", "PreA1",
        [
            V("You read a ___ in the library.", "book", "spoon", "shoe", "cloud"),
            V("I drink ___ when I am thirsty.", "water", "bread", "paper", "chair"),
            V("We sleep in a ___ at night.", "bed", "cup", "bus", "pen"),
            V("A ___ says meow.", "cat", "cow", "duck", "horse"),
            V("I wear ___ on my feet.", "shoes", "hats", "gloves", "glasses"),
            V("You eat soup with a ___.", "spoon", "towel", "pillow", "ruler"),
            V("Monday comes just before ___.", "Tuesday", "Sunday", "Friday", "Saturday"),
            V("A ___ has four legs and barks.", "dog", "fish", "bird", "snake"),
            V("We use a ___ to write words.", "pen", "plate", "towel", "pillow"),
            V("Ten plus two is ___.", "twelve", "eleven", "twenty", "thirteen"),
            V("My mother's mother is my ___.", "grandmother", "aunt", "sister", "cousin"),
            V("Bananas are usually ___ when they are ripe.", "yellow", "purple", "black", "grey"),
        ]),
        ("Vocabulary", "A1",
        [
            V("I wash my hands with soap and ___.", "water", "sugar", "salt", "rice"),
            V("A doctor works in a ___.", "hospital", "bakery", "library", "garage"),
            V("We buy fresh bread at the ___.", "bakery", "post office", "bank", "pharmacy"),
            V("I take the ___ to go to school.", "bus", "bed", "door", "desk"),
            V("You need an ___ when it rains.", "umbrella", "orange", "egg", "ice cream"),
            V("I brush my ___ every morning.", "teeth", "ears", "knees", "elbows"),
            V("A ___ flies planes.", "pilot", "farmer", "chef", "nurse"),
            V("We see with our ___.", "eyes", "ears", "hands", "feet"),
            V("There are seven days in a ___.", "week", "month", "year", "minute"),
            V("Please turn off the ___ when you leave the room.", "light", "floor", "table", "wall"),
            V("A person who teaches in a school is a ___.", "teacher", "driver", "singer", "farmer"),
            V("You keep milk cold in the ___.", "fridge", "oven", "wardrobe", "bathtub"),
        ]),
    ];

    public static readonly (string Prompt, string Right, string[] Wrong)[] WriterPool =
    [
        ("My brother ___ football every Saturday.", "plays", ["play", "playing", "played"]),
        ("Look! The children ___ in the yard now.", "are playing", ["play", "plays", "played"]),
        ("We usually ___ to the cinema on Fridays.", "go", ["goes", "going", "went"]),
        ("She ___ her keys yesterday.", "lost", ["lose", "loses", "losing"]),
        ("How many apples ___ you want?", "do", ["does", "is", "are"]),
        ("I ___ a new bike last week.", "bought", ["buy", "buys", "buying"]),
        ("He ___ never been to London.", "has", ["have", "is", "are"]),
        ("Tom ___ taller than his little sister.", "is", ["are", "am", "be"]),
        ("Where ___ your parents live?", "do", ["does", "is", "are"]),
        ("I am good ___ drawing pictures.", "at", ["in", "on", "of"]),
        ("It ___ every day last month.", "rained", ["rains", "raining", "rain"]),
        ("Our teacher ___ us a story every Friday.", "tells", ["tell", "telling", "told"]),
        ("The shop opens ___ nine o'clock.", "at", ["in", "on", "to"]),
        ("Birds ___ in the sky.", "fly", ["flies", "flying", "flew"]),
        ("My grandparents ___ in a small village.", "live", ["lives", "living", "lived"]),
    ];
}
