// Opt-in live acceptance of the student learning flow: Learning Hub, proficiency profile, self-study, the daily plan, the server-graded
// mistake review and listening quiz, and a mistake said in calls that the review masters, on the real API and a disposable PostgreSQL
// database. Never seeds or migrates the project database. See README.md.
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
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
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.ClassExercises;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Application.Features.QuestionCatalog.Queries;
using Helix.Application.Features.SelfStudy;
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
var workoutWriter = new ScriptedWorkoutWriter();
var listeningWriter = new ScriptedListeningWriter();
var speakingPartner = new ScriptedSpeakingPartner();
var clock = new AcceptanceClock();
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
    // The mistake review and the listening quiz ask the AI for their questions. Scripted writers stand in, so the answer keys, the server's
    // grading, the mistake list and the ledger behind them run for real without a network call.
    builder.Services.RemoveAll<IPracticeQuestionGenerator>();
    builder.Services.AddSingleton<IPracticeQuestionGenerator>(workoutWriter);
    builder.Services.RemoveAll<IListeningQuizWriter>();
    builder.Services.AddSingleton<IListeningQuizWriter>(listeningWriter);
    // A speaking call asks the AI to answer each turn and to write the call's report with its mistakes. A scripted partner stands in, so the
    // mistake list, the suggestion and the review behind it run for real. The server's clock can move a day ahead: mastering a mistake takes
    // right answers on two different days.
    builder.Services.RemoveAll<IAiPersonalizationService>();
    builder.Services.AddSingleton<IAiPersonalizationService>(speakingPartner);
    builder.Services.RemoveAll<IDateTimeService>();
    builder.Services.AddSingleton<IDateTimeService>(clock);
    app = builder.Build();

    // ---- 1. Accounts, the shared catalogs, a placement bank and a self-study bank, made with the application's own handlers.
    var password = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)) + "a!";
    User coordinator, fresh, resume, placed, placedAi, reviewer, listener, speaker;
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
        reviewer = Actor("Review", UserRole.Student);
        listener = Actor("Listen", UserRole.Student);
        speaker = Actor("Speak", UserRole.Student);
        db.Users.AddRange(coordinator, fresh, resume, placed, placedAi, reviewer, listener, speaker);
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
    // For a request the API must refuse: only the status code matters.
    async Task<HttpStatusCode> StatusOf(HttpMethod method, string path, string token, object body)
    {
        using var request = new HttpRequestMessage(method, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        request.Content = JsonContent.Create(body);
        using var response = await http.SendAsync(request);
        return response.StatusCode;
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

    // ---- 5. The activities that stage 1 of the learning-profile plan moved to server grading (learning-profile-mechanism-plan.md, section 7):
    //         the mistake review and the listening quiz. Their questions come from the scripted writers; the answer keys, the grading, the
    //         mistake list, the ledger and the skill state are the application's own.
    watch.Restart();
    const string WorkoutSet = "/api/student/ai-practice/workout/mistakes";
    const string WorkoutSubmit = "/api/student/ai-practice/workout/submit-results";
    const string WorkoutCheck = "/api/student/ai-practice/workout/mistakes/check";
    var reviewToken = Token(reviewer);
    var listenToken = Token(listener);
    var seededAt = DateTimeOffset.UtcNow.AddDays(-2);
    async Task<JsonNode> StudentContext(string token) => (await Call(HttpMethod.Get, "/api/student/ai-practice/context", token))!;
    async Task<JsonNode?> SkillOf(string token, string skill) =>
        (await StudentContext(token))["skillLevels"]?.AsArray().FirstOrDefault(s => s!["skill"]!.GetValue<string>() == skill);
    async Task<List<StudentLearningEvidence>> LedgerOf(User student, string source) => await With(db => db.LearningEvidenceLedger.AsNoTracking()
        .Where(e => e.StudentId == student.Id && e.Source == source).OrderBy(e => e.Id).ToListAsync());
    async Task<LearningMemoryPayload> MemoryOf(User student) => await With(async db =>
        AiPracticeJson.Memory((await db.StudentAiMemories.AsNoTracking().SingleAsync(m => m.StudentId == student.Id)).LearningMemoryJson));

    // The reviewer's recorded mistakes, as a speaking call leaves them: three grammar ones (enough answers to score Grammar), one word mistake
    // (too few answers to score Vocabulary) and a weak sound, which a written review must leave to the spoken drill.
    AiRecordedMistakeItem Mistake(string type, string original, string corrected, string tag) => new()
    {
        MistakeType = type, OriginalExcerpt = original, CorrectedExcerpt = corrected, Explanation = "Engineering fixture mistake.",
        GrammarRuleTag = tag, CreatedAt = seededAt,
    };
    var recorded = new List<AiRecordedMistakeItem>
    {
        Mistake("Grammar", "She go to school yesterday.", "She went to school yesterday.", "past-simple"),
        Mistake("Grammar", "He don't like milk.", "He doesn't like milk.", "present-simple-negative"),
        Mistake("Grammar", "There is two books on the desk.", "There are two books on the desk.", "there-are-plural"),
        Mistake("Vocabulary", "I did a mistake.", "I made a mistake.", "make-a-mistake"),
        Mistake("Pronunciation", "think, three", "think, three", "pronunciation:/θ/"),
    };
    var sound = recorded[^1];
    var reviewable = recorded.Where(m => m != sound).Select(m => m.Id).ToHashSet();
    await With(async db =>
    {
        db.StudentAiMemories.Add(new StudentAiMemory
        {
            StudentId = reviewer.Id,
            LearningMemoryJson = JsonSerializer.Serialize(new LearningMemoryPayload { RecordedMistakes = recorded }),
            CreatedAt = seededAt,
            UpdatedAt = seededAt,
        });
        return await db.SaveChangesAsync();
    });

    // What a refused or repeated result must leave as it was: each mistake's practice state, the sets already applied and the ledger.
    async Task<string> ReviewState()
    {
        var memory = await MemoryOf(reviewer);
        var rows = await With(db => db.LearningEvidenceLedger.AsNoTracking().Where(e => e.StudentId == reviewer.Id).OrderBy(e => e.Id)
            .Select(e => new { e.IdempotencyKey, e.Finality, e.ScoreRatio }).ToListAsync());
        return string.Join(" ", memory.RecordedMistakes.Select(m => $"{m.MistakeType}:{m.MasteryStatus}:{m.PracticeCount}:{m.ConsecutiveCorrectCount}")) +
               " | applied " + memory.SubmittedWorkoutIds.Count + " | ledger " +
               string.Join(" ", rows.Select(r => $"{r.IdempotencyKey}={r.Finality}:{r.ScoreRatio?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "-"}"));
    }
    // The option a browser would send. The set no longer tells the browser which is right (slice 3.2); the scripted writer always makes
    // option "a" the right one, so this tool knows.
    string OptionOf(JsonNode question, bool right)
    {
        var options = question["options"]!.AsArray().Select(o => o!["id"]!.GetValue<string>()).ToList();
        return right ? options.Single(id => id == "a") : options.First(id => id != "a");
    }
    object[] Answers(JsonArray questions, bool right) =>
        questions.Select(q => (object)new { questionId = q!["id"]!.GetValue<string>(), optionId = OptionOf(q, right) }).ToArray();
    static string Tampered(string token)
    {
        var middle = token.Length / 2;
        return token[..middle] + (token[middle] == 'A' ? 'B' : 'A') + token[(middle + 1)..];
    }

    var untouched = await ReviewState();
    Require((await StudentContext(reviewToken))["streakDays"]!.GetValue<int>() == 0, "A student who has not studied yet already has a study streak.");
    var set1 = (await Call(HttpMethod.Post, WorkoutSet, reviewToken, new { mode = "adaptive_mix" }))!;
    var set1Token = set1["workoutToken"]?.GetValue<string>() ?? "";
    var set1Questions = set1["questions"]!.AsArray();
    Require(set1Token.Length > 0, "The mistake review came without its protected answer key.");
    Require(set1Questions.Count == reviewable.Count && set1Questions.All(q => reviewable.Contains(q!["mistakeId"]!.GetValue<string>())),
        "The mistake review did not ask about exactly the written mistakes (the weak sound belongs to the spoken drill): " + set1Questions.ToJsonString());
    // Slice 3.2: the set reaches the browser without its answers or explanations; a check returns them once an answer is given.
    var set1Json = set1.ToJsonString();
    Require(!set1Json.Contains("acceptedAnswers", StringComparison.OrdinalIgnoreCase) && !set1Json.Contains("explanation", StringComparison.OrdinalIgnoreCase),
        "The mistake review still sends its answers or explanations to the browser: " + set1Json);

    // (a) The browser claims the answers were right. Refused, and nothing changes: the shape browsers sent before the server graded (a list of
    //     right / wrong flags and no key), a key that was changed, and a key written for another student.
    var claimed = set1Questions.Select(q => new { mistakeId = q!["mistakeId"]!.GetValue<string>(), isCorrect = true }).ToArray();
    var noKey = await StatusOf(HttpMethod.Post, WorkoutSubmit, reviewToken, new { results = claimed });
    var changedKey = await StatusOf(HttpMethod.Post, WorkoutSubmit, reviewToken, new { workoutToken = Tampered(set1Token), answers = Answers(set1Questions, right: true) });
    var otherKey = await StatusOf(HttpMethod.Post, WorkoutSubmit, listenToken, new { workoutToken = set1Token, answers = Answers(set1Questions, right: true) });
    Require(noKey is HttpStatusCode.BadRequest or HttpStatusCode.NotFound && changedKey == HttpStatusCode.NotFound && otherKey == HttpStatusCode.NotFound,
        $"A forged review result was not refused (no key: {(int)noKey}, changed key: {(int)changedKey}, another student's key: {(int)otherKey}).");
    Require(await ReviewState() == untouched, "A refused review result changed the mistakes or the ledger.");

    // Each question answered wrong, then tried again with the right option once the check showed it (slice 3.2): the check keeps the first
    // choice, another student cannot use the key, and the set sent with the right options is graded by those first choices.
    var checkOther = await StatusOf(HttpMethod.Post, WorkoutCheck, listenToken,
        new { workoutToken = set1Token, questionId = set1Questions[0]!["id"]!.GetValue<string>(), optionId = "a" });
    Require(checkOther == HttpStatusCode.NotFound, $"Another student checked an answer with this student's key ({(int)checkOther}).");
    foreach (var question in set1Questions)
    {
        var id = question!["id"]!.GetValue<string>();
        var first = (await Call(HttpMethod.Post, WorkoutCheck, reviewToken, new { workoutToken = set1Token, questionId = id, optionId = OptionOf(question, right: false) }))!;
        Require(!first["isCorrect"]!.GetValue<bool>() && first["acceptedAnswers"]!.AsArray().Single()!.GetValue<string>() == "a" &&
                !string.IsNullOrWhiteSpace(first["explanation"]?.GetValue<string>()),
            "A wrong answer's check did not say wrong with the right answer and its explanation: " + first.ToJsonString());
        var retry = (await Call(HttpMethod.Post, WorkoutCheck, reviewToken, new { workoutToken = set1Token, questionId = id, optionId = OptionOf(question, right: true) }))!;
        Require(!retry["isCorrect"]!.GetValue<bool>() && retry["chosenOptionId"]!.GetValue<string>() == OptionOf(question, right: false),
            "A second try at a checked question counted: " + retry.ToJsonString());
    }
    Require(await ReviewState() == untouched, "Checking answers changed the mistakes or the ledger before the set was sent.");
    var wrongResult = (await Call(HttpMethod.Post, WorkoutSubmit, reviewToken, new { workoutToken = set1Token, answers = Answers(set1Questions, right: true) }))!;
    Require(wrongResult["totalSubmitted"]!.GetValue<int>() == reviewable.Count && wrongResult["masteredCount"]!.GetValue<int>() == 0,
        "A wrong set was not graded as wrong: " + wrongResult.ToJsonString());
    var afterWrong = await MemoryOf(reviewer);
    Require(afterWrong.RecordedMistakes.Where(m => reviewable.Contains(m.Id))
            .All(m => m is { MasteryStatus: "Reviewing", PracticeCount: 1, ConsecutiveCorrectCount: 0 }),
        "A wrong answer did not send its mistake back to Reviewing with no right answers in a row.");
    Require(afterWrong.RecordedMistakes.Single(m => m.Id == sound.Id) is { MasteryStatus: "New", PracticeCount: 0 },
        "A written review changed a weak sound, which only the spoken drill may change.");
    // A set leaves a scored row per skill (slice 1.2) and an unscored row per topic (slice 2.4) that keeps the topic's answers for the topic
    // reader (c). The written mistakes' topics, from the reviewed table: two of them can share one.
    var reviewTopics = recorded.Where(m => m != sound).GroupBy(m => MistakeTopic.Of(m), StringComparer.Ordinal)
        .ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
    string TopicRowsOf(IEnumerable<StudentLearningEvidence> rows) => string.Join(", ", rows
        .Where(r => r.DetailTag is not null)
        .GroupBy(r => r.DetailTag!, StringComparer.Ordinal)
        .OrderBy(g => g.Key, StringComparer.Ordinal)
        .Select(g => $"{g.Key} {g.Count()} row(s) " +
                     (g.All(r => r is { Finality: "Engagement", ScoreRatio: null }) ? "unscored " : "SCORED ") +
                     $"{g.Sum(r => JsonNode.Parse(r.DetailJson ?? "{}")?["correct"]?.GetValue<int>() ?? -1)}/" +
                     $"{g.Sum(r => JsonNode.Parse(r.DetailJson ?? "{}")?["answered"]?.GetValue<int>() ?? -1)}"));
    string ExpectedTopicRows(int sets, int rightSets) => string.Join(", ", reviewTopics
        .OrderBy(t => t.Key, StringComparer.Ordinal)
        .Select(t => $"{t.Key} {sets} row(s) unscored {t.Value * rightSets}/{t.Value * sets}"));
    var workoutRows = await LedgerOf(reviewer, EvidenceSources.Workout);
    var skillRows = workoutRows.Where(r => r.DetailTag is null).ToList();
    Require(skillRows.Count == 2 &&
            skillRows.Any(r => r is { Skill: CompanionSkills.Grammar, Finality: "Provisional", ScoreRatio: 0m }) &&
            skillRows.Any(r => r is { Skill: CompanionSkills.Vocabulary, Finality: "Engagement", ScoreRatio: null }),
        "The wrong set did not leave one Grammar row scored 0 and one unscored Vocabulary row (one answer is too few to score): " +
        string.Join(", ", skillRows.Select(r => $"{r.Skill} {r.Finality} {r.ScoreRatio}")));
    Require(TopicRowsOf(workoutRows) == ExpectedTopicRows(sets: 1, rightSets: 0),
        $"The wrong set did not leave one unscored row per topic with its answers: [{TopicRowsOf(workoutRows)}], expected [{ExpectedTopicRows(1, 0)}].");
    var streak = (await StudentContext(reviewToken))["streakDays"]!.GetValue<int>();
    Require(streak == 1, $"A finished mistake review did not count as a study day (streak {streak}).");

    // The same set sent again, now with the right answers the browser can see: it was applied once, so nothing changes.
    var afterWrongState = await ReviewState();
    await Call(HttpMethod.Post, WorkoutSubmit, reviewToken, new { workoutToken = set1Token, answers = Answers(set1Questions, right: true) });
    Require(await ReviewState() == afterWrongState, "The same review set sent again with the right answers changed the mistakes or the ledger.");

    // A new set answered right: one right day for each mistake, none mastered yet (that takes a second day), and Grammar's score follows.
    var set2 = (await Call(HttpMethod.Post, WorkoutSet, reviewToken, new { mode = "adaptive_mix" }))!;
    var set2Token = set2["workoutToken"]?.GetValue<string>() ?? "";
    var set2Questions = set2["questions"]!.AsArray();
    Require(set2Token.Length > 0 && set2Token != set1Token && set2Questions.Count == reviewable.Count, "The second review set is not a new set of the same mistakes.");
    var rightResult = (await Call(HttpMethod.Post, WorkoutSubmit, reviewToken, new { workoutToken = set2Token, answers = Answers(set2Questions, right: true) }))!;
    Require(rightResult["masteredCount"]!.GetValue<int>() == 0, "A mistake was mastered after right answers on a single day.");
    Require((await MemoryOf(reviewer)).RecordedMistakes.Where(m => reviewable.Contains(m.Id))
            .All(m => m is { MasteryStatus: "Reviewing", PracticeCount: 2, ConsecutiveCorrectCount: 1 }),
        "A right set did not give each reviewed mistake one right day.");
    workoutRows = await LedgerOf(reviewer, EvidenceSources.Workout);
    skillRows = workoutRows.Where(r => r.DetailTag is null).ToList();
    Require(skillRows.Count == 4 && skillRows.Count(r => r is { Skill: CompanionSkills.Grammar, ScoreRatio: 1m }) == 1,
        "The right set did not add its own Grammar row scored 1.");
    Require(TopicRowsOf(workoutRows) == ExpectedTopicRows(sets: 2, rightSets: 1),
        $"The right set did not add its own unscored row per topic: [{TopicRowsOf(workoutRows)}], expected [{ExpectedTopicRows(2, 1)}].");
    var grammar = await SkillOf(reviewToken, CompanionSkills.Grammar);
    var vocabulary = await SkillOf(reviewToken, CompanionSkills.Vocabulary);
    var grammarScore = grammar?["score"]?.GetValue<decimal>();
    Require(grammarScore is >= 0.49m and <= 0.51m, $"Grammar's score after a wrong set and a right set is {grammarScore?.ToString() ?? "none"}, not 0.5.");
    Require(vocabulary is not null && vocabulary["score"] is null, "Vocabulary was scored from one answer per set.");
    Console.WriteLine($"PASS API: mistake review graded on the server: the set came without answers or explanations; forged results refused (no key " +
                      $"{(int)noKey}, changed key {(int)changedKey}, another student's key {(int)otherKey}; another student's check {(int)checkOther}); " +
                      $"each answer checked wrong first kept its first choice when tried again, so the set sent with the right options scored Grammar 0; " +
                      $"the same set sent again with the right answers " +
                      $"changed nothing; a new right set gave {reviewable.Count} mistakes one right day (none mastered on day one, the weak sound untouched); " +
                      $"Grammar {grammarScore}, Vocabulary unscored, study streak {streak}; topic rows [{TopicRowsOf(workoutRows)}].");

    // (b) The listening quiz: written at the Listening level the ledger holds, graded on the server, and its first-try score goes to the ledger
    //     as Listening. The listener took no placement test; a final Listening row at B1 stands in for the evidence that sets a level.
    var gradedAt = DateTimeOffset.UtcNow;
    var refreshed = await With(async db =>
    {
        await LearningEvidenceRecorder.AddAsync(db, new LearningEvidenceDraft(listener.Id, EvidenceSources.Placement, "fixture:listening-grade",
            CompanionSkills.Listening, EvidenceFinality.Final, 0.5m, seededAt, $"fixture:listening-grade:{listener.Id}", CefrBand: "B1"), gradedAt, default);
        await db.SaveChangesAsync();
        return await LearningStateWriter.RefreshAsync(db, listener.Id, gradedAt, default);
    });
    var listeningBefore = await SkillOf(listenToken, CompanionSkills.Listening);
    Require(listeningBefore?["level"]?.GetValue<string>() == "B1", $"The fixture's Listening level was not set (refresh: {refreshed}).");
    var listeningScoreBefore = listeningBefore!["score"]!.GetValue<decimal>();
    var library = app.Services.GetRequiredService<IListeningVideoLibrary>();
    var videoId = library.Videos.First(v => library.GetCaptions(v.VideoId)?.Lines.Count >= 30).VideoId;
    var quiz = (await Call(HttpMethod.Post, "/api/student/ai-practice/listening-quiz", listenToken, new { videoId }))!;
    var quizLevel = quiz["cefrLevel"]!.GetValue<string>();
    Require(quizLevel == "B1" && listeningWriter.LastLevel == "B1",
        $"The listening quiz was written at {quizLevel} (the writer was asked for {listeningWriter.LastLevel}), not at the B1 the ledger holds for Listening.");
    var quizToken = quiz["quizToken"]!.GetValue<string>();
    var quizQuestions = quiz["questions"]!.AsArray();
    Require(quizQuestions.Count >= 3, "The listening quiz kept fewer than three of the scripted questions: " + quizQuestions.ToJsonString());
    var firstTryRight = quizQuestions.Select(q => new { questionId = q!["id"]!.GetValue<string>(), firstChoice = q["correctIndex"]!.GetValue<int>() }).ToArray();
    var forgedQuiz = await StatusOf(HttpMethod.Post, "/api/student/ai-practice/listening-quiz/attempts", listenToken,
        new { videoId, quizToken = Tampered(quizToken), answers = firstTryRight });
    Require(forgedQuiz == HttpStatusCode.NotFound && (await LedgerOf(listener, EvidenceSources.ListeningQuiz)).Count == 0,
        $"A listening quiz with a changed key was not refused, or reached the ledger ({(int)forgedQuiz}).");
    var attempt = (await Call(HttpMethod.Post, "/api/student/ai-practice/listening-quiz/attempts", listenToken, new { videoId, quizToken, answers = firstTryRight }))!;
    Require(attempt["firstTryCorrect"]!.GetValue<int>() == quizQuestions.Count, "A quiz answered right at the first try was not graded so: " + attempt.ToJsonString());
    var again = (await Call(HttpMethod.Post, "/api/student/ai-practice/listening-quiz/attempts", listenToken, new { videoId, quizToken, answers = firstTryRight }))!;
    Require(again["attempts"]!.GetValue<int>() == 2, "The second attempt of the same quiz was not saved as an attempt.");
    var listeningRows = await LedgerOf(listener, EvidenceSources.ListeningQuiz);
    Require(listeningRows.Count == 1 && listeningRows[0] is { Skill: CompanionSkills.Listening, Finality: "Provisional", ScoreRatio: 1m },
        "The quiz, sent twice, did not leave exactly one Listening row scored 1: " +
        string.Join(", ", listeningRows.Select(r => $"{r.Skill} {r.Finality} {r.ScoreRatio}")));
    var listeningAfter = await SkillOf(listenToken, CompanionSkills.Listening);
    var listeningScoreAfter = listeningAfter!["score"]!.GetValue<decimal>();
    Require(listeningScoreAfter > listeningScoreBefore && listeningAfter["level"]?.GetValue<string>() == "B1",
        $"Listening did not move with the quiz while keeping its measured level (score {listeningScoreBefore} -> {listeningScoreAfter}, level {listeningAfter["level"]}).");
    Console.WriteLine($"PASS API: listening quiz written at the ledger's Listening level (B1), changed key refused, first try {quizQuestions.Count}/{quizQuestions.Count} " +
                      $"-> one Listening row scored 1, the same quiz sent again -> 2 attempts and still one row; Listening score {listeningScoreBefore} -> " +
                      $"{listeningScoreAfter}, level stays B1 ({watch.Elapsed.TotalSeconds:F1} s, review writer called {workoutWriter.Calls} time(s)).");

    // (c) Stage 2: the shared topics on PostgreSQL, read the way the planner will read them (WeakTopicReader, slice 2.4). The reviewer has the
    //     topics of the five mistakes: each said once (too few to need review) and, but for the weak sound, answered in both sets (two answers
    //     each, half right: too few too). The student placed with AI has topics from the latest placement test and from the approved self-study
    //     answers. Every fixture placement question carries one label ("Fixture detail") that the topic table does not know: in each skill it
    //     lands where its words lead (Reading's "detail" topic) or else in the skill's "other" topic.
    watch.Restart();
    var readAt = DateTimeOffset.UtcNow;
    static string Topics(IEnumerable<WeakTopic> topics) => string.Join("; ", topics.Select(t =>
        $"{t.Topic.Code}: said {t.Speaking.Times}, self-study {t.SelfStudy.Correct}/{t.SelfStudy.Answered}, placement {t.Placement.Correct}/{t.Placement.Answered}, " +
        $"review {t.Workout.Correct}/{t.Workout.Answered}{(t.NeedsReview ? ", needs review" : "")}, priority {t.Priority:F2}"));
    var saidTopics = recorded.GroupBy(m => MistakeTopic.Of(m), StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
    var reviewerTopics = await With(db => WeakTopicReader.ReadAsync(db, reviewer.Id, readAt, default));
    Require(reviewerTopics.Select(t => t.Topic.Code).Order(StringComparer.Ordinal).SequenceEqual(saidTopics.Keys.Order(StringComparer.Ordinal)) &&
            reviewerTopics.All(t => t.Speaking.Times == saidTopics[t.Topic.Code] && !t.NeedsReview &&
                                    t.SelfStudy == TopicAnswers.None && t.Placement == TopicAnswers.None &&
                                    t.Workout.Answered == 2 * reviewTopics.GetValueOrDefault(t.Topic.Code) &&
                                    t.Workout.Correct == reviewTopics.GetValueOrDefault(t.Topic.Code)),
        "The topic reader did not read the reviewer's open mistakes and review rows: " + Topics(reviewerTopics));

    var aiTopics = await With(db => WeakTopicReader.ReadAsync(db, placedAi.Id, readAt, default));
    var aiLabelled = await With(db => db.SelfStudyItems.AsNoTracking().CountAsync(i =>
        i.Session.StudentId == placedAi.Id && i.AnsweredAt != null && i.Source == SelfStudySources.Approved && i.DetailLabel != null));
    var aiPlacementTopics = aiTopics.Where(t => t.Placement.Answered > 0).Select(t => t.Topic.Code).Order(StringComparer.Ordinal).ToArray();
    var fixtureTopics = AdaptivePlacementPolicy.Skills.Select(skill => LearningTopics.Of(skill, "Fixture detail")!).Order(StringComparer.Ordinal);
    Require(aiPlacementTopics.SequenceEqual(fixtureTopics) &&
            aiLabelled > 0 && aiTopics.Sum(t => t.SelfStudy.Answered) == aiLabelled &&
            aiTopics.All(t => t.Speaking == TopicSpeaking.None && t.Workout == TopicAnswers.None),
        $"The topic reader did not read the latest placement test and the {aiLabelled} labelled self-study answers: " + Topics(aiTopics));
    Console.WriteLine($"PASS DB: shared topics read on PostgreSQL ({watch.Elapsed.TotalSeconds:F1} s): reviewer [{Topics(reviewerTopics)}]; " +
                      $"placed with AI [{Topics(aiTopics)}].");

    // (d) Stage 3, scenario 1 of the plan: a mistake said in calls becomes a review, and right answers on two days master it. The student
    //     says the past tense wrong three times over two free-chat calls (the scripted partner writes each call's report). The Hub suggests
    //     reviewing "Past tenses" and says three times. The review, opened on that topic, is answered right today and again tomorrow (the
    //     server's clock moves a day ahead): the mistake is mastered, the ledger has the review's Grammar rows, and the suggestion is gone.
    watch.Restart();
    const string AiSessions = "/api/student/ai-practice/sessions";
    const string PastTenses = "grammar.past";
    var speakToken = Token(speaker);
    static GeminiExtractedMistake PastTense(string said, string right) =>
        new("Grammar", said, right, "Use the past simple for a time that is over.", "past-simple", PastTenses);
    async Task SpeakingTurn(long sessionId, string said)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"{AiSessions}/{sessionId}/turns");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", speakToken);
        request.Content = new MultipartFormDataContent { { new StringContent(said), "Text" } };
        using var response = await http.SendAsync(request);
        Require(response.StatusCode == HttpStatusCode.OK,
            $"A speaking turn was refused ({(int)response.StatusCode}): {await response.Content.ReadAsStringAsync()}");
    }
    async Task<JsonNode> SpeakingCall(params GeminiExtractedMistake[] mistakes)
    {
        speakingPartner.NextReport(mistakes);
        var call = (await Call(HttpMethod.Post, AiSessions, speakToken, new { scenarioId = "free-chat", scenarioTitle = "Free chat", aiRole = "English partner", openingPrompt = "Hi! What did you do last week?", forceNew = true }))!;
        var id = call["id"]!.GetValue<long>();
        foreach (var mistake in mistakes) await SpeakingTurn(id, mistake.OriginalExcerpt);
        return (await Call(HttpMethod.Post, $"{AiSessions}/{id}/complete", speakToken))!;
    }
    async Task<JsonNode> SpeakerRecommendations() => (await Call(HttpMethod.Get, "/api/student/self-study/recommendations", speakToken))!;
    static JsonNode? ReviewOf(JsonNode recommendations, string topic) => recommendations["items"]!.AsArray()
        .FirstOrDefault(i => i!["kind"]!.GetValue<string>() == "Review" && i["detailTag"]?.GetValue<string>() == topic);

    var firstCall = await SpeakingCall(PastTense("Yesterday I go to the park.", "Yesterday I went to the park."),
        PastTense("Then I eat an ice cream.", "Then I ate an ice cream."));
    var secondCall = await SpeakingCall(PastTense("Last week I see my grandma.", "Last week I saw my grandma."));
    Require(firstCall["newMistakes"]!.AsArray().Count == 2 && secondCall["newMistakes"]!.AsArray().Count == 1,
        "The calls' reports did not list their past-tense sentences: " + firstCall["newMistakes"]?.ToJsonString() + " " + secondCall["newMistakes"]?.ToJsonString());
    var spoken = (await MemoryOf(speaker)).RecordedMistakes;
    Require(spoken is [{ TopicCode: PastTenses, MistakeType: CompanionSkills.Grammar, OccurrenceCount: 3, MasteryStatus: "New" }] && spoken[0].SeenAt.Count == 3,
        "Three past-tense sentences over two calls did not make one past-tense mistake said three times: " +
        string.Join(", ", spoken.Select(m => $"{m.TopicCode} x{m.OccurrenceCount} ({m.SeenAt.Count} times kept) {m.MasteryStatus}")));
    var pastTense = spoken[0];

    var suggested = await SpeakerRecommendations();
    var review = ReviewOf(suggested, PastTenses);
    var pastTopic = LearningTopics.Find(PastTenses)!;
    Require(review is not null && review["reason"]!.GetValue<string>() == "RecurringMistake" && review["skill"]!.GetValue<string>() == CompanionSkills.Grammar &&
            review["target"]!.GetValue<string>() == "mistake-review" && review["topic"]?["speakingTimes"]?.GetValue<int>() == 3 &&
            review["topic"]?["nameEn"]?.GetValue<string>() == pastTopic.NameEn && review["topic"]?["nameVi"]?.GetValue<string>() == pastTopic.NameVi,
        "The Hub did not suggest reviewing the past tenses, said three times, in the mistake review: " + suggested.ToJsonString());
    // No placement test yet, so the test comes first; the review is the first thing to practise.
    var firstPractice = suggested["items"]!.AsArray().First(i => i!["kind"]!.GetValue<string>() != "Placement");
    Require(ReferenceEquals(firstPractice, review), "The past-tense review is not the first thing the Hub suggests after the placement test: " + suggested.ToJsonString());

    // The learning snapshot (stage 4) the Hub, the overview and the profile read: the same suggestions, and the topic first in its list.
    async Task<JsonNode> SpeakerSnapshot() => (await Call(HttpMethod.Get, "/api/student/learning-snapshot", speakToken))!;
    var snapshot = await SpeakerSnapshot();
    var firstTopic = snapshot["reviewTopics"]!.AsArray().FirstOrDefault();
    Require(firstTopic?["code"]?.GetValue<string>() == PastTenses && firstTopic["opens"]!.GetValue<string>() == "mistake-review" &&
            firstTopic["speakingTimes"]!.GetValue<int>() == 3 && firstTopic["skill"]!.GetValue<string>() == CompanionSkills.Grammar,
        "The learning snapshot does not list the past tenses first among the topics to review: " + snapshot["reviewTopics"]?.ToJsonString());
    Require(snapshot["recommendations"]!["items"]!.ToJsonString() == suggested["items"]!.ToJsonString(),
        "The learning snapshot's suggestions differ from the Hub's: " + snapshot["recommendations"]?["items"]?.ToJsonString());
    Require(snapshot["streakDays"]!.GetValue<int>() >= 1 && snapshot["dailyPlan"]!["ready"]!.GetValue<bool>() && snapshot["skills"]!.AsArray().Count == 7,
        "The learning snapshot lacks the streak, today's plan or the seven skills: " + snapshot.ToJsonString());

    async Task<JsonNode> ReviewRight(string day)
    {
        var set = (await Call(HttpMethod.Post, WorkoutSet, speakToken, new { mode = "adaptive_mix", topic = PastTenses }))!;
        var setToken = set["workoutToken"]?.GetValue<string>() ?? "";
        var questions = set["questions"]!.AsArray();
        Require(setToken.Length > 0 && set["topic"]?["code"]?.GetValue<string>() == PastTenses && questions.Count == 1 &&
                questions[0]!["mistakeId"]!.GetValue<string>() == pastTense.Id,
            $"The review opened on the past tenses {day} did not ask about the past-tense mistake and name its topic: " + set.ToJsonString());
        foreach (var question in questions)
        {
            var check = (await Call(HttpMethod.Post, WorkoutCheck, speakToken,
                new { workoutToken = setToken, questionId = question!["id"]!.GetValue<string>(), optionId = OptionOf(question, right: true) }))!;
            Require(check["isCorrect"]!.GetValue<bool>(), $"A right answer {day} was checked as wrong: " + check.ToJsonString());
        }
        return (await Call(HttpMethod.Post, WorkoutSubmit, speakToken, new { workoutToken = setToken, answers = Answers(questions, right: true) }))!;
    }
    var dayOne = await ReviewRight("today");
    Require(dayOne["masteredCount"]!.GetValue<int>() == 0 &&
            (await MemoryOf(speaker)).RecordedMistakes.Single() is { MasteryStatus: "Reviewing", ConsecutiveCorrectCount: 1 },
        "Right answers on one day mastered the mistake, or did not count as its first right day: " + dayOne.ToJsonString());
    JsonNode dayTwo, after;
    List<StudentLearningEvidence> speakerRows;
    clock.MoveAhead(TimeSpan.FromDays(1));
    try
    {
        dayTwo = await ReviewRight("tomorrow");
        speakerRows = await LedgerOf(speaker, EvidenceSources.Workout);
        after = await SpeakerRecommendations();
    }
    finally
    {
        // The rest of the run (and a browser check after --serve) works on today.
        clock.Reset();
    }
    var mastered = (await MemoryOf(speaker)).RecordedMistakes.Single();
    Require(dayTwo["masteredCount"]!.GetValue<int>() == 1 && mastered is { MasteryStatus: "Mastered", ConsecutiveCorrectCount: 2 },
        $"Right answers on a second day did not master the mistake ({mastered.MasteryStatus}, {mastered.ConsecutiveCorrectCount} right days in a row): " +
        dayTwo.ToJsonString());
    var grammarRows = speakerRows.Where(r => r is { Skill: CompanionSkills.Grammar, DetailTag: null }).ToList();
    Require(grammarRows.Count == 2 && TopicRowsOf(speakerRows) == $"{PastTenses} 2 row(s) unscored 2/2",
        "The two reviews did not leave a Grammar row each and one unscored past-tense row each with its right answer: " +
        string.Join(", ", speakerRows.Select(r => $"{r.Skill} {r.DetailTag ?? "-"} {r.Finality} {r.ScoreRatio}")));
    Require(ReviewOf(after, PastTenses) is null, "The Hub still suggests reviewing the past tenses after the mistake was mastered: " + after.ToJsonString());
    var snapshotAfter = await SpeakerSnapshot();
    Require(snapshotAfter["reviewTopics"]!.AsArray().All(t => t!["code"]!.GetValue<string>() != PastTenses),
        "The learning snapshot still lists the past tenses after the mistake was mastered: " + snapshotAfter["reviewTopics"]?.ToJsonString());
    Console.WriteLine($"PASS API: past tense said wrong 3 times over 2 calls -> the Hub suggests reviewing \"{pastTopic.NameEn}\" (said 3 times) first after the " +
                      $"placement test; the review on that topic answered right today (1 right day) and tomorrow -> mastered; ledger: Grammar rows " +
                      $"[{string.Join(", ", grammarRows.Select(r => $"{r.Finality} {r.ScoreRatio?.ToString() ?? "unscored"}"))}], topic rows " +
                      $"[{TopicRowsOf(speakerRows)}]; the suggestion is gone; first suggestion now {after["items"]![0]!["kind"]}; the learning snapshot listed the " +
                      $"topic first and dropped it once mastered " +
                      $"({watch.Elapsed.TotalSeconds:F1} s).");

    // ---- 7. A class exercise (learning-profile slice 4.3): published, tagged with topics by the job's command (a scripted tagger stands in
    //         for Gemini), returned by its mentor through the API; only its graded questions reach the student's ledger and topics.
    watch.Restart();
    User classMentor, classmate;
    long classSubmissionId;
    {
        var exerciseQuestions = new List<ExerciseQuestionDto>
        {
            new("p1", "SingleChoice", "Yesterday I ___ to the park.", "", [new("a", "go"), new("b", "went")], ["b"], 2m, 1),
            new("p2", "SingleChoice", "Last night we ___ a film.", "", [new("a", "watch"), new("b", "watched")], ["b"], 2m, 1),
            new("p3", "SingleChoice", "She ___ me a letter last week.", "", [new("a", "writes"), new("b", "wrote")], ["b"], 2m, 1),
            new("p4", "SingleChoice", "They ___ home at six yesterday.", "", [new("a", "came"), new("b", "come")], ["a"], 2m, 1),
            new("e1", "Essay", "Write two sentences about your last holiday.", "", [], [], 2m, 1),
        };
        var studentAnswers = new List<ExerciseAnswerDto> { new("p1", "a"), new("p2", "a"), new("p3", "a"), new("p4", "a"), new("e1", "I went to Hoi An.") };
        (classMentor, classmate, classSubmissionId) = await With(async db =>
        {
            var hash = BCrypt.Net.BCrypt.HashPassword(password, 10);
            User Person(string name, UserRole role) => new()
            {
                FullName = "Learning Verify " + name, Email = "learning-" + name.ToLowerInvariant() + "-" + Guid.NewGuid().ToString("N")[..8] + "@acceptance.invalid",
                PasswordHash = hash, Role = role, Status = UserStatus.Active,
            };
            var mentor = Person("ClassMentor", UserRole.Mentor);
            var student = Person("Classmate", UserRole.Student);
            var program = new Helix.Domain.Entities.Program { Name = "Learning acceptance program", Coordinator = coordinator, Status = ProgramStatus.Active };
            db.Attach(coordinator);
            var course = new Course { Name = "Learning acceptance course", Program = program, Status = CourseStatus.Active };
            var classItem = new Class { Name = "Learning acceptance class", Course = course, Mentor = mentor, Capacity = 30, Status = ClassStatus.InProgress };
            db.AddRange(mentor, student, program, course, classItem, new Enrollment { Class = classItem, Student = student, EnrolledAt = DateTimeOffset.UtcNow.AddDays(-7) });
            var grammarArea = await db.SkillAreas.SingleAsync(a => a.Name == "Grammar");
            var assignment = new Assignment
            {
                Class = classItem, Title = "Past tense homework", SkillAreaId = grammarArea.Id, Deadline = DateTimeOffset.UtcNow.AddDays(3), MaxScore = 10,
                Status = AssignmentStatus.Published, Creator = mentor,
                Exercise = new AssignmentExercise
                {
                    SourceKey = "acceptance/past-tense.docx", SourceName = "past-tense.docx", SourceSha256 = new string('a', 64), Status = "approved",
                    DraftJson = ExerciseJson.Write(new ExerciseDraftDto(exerciseQuestions)), ApprovedAt = DateTimeOffset.UtcNow,
                },
            };
            var submission = new Submission
            {
                Assignment = assignment, Student = student, Status = SubmissionStatus.Graded, SubmittedAt = DateTimeOffset.UtcNow.AddHours(-1),
                ExerciseAnswersJson = ExerciseJson.Write(studentAnswers),
            };
            db.AddRange(assignment, submission,
                new Grade { Submission = submission, Score = 9, Feedback = "Well done on the writing.", IsCurrent = true, GradedBy = 0, Grader = mentor, GradedAt = DateTimeOffset.UtcNow });
            await db.SaveChangesAsync();
            return (mentor, student, submission.Id);
        });
    }
    var classAssignmentId = await With(db => db.Submissions.Where(s => s.Id == classSubmissionId).Select(s => s.AssignmentId).SingleAsync());
    var pendingBefore = await With(db => ClassExerciseTopics.PendingAsync(db, ClassExerciseTopics.TaggingSince, 100, default));
    Require(pendingBefore.Contains(classAssignmentId), "The published class exercise is not waiting for its topics: [" + string.Join(", ", pendingBefore) + "]");
    var tagged = await With(db => new TagExerciseTopicsCommandHandler(db, new ScriptedTopicTagger(), clock).Handle(new(classAssignmentId), default));
    var topicRows = await With(db => db.ExerciseQuestionTopics.AsNoTracking().Where(t => t.AssignmentId == classAssignmentId).OrderBy(t => t.QuestionId).ToListAsync());
    Require(tagged == ExerciseTopicTagOutcome.Tagged && topicRows.Count == 5 &&
            topicRows.Count(t => t.TopicCode == PastTenses) == 4 && topicRows.Single(t => t.QuestionId == "e1").TopicCode is null,
        $"Tagging the class exercise gave {tagged}: " + string.Join(", ", topicRows.Select(t => $"{t.QuestionId}={t.TopicCode ?? "none"}")));
    var pendingAfter = await With(db => ClassExerciseTopics.PendingAsync(db, ClassExerciseTopics.TaggingSince, 100, default));
    Require(!pendingAfter.Contains(classAssignmentId), "The class exercise was still waiting for topics after it was tagged.");
    Require(await With(db => new TagExerciseTopicsCommandHandler(db, new ScriptedTopicTagger(), clock).Handle(new(classAssignmentId), default)) ==
            ExerciseTopicTagOutcome.Unchanged, "Tagging the unchanged exercise again was not a no-op.");

    var classmateToken = Token(classmate);
    Require((await Call(HttpMethod.Get, "/api/student/learning-snapshot", classmateToken))!["reviewTopics"]!.AsArray().Count == 0,
        "The classmate had topics to review before the exercise was returned.");
    var expectedUpdatedAt = await With(db => db.Submissions.Where(s => s.Id == classSubmissionId).Select(s => s.UpdatedAt).SingleAsync());
    await Call(HttpMethod.Post, $"/api/grades/submissions/{classSubmissionId}/return", Token(classMentor), new { expectedSubmissionUpdatedAt = expectedUpdatedAt });
    var classRows = await LedgerOf(classmate, EvidenceSources.ClassExercise);
    var classGrammar = classRows.SingleOrDefault(r => r.DetailTag is null && r.Skill == CompanionSkills.Grammar);
    var classTopicRow = classRows.SingleOrDefault(r => r.DetailTag == PastTenses);
    Require(classRows.Count == 2 && classGrammar is { Finality: nameof(EvidenceFinality.Provisional), ScoreRatio: 0.25m, Weight: 0.6m } &&
            classTopicRow?.DetailJson is { } topicJson && JsonNode.Parse(topicJson) is { } topicCounts &&
            topicCounts["answered"]?.GetValue<int>() == 4 && topicCounts["correct"]?.GetValue<int>() == 1 &&
            await With(db => db.LearningEvidenceLedger.CountAsync(e => e.StudentId == classmate.Id && e.Source == "MentorGrade")) == 0,
        "The returned exercise did not record Grammar 1/4 and the past-tense topic from its graded questions alone (the 9/10 total must not count): " +
        string.Join(", ", classRows.Select(r => $"{r.Skill} {r.DetailTag} {r.Finality} {r.ScoreRatio} {r.DetailJson}")));
    var classSnapshot = (await Call(HttpMethod.Get, "/api/student/learning-snapshot", classmateToken))!;
    var classTopic = classSnapshot["reviewTopics"]!.AsArray().FirstOrDefault(t => t?["code"]?.GetValue<string>() == PastTenses);
    Require(classTopic is not null && classTopic["answered"]!.GetValue<int>() == 4 && classTopic["wrong"]!.GetValue<int>() == 3 &&
            classTopic["speakingTimes"]!.GetValue<int>() == 0 && classSnapshot["streakDays"]!.GetValue<int>() >= 1,
        "The classmate's snapshot does not list the past tenses (4 answered, 3 wrong in class) or the homework's study day: " + classSnapshot.ToJsonString());
    Console.WriteLine($"PASS API: class exercise published -> waiting for topics -> tagged once (4 graded questions -> {PastTenses}, the essay none) -> no longer " +
                      $"waiting; returned by its mentor through the API -> ledger Grammar Provisional 0.25 (1 of 4, the 9/10 total ignored) and one topic row; " +
                      $"the student's snapshot lists \"{LearningTopics.Find(PastTenses)!.NameEn}\" (4 answered, 3 wrong) to review, opening {classTopic!["opens"]}; " +
                      $"the homework day counts in the streak ({watch.Elapsed.TotalSeconds:F1} s).");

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
    Console.WriteLine("LEARNING_API_ACCEPTANCE_PASSED (real PostgreSQL, JWT/controllers, adaptive placement v3, recommendations, daily plan, self-study AI worker, " +
                      "server-graded mistake review and listening quiz, shared topics, a spoken mistake reviewed to mastery)");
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
/// <summary>Tags every question it is sent with the past tenses, as Gemini would for a past-tense worksheet.</summary>
sealed class ScriptedTopicTagger : IExerciseTopicTagger
{
    public Task<ExerciseTopicTagging> TagAsync(IReadOnlyList<ExerciseTopicQuestion> questions, CancellationToken cancellationToken) =>
        Task.FromResult(new ExerciseTopicTagging("scripted", questions.ToDictionary(q => q.Id, _ => (string?)"grammar.past"), null));
}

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

/// <summary>Writes one question per mistake to review: option "a" is the corrected wording, the others are the student's own wording.</summary>
sealed class ScriptedWorkoutWriter : IPracticeQuestionGenerator
{
    public int Calls;

    public Task<IReadOnlyList<AiWorkoutQuestionDto>> GenerateMistakeWorkoutAsync(StudentAiContextSummaryDto context, string mode,
        IReadOnlyList<AiRecordedMistakeItem> targetMistakes, CancellationToken cancellationToken = default)
    {
        Interlocked.Increment(ref Calls);
        IReadOnlyList<AiWorkoutQuestionDto> questions = targetMistakes.Select((m, i) => new AiWorkoutQuestionDto(
            $"q{i + 1}", m.MistakeType, "multiple_choice", $"Which sentence is right? ({m.GrammarRuleTag})",
            [
                new AiQuestionOptionDto("a", m.CorrectedExcerpt),
                new AiQuestionOptionDto("b", m.OriginalExcerpt),
                new AiQuestionOptionDto("c", m.OriginalExcerpt.TrimEnd('.') + " now."),
                new AiQuestionOptionDto("d", m.OriginalExcerpt.TrimEnd('.') + " again."),
            ],
            ["a"], "The corrected sentence is the right one.", m.Id)).ToList();
        return Task.FromResult(questions);
    }
}

/// <summary>
/// Writes one true / false question per short sentence of the transcript, spread over the video, and approves all of them on the second reading,
/// so the quiz's checks (real sentences, one question per sentence) keep them.
/// </summary>
sealed class ScriptedListeningWriter : IListeningQuizWriter
{
    public string? LastLevel;

    public Task<IReadOnlyList<GeneratedListeningQuestion>> GenerateAsync(string videoTitle, IReadOnlyList<TranscriptSentenceDto> sentences,
        int questionCount, string cefrLevel, ListeningDifficultyMix mix, IReadOnlyList<string> avoidQuestions, CancellationToken cancellationToken = default)
    {
        LastLevel = cefrLevel;
        var usable = sentences.Where(s => s.Text.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length is >= 4 and <= 40).ToList();
        var step = Math.Max(1, usable.Count / Math.Max(1, questionCount));
        IReadOnlyList<GeneratedListeningQuestion> questions = usable.Where((_, i) => i % step == 0).Take(questionCount)
            .Select((s, i) => new GeneratedListeningQuestion("true_false", $"Fixture question {i + 1}: does the speaker say sentence {s.Id}?",
                ["True", "False"], 0, [s.Id], "The speaker says this sentence."))
            .ToList();
        return Task.FromResult(questions);
    }

    public Task<IReadOnlyList<ListeningQuestionReview>> ReviewAsync(string videoTitle, IReadOnlyList<TranscriptSentenceDto> sentences,
        IReadOnlyList<ListeningQuizQuestionDto> questions, string cefrLevel, CancellationToken cancellationToken = default) =>
        Task.FromResult<IReadOnlyList<ListeningQuestionReview>>(questions.Select(q => new ListeningQuestionReview(q.Id, true, null)).ToList());
}

/// <summary>
/// The speaking partner: answers every turn with the same line, and writes each call's report with the mistakes the run queued for that call,
/// so the mistake list behind the review is filled the way a real call fills it. The learning flow uses nothing else of this AI service.
/// </summary>
sealed class ScriptedSpeakingPartner : IAiPersonalizationService
{
    private readonly ConcurrentQueue<IReadOnlyList<GeminiExtractedMistake>> _reports = new();

    public void NextReport(IReadOnlyList<GeminiExtractedMistake> mistakes) => _reports.Enqueue(mistakes);

    public Task<GeminiRoleplayEvaluationResult> EvaluateAndReplyTurnAsync(AiRoleplayPromptContext context, string? studentText, byte[]? audioBytes,
        string? audioMimeType, Func<AiTurnPreviewDto, CancellationToken, Task>? onReplyReady = null, CancellationToken cancellationToken = default) =>
        Task.FromResult(new GeminiRoleplayEvaluationResult(studentText ?? "", new AiTurnFeedbackDto(70, null, null), "That sounds fun. Tell me more.", []));

    public Task<GeminiSessionSummaryResult> AnalyzeSessionSummaryAsync(AiRoleplayPromptContext context,
        IReadOnlyList<(string Role, string Content, AiTurnFeedbackDto? Feedback)> allTurns, CancellationToken cancellationToken = default) =>
        Task.FromResult(new GeminiSessionSummaryResult(0, null, null, "Nice chat.", _reports.TryDequeue(out var mistakes) ? mistakes : []));

    public Task<IReadOnlyList<AiWorkoutQuestionDto>> GenerateMistakeWorkoutAsync(StudentAiContextSummaryDto context, string mode,
        IReadOnlyList<AiRecordedMistakeItem> targetMistakes, CancellationToken cancellationToken = default) => throw NotInThisRun();

    public Task<GeneratedDictationDeckResult> GenerateDictationDeckAsync(StudentAiContextSummaryDto context, string topic, string cefrLevel,
        int sentenceCount, CancellationToken cancellationToken = default) => throw NotInThisRun();

    public Task<QuestionExplanationDto> GenerateQuestionExplanationAsync(string questionKind, string prompt, string context,
        IReadOnlyList<ExerciseOptionDto> options, IReadOnlyList<string> acceptedAnswers, string skillAreaName, string? assignmentInstructions,
        string language, CancellationToken cancellationToken = default) => throw NotInThisRun();

    public Task<EssaySubmissionFeedbackDto> AnalyzeEssaySubmissionAsync(string questionPrompt, string questionContext, string studentAnswer,
        decimal maxPoints, string skillAreaName, string? scoringGuide, IReadOnlyList<string>? keyExpectedPoints, string language,
        CancellationToken cancellationToken = default) => throw NotInThisRun();

    public Task<string> GenerateMisconceptionNoteAsync(string questionPrompt, string studentOptionText, string correctOptionText,
        string? approvedExplanation, CancellationToken cancellationToken = default) => throw NotInThisRun();

    private static NotSupportedException NotInThisRun() => new("Not part of the learning acceptance run.");
}

/// <summary>The server's clock, which the run can move ahead: mastering a mistake takes right answers on two different days.</summary>
sealed class AcceptanceClock : IDateTimeService
{
    private long _aheadTicks;

    public DateTime UtcNow => DateTime.UtcNow.AddTicks(Interlocked.Read(ref _aheadTicks));

    public void MoveAhead(TimeSpan by) => Interlocked.Add(ref _aheadTicks, by.Ticks);

    public void Reset() => Interlocked.Exchange(ref _aheadTicks, 0);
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
