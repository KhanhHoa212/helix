// Opt-in PostgreSQL + real API verification. Never migrates or seeds the shared schema.
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using dotenv.net;
using Helix.API.Controllers;
using Helix.API.DependencyInjection;
using Helix.API.Extensions;
using Helix.API.Middlewares;
using Helix.Application;
using Helix.Application.Contracts.Identity;
using Helix.Application.Features.DolphinPond;
using Helix.Application.Features.Vocabulary;
using Helix.Application.Features.Vocabulary.DTOs;
using Helix.Application.Features.DolphinPond.Commands.AdoptDolphin;
using Helix.Application.Features.DolphinPond.Commands.BuyPondItem;
using Helix.Application.Features.DolphinPond.Commands.CheckInPond;
using Helix.Application.Features.DolphinPond.Commands.ChangeDolphin;
using Helix.Application.Features.DolphinPond.Commands.EquipPondItem;
using Helix.Application.Features.DolphinPond.Commands.FeedDolphin;
using Helix.Application.Features.DolphinPond.Commands.UpgradeDolphin;
using Helix.Application.Features.DolphinPond.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;

if (!args.Contains("--verify") && !args.Contains("--script"))
{
    Console.WriteLine("Use --script to inspect DDL, or --verify [--serve] to test in a fresh, disposable schema on the configured PostgreSQL server.");
    return;
}
var directory = new DirectoryInfo(Directory.GetCurrentDirectory());
while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "backend/Helix.slnx"))) directory = directory.Parent;
var root = directory?.FullName ?? throw new InvalidOperationException("Repository root not found.");
DotEnv.Load(new DotEnvOptions(envFilePaths: [Environment.GetEnvironmentVariable("HELIX_ACCEPTANCE_ENV") ?? Path.Combine(root, "backend/.env")]));
var config = new ConfigurationBuilder().AddJsonFile(Path.Combine(root, "backend/src/Helix.API/appsettings.json")).AddEnvironmentVariables().Build();
var source = config.GetConnectionString("DefaultConnection") ?? throw new InvalidOperationException("Missing PostgreSQL configuration.");
var schema = "helix_pond_verify_" + Guid.NewGuid().ToString("N");
var settings = new NpgsqlConnectionStringBuilder(source) { SearchPath = schema, MaxPoolSize = 2, Timeout = 15, CommandTimeout = 60 };
var options = new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(settings.ConnectionString).Options;
var output = Path.Combine(root, "frontend/artifacts/pond-live");
Directory.CreateDirectory(output);
var checks = new List<string>();
using var finish = new CancellationTokenSource(TimeSpan.FromMinutes(25));
var finishKey = Convert.ToHexString(RandomNumberGenerator.GetBytes(24));
var password = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)) + "a!";
var created = false;
WebApplication? app = null;
string? before = null;
try
{
    await using var model = new ApplicationDbContext(options);
    // Build the other application tables only in the empty owned schema. Apply the
    // actual pond migrations afterwards, so their DDL/backfill is exercised.
    var modelSql = model.Database.GenerateCreateScript();
    var statements = Regex.Split(modelSql, @";\s*(?:\r?\n|$)")
        .Where(s => !string.IsNullOrWhiteSpace(s))
        .Where(s => !Regex.IsMatch(s.TrimStart(), @"^CREATE EXTENSION", RegexOptions.IgnoreCase))
        .Where(s => !Regex.IsMatch(s.TrimStart(), @"^CREATE TABLE (student_dolphins|dolphin_coin_entries|dolphin_inventory_items|dolphin_login_days|vocab_study_sessions|vocab_test_attempts|vocab_word_progress)\b"))
        .Where(s => !Regex.IsMatch(s, @"\bON (student_dolphins|dolphin_coin_entries|dolphin_inventory_items|dolphin_login_days|vocab_study_sessions|vocab_test_attempts|vocab_word_progress)\s*\("))
        // The owned schema is new and empty, and is built in one transaction, where CREATE INDEX CONCURRENTLY is not allowed.
        .Select(s => Regex.Replace(s, @"^(\s*CREATE (?:UNIQUE )?INDEX) CONCURRENTLY\b", "$1", RegexOptions.IgnoreCase));
    var baseSql = string.Join(";\n", statements) + ";\n";
    // Only the seven pond/vocabulary migrations, each on its own: other branches' migrations dated between them (AI practice missions,
    // shadowing) are already in the model's tables above.
    string[] pondMigrations =
    [
        "20261114121945_AddDolphinPondEvolution", "20261114132415_AddDolphinFeedingStyles", "20261114170213_AddDolphinRankScore",
        "20261115061618_SecureDolphinPondAccess", "20261115070727_AddPondWebLoginRewards", "20261115085953_AddToeicVocabularyGame",
        "20261115124615_RefreshDolphinUpkeepRanks",
    ];
    var migrations = model.Database.GetMigrations().ToList();
    var migrator = model.GetService<IMigrator>();
    var pondSql = string.Concat(pondMigrations.Select(id =>
    {
        var index = migrations.IndexOf(id);
        if (index < 1) throw new InvalidOperationException($"Pond migration {id} not found.");
        return migrator.GenerateScript(migrations[index - 1], id, MigrationsSqlGenerationOptions.NoTransactions);
    }));
    Check(!Regex.IsMatch(baseSql + pondSql, @"\b(public\.|DROP SCHEMA|ALTER DATABASE|CREATE EXTENSION)"), "DDL remains unqualified inside the owned search_path");
    await File.WriteAllTextAsync(Path.Combine(output, "schema.sql"), baseSql + "\n" + pondSql);
    if (args.Contains("--script")) { Console.WriteLine("Prepared DDL at frontend/artifacts/pond-live/schema.sql; no database connection or writes."); return; }

    await using (var shared = new NpgsqlConnection(source))
    {
        await shared.OpenAsync();
        before = await SharedFingerprint(shared);
        await using var create = new NpgsqlCommand($"CREATE SCHEMA \"{schema}\"", shared);
        await create.ExecuteNonQueryAsync();
        created = true;
    }
    await using (var cn = new NpgsqlConnection(settings.ConnectionString))
    {
        await cn.OpenAsync();
        await using var tx = await cn.BeginTransactionAsync();
        // The extension's operator class lives in public, but no tables are read there.
        await using (var path = new NpgsqlCommand($"SET LOCAL search_path TO \"{schema}\", public", cn, tx)) await path.ExecuteNonQueryAsync();
        await using (var setup = new NpgsqlCommand(baseSql, cn, tx)) await setup.ExecuteNonQueryAsync();
        await using (var history = new NpgsqlCommand("CREATE TABLE \"__EFMigrationsHistory\" (\"MigrationId\" varchar(150) PRIMARY KEY, \"ProductVersion\" varchar(32) NOT NULL)", cn, tx)) await history.ExecuteNonQueryAsync();
        await using (var migrate = new NpgsqlCommand(pondSql, cn, tx)) await migrate.ExecuteNonQueryAsync();
        await tx.CommitAsync();
    }
    Check((await model.Database.GetAppliedMigrationsAsync()).Count() == 7, "All seven pond/vocabulary migrations applied in the owned schema");
    // Runtime search_path contains only the owned schema. Missing tables fail rather than
    // falling through to real student records in public.
    Check(settings.SearchPath == schema, "Runtime cannot fall through to shared tables");

    var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Acceptance", ContentRootPath = Path.Combine(root, "backend/src/Helix.API") });
    builder.WebHost.UseUrls("http://127.0.0.1:5258");
    builder.Configuration.AddConfiguration(config).AddInMemoryCollection(new Dictionary<string, string?> {
        ["ConnectionStrings:DefaultConnection"] = settings.ConnectionString,
        ["Jwt:Secret"] = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)),
        ["BackgroundJobs:Enabled"] = "false",
        ["Database:InitializeOnStartup"] = "false"
    });
    builder.Logging.ClearProviders();
    builder.Services.AddApplicationServices();
    builder.Services.AddInfrastructureServices(builder.Configuration, builder.Environment);
    builder.Services.AddApiServices();
    builder.Services.AddRateLimitingPolicy(builder.Configuration);
    builder.Services.AddSignalR();
    builder.Services.AddScoped<Helix.Application.Contracts.Services.INotificationRealtimeService, Helix.API.Services.NotificationRealtimeService>();
    builder.Services.AddControllers().AddApplicationPart(typeof(StudentPondController).Assembly)
        .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter()));
    builder.Services.RemoveAll<IHostedService>();
    app = builder.Build();
    app.UseMiddleware<ExceptionHandlingMiddleware>();
    app.UseAuthentication();
    app.UseAuthorization();
    app.UseRateLimiter();
    app.MapControllers();
    app.MapPost("/__pond-verification/finish", (HttpContext request) => {
        if (request.Request.Headers["X-Finish-Key"] != finishKey) return Results.Unauthorized();
        finish.Cancel();
        return Results.Ok();
    });
    var student = new User { FullName = "Pond verification", Email = $"pond-{Guid.NewGuid():N}@example.test", Role = UserRole.Student, PasswordHash = BCrypt.Net.BCrypt.HashPassword(password, 10),
        LearningProfile = new LearningProfile { LearningGoals = "Practice English", TargetSkills = "[]" } };
    var other = new User { FullName = "Other student", Email = $"other-{Guid.NewGuid():N}@example.test", Role = UserRole.Student, PasswordHash = student.PasswordHash,
        LearningProfile = new LearningProfile { LearningGoals = "Practice English", TargetSkills = "[]" } };
    var mentor = new User { FullName = "Pond mentor", Email = $"mentor-{Guid.NewGuid():N}@example.test", Role = UserRole.Mentor, PasswordHash = student.PasswordHash };
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        db.Users.AddRange(student, other, mentor);
        await db.SaveChangesAsync();
        // Today is a study day for the student (a finished call, without a summary so it pays no practice coins): the pond's daily
        // reward is for studying, not for opening the web.
        var studied = DateTimeOffset.UtcNow;
        db.AiPracticeSessions.Add(new AiPracticeSession
        {
            StudentId = student.Id, ScenarioId = "pond-acceptance", ScenarioTitle = "Study day", AiRole = "Tutor", Status = "Completed",
            CreatedAt = studied.AddMinutes(-5), CompletedAt = studied, UpdatedAt = studied,
        });
        await db.SaveChangesAsync();
    }
    await app.StartAsync();
    using var http = new HttpClient { BaseAddress = new("http://127.0.0.1:5258"), Timeout = TimeSpan.FromSeconds(60) };
    var tokenService = app.Services.GetRequiredService<ITokenService>();
    string Token(User user) => tokenService.GenerateAccessToken(user.Id, user.Email, user.Role.ToString(), user.SecurityVersion);
    var studentToken = Token(student);
    async Task<HttpResponseMessage> Send(HttpMethod method, string path, object? body = null, string? token = null)
    {
        var request = new HttpRequestMessage(method, path);
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null) request.Content = JsonContent.Create(body);
        return await http.SendAsync(request);
    }
    async Task<T> Ok<T>(HttpMethod method, string path, object? body = null)
    {
        using var response = await Send(method, path, body, studentToken);
        Check(response.StatusCode == HttpStatusCode.OK, $"{method} {path}: HTTP {(int)response.StatusCode}");
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }
    async Task Status(HttpMethod method, string path, HttpStatusCode status, object? body = null, string? token = null)
    {
        using var response = await Send(method, path, body, token ?? studentToken);
        Check(response.StatusCode == status, $"{method} {path}: expected {(int)status}, got {(int)response.StatusCode}");
    }
    using (var anonymous = await Send(HttpMethod.Get, "/api/student/pond")) Check(anonymous.StatusCode == HttpStatusCode.Unauthorized, "Anonymous pond access denied");
    await Status(HttpMethod.Get, "/api/student/pond", HttpStatusCode.Forbidden, token: Token(mentor));
    Check((await Ok<PondStateDto>(HttpMethod.Get, "/api/student/pond")).Dolphin is null, "A new account has no dolphin");
    var logins = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Ok<PondLoginResult>(HttpMethod.Post, "/api/student/pond/check-in")));
    Check(logins.Sum(r => r.NewLoginCoins) == PondCatalog.CheckInWeek[0] && logins.All(r => r.PendingCoins == PondCatalog.CheckInWeek[0] && r.CoinBalance is null
            && r.StudiedToday && r.Streak == 1),
        "Concurrent check-ins on a study day before adoption bank exactly one daily reward");
    using (var notStudied = await Send(HttpMethod.Post, "/api/student/pond/check-in", token: Token(other)))
        Check(await notStudied.Content.ReadFromJsonAsync<PondLoginResult>() is { NewLoginCoins: 0, PendingCoins: 0, StudiedToday: false },
            "Opening the web without studying pays no daily reward");
    await Status(HttpMethod.Post, "/api/student/pond/adopt", HttpStatusCode.BadRequest,
        new { species = "bottlenose", name = "Forged balance", coinBalance = 999999, growthLevel = 5, studentId = other.Id });
    await Status(HttpMethod.Post, "/api/student/pond/adopt", HttpStatusCode.BadRequest, new AdoptDolphinCommand("invalid", "Phin"));
    var adoptions = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => Send(HttpMethod.Post, "/api/student/pond/adopt", new AdoptDolphinCommand("bottlenose", "Phin live"), studentToken)));
    Check(adoptions.Count(r => r.StatusCode == HttpStatusCode.OK) == 1 && adoptions.Count(r => r.StatusCode == HttpStatusCode.Conflict) == 1, "Concurrent adoption creates exactly one dolphin");
    foreach (var response in adoptions) response.Dispose();
    var claims = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Ok<PondClaimResultDto>(HttpMethod.Post, "/api/student/pond/claim")));
    Check(claims.Sum(c => c.TotalAdded) == 0 && claims.All(c => c.State.Dolphin!.CoinBalance == PondCatalog.CheckInWeek[0]),
        "Adoption transfers banked login coins; concurrent claims never pay them twice");
    var forgedClaim = await Ok<PondClaimResultDto>(HttpMethod.Post, "/api/student/pond/claim", new { amount = 999999, studentId = other.Id });
    Check(forgedClaim.TotalAdded == 0 && forgedClaim.State.Dolphin!.CoinBalance == PondCatalog.CheckInWeek[0], "Forged claim body cannot mint coins or target another student");
    using (var anonymousVocab = await Send(HttpMethod.Get, "/api/student/vocab"))
        Check(anonymousVocab.StatusCode == HttpStatusCode.Unauthorized, "Anonymous vocabulary access denied");
    await Status(HttpMethod.Get, "/api/student/vocab", HttpStatusCode.Forbidden, token: Token(mentor));
    var overview = await Ok<VocabOverviewDto>(HttpMethod.Get, "/api/student/vocab");
    Check(overview.TotalWords == 690 && overview.Lists.Count == 23, "The real word bank has 23 stages and 690 words");
    await Status(HttpMethod.Post, "/api/student/vocab/study", HttpStatusCode.BadRequest, new { list = 99, lesson = 1 });
    var studyOne = await Ok<VocabStudyStateDto>(HttpMethod.Post, "/api/student/vocab/study", new { list = 2, lesson = 1 });
    var studyTwo = await Ok<VocabStudyStateDto>(HttpMethod.Post, "/api/student/vocab/study", new { list = 2, lesson = 2 });
    await Fixture((_, db) =>
    {
        foreach (var study in db.VocabStudySessions.Where(s => s.StudentId == student.Id))
        {
            study.ActiveSeconds = 40;
            study.LastActivityAt = DateTimeOffset.UtcNow.AddSeconds(-20);
        }
    });
    await Status(HttpMethod.Post, $"/api/student/vocab/study/{studyOne.SessionId}/ping", HttpStatusCode.NotFound, token: Token(other));
    var pings = await Task.WhenAll(new[] { studyOne, studyTwo }.Select(s => Ok<VocabStudyStateDto>(HttpMethod.Post, $"/api/student/vocab/study/{s.SessionId}/ping")));
    Check(pings.Sum(p => p.CreditedCoins) == 2, "Concurrent study tabs share elapsed time and credit one real minute, not two");
    var vocabTest = await Ok<VocabTestDto>(HttpMethod.Post, "/api/student/vocab/tests", new { list = 1, lesson = 1 });
    Check(vocabTest.Questions.Count == 10, "The real server generates ten vocabulary questions");
    List<VocabQuestion> answerKey;
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var attempt = await db.VocabTestAttempts.SingleAsync(a => a.Id == vocabTest.AttemptId);
        // Server-owned test setup exercises timing/payment without waiting in real time.
        attempt.StartedAt = DateTimeOffset.UtcNow.AddMinutes(-1);
        answerKey = VocabQuestions.Deserialize(attempt.QuestionsJson);
        await db.SaveChangesAsync();
    }
    foreach (var question in answerKey)
    {
        var answer = await Ok<VocabAnswerResultDto>(HttpMethod.Post, $"/api/student/vocab/tests/{vocabTest.AttemptId}/answers",
            new { questionId = question.Id, choice = question.CorrectOption, text = question.Kind == VocabQuestionKind.Spell ? question.CorrectText : null });
        Check(answer.Correct, "Vocabulary answers are graded by the real server");
    }
    await Status(HttpMethod.Post, $"/api/student/vocab/tests/{vocabTest.AttemptId}/finish", HttpStatusCode.NotFound, token: Token(other));
    var finishedTests = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => Ok<VocabTestResultDto>(HttpMethod.Post, $"/api/student/vocab/tests/{vocabTest.AttemptId}/finish")));
    Check(finishedTests.Sum(r => r.CreditedCoins) == 50 && finishedTests.All(r => r.Perfect), "Concurrent test completion pays the perfect score exactly once");
    await Status(HttpMethod.Post, "/api/student/vocab/tests", HttpStatusCode.Conflict, new { list = 1, lesson = 1 });
    var notebook = await Ok<VocabNotebookDto>(HttpMethod.Get, "/api/student/vocab/notebook");
    Check(notebook.Words.Count == 10, "Completed answers persist in the student's notebook");
    var privateNotebook = await (await Send(HttpMethod.Get, "/api/student/vocab/notebook", token: Token(other))).Content.ReadFromJsonAsync<VocabNotebookDto>();
    Check(privateNotebook!.Words.Count == 0, "Another student cannot see private vocabulary progress");
    await Status(HttpMethod.Post, "/api/student/pond/buy", HttpStatusCode.BadRequest, new { itemKey = "sea_pearl", quantity = 1, price = 0 });
    await Status(HttpMethod.Post, "/api/student/pond/upgrade", HttpStatusCode.BadRequest, new { requestId = Guid.NewGuid(), expectedLevel = 1, success = true });
    using (var forgedJwt = await Send(HttpMethod.Get, "/api/student/pond", token: studentToken[..^8] + "AAAAAAAA"))
        Check(forgedJwt.StatusCode == HttpStatusCode.Unauthorized, "A modified JWT signature is rejected");
    await Status(HttpMethod.Post, "/api/student/pond/buy", HttpStatusCode.BadRequest, new BuyPondItemCommand("fish_snack", 0));
    await Status(HttpMethod.Post, "/api/student/pond/buy", HttpStatusCode.BadRequest, new BuyPondItemCommand("fish_snack", 100));
    var beforePurchase = await Ok<PondStateDto>(HttpMethod.Get, "/api/student/pond");
    var bought = await Ok<PondStateDto>(HttpMethod.Post, "/api/student/pond/buy", new BuyPondItemCommand("fish_snack", 2));
    Check(bought.Dolphin!.CoinBalance == beforePurchase.Dolphin!.CoinBalance - 20 && bought.Items.Single(i => i.Key == "fish_snack").Quantity == 2, "Bulk food purchase deducts the exact total");
    await Status(HttpMethod.Post, "/api/student/pond/buy", HttpStatusCode.Conflict, new BuyPondItemCommand("sea_pearl", 99));
    var feeds = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => Send(HttpMethod.Post, "/api/student/pond/feed", new FeedDolphinCommand("fish_snack"), studentToken)));
    Check(feeds.Count(r => r.StatusCode == HttpStatusCode.OK) == 2 && feeds.Count(r => r.StatusCode == HttpStatusCode.Conflict) == 3, "Concurrent feeding consumes only available food");
    foreach (var response in feeds) response.Dispose();
    var fed = await Ok<PondStateDto>(HttpMethod.Get, "/api/student/pond");
    Check(fed.Items.Single(i => i.Key == "fish_snack").Quantity == 0 && fed.Dolphin!.WeightGrams > 5000, "Feeding persists and stock never becomes negative");
    await Status(HttpMethod.Put, "/api/student/pond/equip", HttpStatusCode.Conflict, new EquipPondItemCommand("decor", "seagrass"));
    await Status(HttpMethod.Put, "/api/student/pond/equip", HttpStatusCode.BadRequest, new EquipPondItemCommand("hat", "fish_snack"));
    Check((await (await Send(HttpMethod.Get, "/api/student/pond", token: Token(other))).Content.ReadFromJsonAsync<PondStateDto>())!.Dolphin is null, "Other students cannot see the owner's inventory");

    async Task Fixture(Action<StudentDolphin, ApplicationDbContext> change)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var d = await db.StudentDolphins.SingleAsync(d => d.StudentId == student.Id);
        change(d, db);
        await db.SaveChangesAsync();
    }
    var beforeChange = await Ok<PondStateDto>(HttpMethod.Get, "/api/student/pond");
    await Status(HttpMethod.Post, "/api/student/pond/change", HttpStatusCode.BadRequest,
        new { requestId = Guid.NewGuid(), species = "pink", name = "Forged", expectedUpdatedAt = beforeChange.Dolphin!.UpdatedAt, coinBalance = 999999 });
    var switches = new[] { "pink", "orca" }.Select(species => new ChangeDolphinCommand(Guid.NewGuid(), species, "Changed Phin", beforeChange.Dolphin!.UpdatedAt)).ToArray();
    var switchResponses = await Task.WhenAll(switches.Select(command => Send(HttpMethod.Post, "/api/student/pond/change", command, studentToken)));
    Check(switchResponses.Count(r => r.StatusCode == HttpStatusCode.OK) == 1 && switchResponses.Count(r => r.StatusCode == HttpStatusCode.Conflict) == 1,
        "Concurrent species changes from the same view allow exactly one reset");
    var winner = switches[Array.FindIndex(switchResponses, r => r.StatusCode == HttpStatusCode.OK)];
    foreach (var r in switchResponses) r.Dispose();
    var switched = await Ok<PondStateDto>(HttpMethod.Get, "/api/student/pond");
    Check(switched.Dolphin!.Species == winner.Species && switched.Dolphin.WeightGrams == 5000 && switched.Dolphin.GrowthLevel == 1
        && switched.Dolphin.StoredNutritionGrams == 0 && switched.Dolphin.CoinBalance == beforeChange.Dolphin!.CoinBalance
        && switched.Dolphin.CoinsEarnedTotal == beforeChange.Dolphin.CoinsEarnedTotal && switched.Dolphin.AdoptedAt == beforeChange.Dolphin.AdoptedAt,
        "Species reset persists 5kg/level 1 without changing wallet, earned coins or original adoption date");
    await Fixture((d, _) => { d.WeightGrams = 6500; d.StoredNutritionGrams = 100; });
    var retriedChange = await Ok<PondStateDto>(HttpMethod.Post, "/api/student/pond/change", winner);
    Check(retriedChange.Dolphin!.WeightGrams == 6600 && retriedChange.Dolphin.StoredNutritionGrams == 0,
        "Lost-response retry preserves later combined mass under the immediate-growth display rules");
    using (var scope = app.Services.CreateScope())
    {
        var raw = await scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().StudentDolphins.AsNoTracking().SingleAsync(d => d.StudentId == student.Id);
        Check(raw.WeightGrams == 6500 && raw.StoredNutritionGrams == 100, "An idempotent change retry does not rewrite subsequent stored growth");
    }
    await Status(HttpMethod.Post, "/api/student/pond/change", HttpStatusCode.Conflict, winner with { Name = "Altered request" });
    await Status(HttpMethod.Post, "/api/student/pond/change", HttpStatusCode.NotFound, winner with { RequestId = Guid.NewGuid() }, token: Token(other));
    // Server-owned fixtures prove AI tables remain writable/readable after RLS,
    // and earnings depend on exchanges rather than idle session duration.
    await Fixture((_, db) =>
    {
        var now = DateTimeOffset.UtcNow;
        for (var n = 0; n < 8; n++)
            db.AiPracticeSessions.Add(new AiPracticeSession
            {
                StudentId = student.Id, ScenarioId = "pond-acceptance", ScenarioTitle = "Verified practice",
                AiRole = "Tutor", Status = "Completed", OverallScore = 60, SummaryFeedbackJson = "{}",
                CreatedAt = now.AddMinutes(-5), CompletedAt = now, UpdatedAt = now,
                Turns = Enumerable.Range(0, 3).Select(i => new AiPracticeTurn
                {
                    Role = "user", Content = $"I practise useful sentence {i}", FeedbackJson = "{}",
                    CreatedAt = now.AddMinutes(-1),
                }).ToList(),
            });
    });
    var practiceReward = await Ok<PondClaimResultDto>(HttpMethod.Post, "/api/student/pond/claim");
    Check(practiceReward.TotalAdded == 640 && practiceReward.Added.All(e => e.SourceType == "practice"),
        "Backend can save and reward completed AI exchanges after RLS; earnings exceed a daily cap");
    Check((await Ok<PondClaimResultDto>(HttpMethod.Post, "/api/student/pond/claim")).TotalAdded == 0,
        "Repeated AI reward claims cannot repay a completed session");
    await Fixture((d, db) => { d.CoinBalance = 100_000; d.CoinsEarnedTotal = 100_000; d.GrowthLevel = 5; d.WeightGrams = 240_000; });
    var decorKeys = PondCatalog.Items.Where(i => i.Category == PondItemCategory.Decor).Select(i => i.Key).ToArray();
    foreach (var key in decorKeys)
    {
        await Ok<PondStateDto>(HttpMethod.Post, "/api/student/pond/buy", new BuyPondItemCommand(key));
        await Ok<PondStateDto>(HttpMethod.Put, "/api/student/pond/equip", new EquipPondItemCommand("decor", key));
    }
    var decorated = await Ok<PondStateDto>(HttpMethod.Get, "/api/student/pond");
    Check(decorated.Dolphin!.Equipment.Decor.SequenceEqual(decorKeys), "Every owned decoration persists together after fresh GET");
    await Ok<PondStateDto>(HttpMethod.Put, "/api/student/pond/equip", new EquipPondItemCommand("decor", "kelp"));
    await Ok<PondStateDto>(HttpMethod.Put, "/api/student/pond/equip", new EquipPondItemCommand("decor", "kelp"));
    await Ok<PondStateDto>(HttpMethod.Post, "/api/student/pond/buy", new BuyPondItemCommand("sea_pearl", 999));
    await Status(HttpMethod.Post, "/api/student/pond/buy", HttpStatusCode.Conflict, new BuyPondItemCommand("sea_pearl", 1));
    var successes = 0; var failures = 0;
    for (var attempt = 0; attempt < 20 && (successes == 0 || failures == 0); attempt++)
    {
        await Fixture((d, _) => { d.GrowthLevel = 1; d.WeightGrams = 20_000; d.StoredNutritionGrams = 0; });
        var command = new UpgradeDolphinCommand(Guid.NewGuid(), 1);
        var previous = await Ok<PondStateDto>(HttpMethod.Get, "/api/student/pond");
        var result = await Ok<PondUpgradeResultDto>(HttpMethod.Post, "/api/student/pond/upgrade", command);
        var retry = await Ok<PondUpgradeResultDto>(HttpMethod.Post, "/api/student/pond/upgrade", command);
        Check(result.Outcome == retry.Outcome, "Upgrade retry returns the persisted result");
        Check(result.State.Dolphin!.UpgradeAttempts == retry.State.Dolphin!.UpgradeAttempts, "Upgrade retry does not charge twice");
        Check(previous.Items.Single(i => i.Key == "sea_pearl").Quantity - retry.State.Items.Single(i => i.Key == "sea_pearl").Quantity == 3, "Upgrade consumes ingredients exactly once");
        Check(result.State.Dolphin.WeightGrams == 20_000 && result.State.Dolphin.GrowthLevel == (result.Outcome.Success ? 2 : 1), "Upgrade preserves weight and changes level only on success");
        if (result.Outcome.Success) successes++; else failures++;
    }
    Check(successes > 0 && failures > 0, "Real random upgrades exercised both success and failure");
    // Leave a disposable browser fixture ready for a real third breakthrough.
    await Fixture((d, db) => {
        d.GrowthLevel = 3; d.WeightGrams = 150_000; d.StoredNutritionGrams = 0; d.Species = "hector";
        db.DolphinInventoryItems.AddRange(new DolphinInventoryItem { DolphinId = d.Id, ItemKey = "reef_crystal", Quantity = 30 },
            new DolphinInventoryItem { DolphinId = d.Id, ItemKey = "ocean_core", Quantity = 20 });
    });
    // Enough genuine fixture rows to verify top ten, a three-place podium and a viewer outside it.
    await Fixture((_, db) =>
    {
        for (var n = 1; n <= 12; n++)
        {
            var rival = new User { FullName = $"Ranking student {n}", Email = $"rank-{schema}-{n}@example.test", Role = UserRole.Student, PasswordHash = student.PasswordHash };
            db.StudentDolphins.Add(new StudentDolphin
            {
                Student = rival, Name = $"Rank Phin {n}", Species = PondCatalog.Species[n % PondCatalog.Species.Length],
                WeightGrams = 30000 + n * 5000, GrowthLevel = 3, WeightUpdatedOn = PondCatalog.VietnamDate(DateTime.UtcNow),
            });
        }
    });
    var ledger = await Ok<PondLedgerDto>(HttpMethod.Get, "/api/student/pond/ledger?page=2&pageSize=8");
    Check(ledger.Total > 8 && ledger.Items.Count <= 8 && ledger.Page == 2, "Real coin ledger paginates in PostgreSQL");
    var board = await Ok<PondLeaderboardDto>(HttpMethod.Get, "/api/student/pond/leaderboard");
    Check(board.Me?.IsMe == true && board.Me.Rank == 1, "Database-ranked leaderboard returns the current student");
    // The browser checks sign in as the other student, who has studied today by now: a dashboard visit banks that study day's coins.
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var studied = DateTimeOffset.UtcNow;
        db.AiPracticeSessions.Add(new AiPracticeSession
        {
            StudentId = other.Id, ScenarioId = "pond-acceptance", ScenarioTitle = "Study day", AiRole = "Tutor", Status = "Completed",
            CreatedAt = studied.AddMinutes(-5), CompletedAt = studied, UpdatedAt = studied,
        });
        await db.SaveChangesAsync();
    }
    await File.WriteAllTextAsync(Path.Combine(output, "fixture.json"), JsonSerializer.Serialize(new { email = student.Email, loginEmail = other.Email, password, finishKey, schema, api = "http://127.0.0.1:5258" }));
    await File.WriteAllTextAsync(Path.Combine(output, "api-report.json"), JsonSerializer.Serialize(new { checks, isolatedSchema = schema, realPostgreSql = true, sharedSchemaMigrated = false }, new JsonSerializerOptions { WriteIndented = true }));
    Console.WriteLine($"PASS: {checks.Count} API/database assertions. Disposable browser fixture is ready on port 5258.");
    if (args.Contains("--serve"))
        try { await Task.Delay(Timeout.Infinite, finish.Token); } catch (OperationCanceledException) { }
}
finally
{
    if (app is not null) { await app.StopAsync(); await app.DisposeAsync(); }
    NpgsqlConnection.ClearAllPools();
    if (created)
    {
        if (!Regex.IsMatch(schema, @"^helix_pond_verify_[0-9a-f]{32}$")) throw new InvalidOperationException("Unsafe cleanup target.");
        await using var cn = new NpgsqlConnection(source);
        await cn.OpenAsync();
        await using (var drop = new NpgsqlCommand($"DROP SCHEMA \"{schema}\" CASCADE", cn)) await drop.ExecuteNonQueryAsync();
        Check(before == await SharedFingerprint(cn), "Shared schema and migration history remained unchanged");
        await using var missing = new NpgsqlCommand("SELECT NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = @name)", cn);
        missing.Parameters.AddWithValue("name", schema);
        Check((bool)(await missing.ExecuteScalarAsync())!, "Owned verification schema was removed");
        await File.WriteAllTextAsync(Path.Combine(output, "cleanup-report.json"), JsonSerializer.Serialize(new { sharedSchemaUnchanged = true, isolatedSchemaRemoved = true }));
        var fixturePath = Path.Combine(output, "fixture.json");
        if (File.Exists(fixturePath))
        {
            using var fixture = JsonDocument.Parse(await File.ReadAllTextAsync(fixturePath));
            if (fixture.RootElement.GetProperty("schema").GetString() == schema) File.Delete(fixturePath);
        }
    }
}

void Check(bool condition, string message)
{
    if (!condition) throw new InvalidOperationException("POND_ACCEPTANCE_FAILED: " + message);
    checks.Add(message);
    Console.WriteLine("PASS: " + message);
}

static async Task<string> SharedFingerprint(NpgsqlConnection cn)
{
    await using var command = new NpgsqlCommand("""
        SELECT coalesce((SELECT string_agg("MigrationId", ',' ORDER BY "MigrationId") FROM public."__EFMigrationsHistory"), '')
        || '|' || coalesce((SELECT string_agg(table_name || '.' || column_name || ':' || data_type, ',' ORDER BY table_name, ordinal_position)
            FROM information_schema.columns WHERE table_schema = 'public'), '')
        """, cn);
    return Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes((string)(await command.ExecuteScalarAsync())!)));
}
