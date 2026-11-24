// Opt-in real PostgreSQL/API/R2 acceptance. Never seeds or migrates the project DB.
using System.Net;
using System.IO.Compression;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using dotenv.net;
using Helix.API.Controllers;
using Helix.API.DependencyInjection;
using Helix.API.Extensions;
using Helix.API.Middlewares;
using Helix.Application;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;

if (!args.Contains("--verify") && !args.Contains("--serve"))
{
    Console.WriteLine("Opt in with --verify or --serve. Creates and removes only a fresh disposable PostgreSQL database.");
    return;
}
var directory = new DirectoryInfo(Directory.GetCurrentDirectory());
while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "backend", "Helix.slnx"))) directory = directory.Parent;
var root = directory?.FullName ?? throw new InvalidOperationException("Repository root not found.");
DotEnv.Load(new DotEnvOptions(envFilePaths: [Environment.GetEnvironmentVariable("HELIX_ACCEPTANCE_ENV") ?? Path.Combine(root, "backend/.env")]));
var configuration = new ConfigurationBuilder().AddJsonFile(Path.Combine(root, "backend/src/Helix.API/appsettings.json")).AddEnvironmentVariables().Build();
var sourceConnection = configuration.GetConnectionString("DefaultConnection") ?? throw new InvalidOperationException("Missing database configuration.");
var source = new NpgsqlConnectionStringBuilder(sourceConnection);
var database = "helix_grading_verify_" + Guid.NewGuid().ToString("N")[..12];
var isolated = new NpgsqlConnectionStringBuilder(sourceConnection) { Database = database, MaxPoolSize = 3, Pooling = true }.ConnectionString;
var ownedKeys = new HashSet<string>(StringComparer.Ordinal);
var created = false;
var storageClean = true;
WebApplication? app = null;
using var finish = new CancellationTokenSource(TimeSpan.FromMinutes(60));
var finishKey = Convert.ToHexString(RandomNumberGenerator.GetBytes(24));
try
{
    await Ddl(true);
    created = true;
    Console.WriteLine("Created owned disposable database: " + database);
    var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Acceptance" });
    builder.WebHost.UseUrls("http://127.0.0.1:4254");
    builder.Configuration.AddConfiguration(configuration).AddInMemoryCollection(new Dictionary<string, string?> {
        ["ConnectionStrings:DefaultConnection"] = isolated,
        ["Jwt:Secret"] = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)),
        ["RateLimiting:Auth:PermitLimit"] = "100"
    });
    builder.Logging.ClearProviders();
    builder.Services.AddApplicationServices();
    builder.Services.AddInfrastructureServices(builder.Configuration, builder.Environment);
    builder.Services.AddApiServices();
    builder.Services.AddRateLimitingPolicy(builder.Configuration);
    builder.Services.AddSignalR();
    builder.Services.AddScoped<INotificationRealtimeService, Helix.API.Services.NotificationRealtimeService>();
    builder.Services.AddControllers().AddApplicationPart(typeof(GradesController).Assembly).AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
    builder.Services.RemoveAll<IHostedService>(); // Never run mail, import, cleanup or finalization workers.
    app = builder.Build();
    var password = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)) + "a!";
    User mentor, outsider, student;
    Assignment assignment, editable, racing, replaceable, retryCollision, quiz, wordAssignment;
    Material wordMaterial;
    AssignmentAttachment wordAttachment;
    Submission submission, quizSubmission;
    byte[] fileBytes = Encoding.ASCII.GetBytes("%PDF-1.4\n% HELIX disposable grading acceptance file\n%%EOF");
    byte[] wordBytes;
    using (var document = new MemoryStream())
    {
        using (var zip = new ZipArchive(document, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var (name, xml) in new[]
            {
                ("[Content_Types].xml", "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/></Types>"),
                ("_rels/.rels", "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/></Relationships>"),
                ("word/document.xml", "<w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body><w:p><w:r><w:t>Owned Word download verification.</w:t></w:r></w:p></w:body></w:document>")
            })
            {
                using var writer = new StreamWriter(zip.CreateEntry(name).Open());
                writer.Write(xml);
            }
        }
        wordBytes = document.ToArray();
    }
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        await db.Database.MigrateAsync();
        var hash = BCrypt.Net.BCrypt.HashPassword(password, 12);
        User Actor(string name, UserRole role) => new() { FullName = "Grading Verify " + name, Email = Guid.NewGuid().ToString("N") + "@acceptance.invalid", PasswordHash = hash, Role = role, Status = UserStatus.Active };
        mentor = Actor("Mentor", UserRole.Mentor); outsider = Actor("Other mentor", UserRole.Mentor); student = Actor("Student", UserRole.Student);
        var coordinator = Actor("Coordinator", UserRole.Coordinator);
        db.Users.AddRange(mentor, outsider, student, coordinator);
        var program = new Helix.Domain.Entities.Program { Name = "Disposable grading verification", Status = ProgramStatus.Active, Coordinator = coordinator };
        var course = new Course { Name = "Acceptance English", Program = program, Status = CourseStatus.Active };
        var classroom = new Class { Name = "Grading verification class", Course = course, Mentor = mentor, Status = ClassStatus.InProgress };
        db.Classes.Add(classroom);
        db.Enrollments.Add(new Enrollment { Class = classroom, Student = student, EnrolledAt = DateTimeOffset.UtcNow.AddDays(-2) });
        var skill = await db.SkillAreas.FirstOrDefaultAsync();
        if (skill is null) { skill = new SkillArea { Name = "Reading" }; db.SkillAreas.Add(skill); }
        Assignment Task(string title) => new() { Title = title, Class = classroom, SkillArea = skill, Creator = mentor, Deadline = DateTimeOffset.UtcNow.AddDays(1), Status = AssignmentStatus.Published, MaxScore = 10 };
        assignment = Task("Review and grade a submitted response"); editable = Task("Safe revert without submissions"); racing = Task("Submission and revert locking");
        replaceable = Task("Owned file submission and replacement verification");
        replaceable.AllowResubmission = true;
        replaceable.MaxResubmissionCount = 1;
        retryCollision = Task("Owned retry collision verification");
        quiz = Task("Owned legacy multi-choice review verification");
        wordAssignment = Task("Owned Word download verification");
        quiz.Exercise = new AssignmentExercise
        {
            Status = "approved", ApprovedAt = DateTimeOffset.UtcNow,
            DraftJson = ExerciseJson.Write(new ExerciseDraftDto(
                [new("q1", "MultipleChoice", "Select colors.", "",
                    [new("A", "Red"), new("B", "Blue"), new("C", "Green")], ["A", "C"], 10, 1, true, null, "SECRET explanation")], [1], "Reviewed"))
        };
        db.Assignments.AddRange(assignment, editable, racing, replaceable, retryCollision, quiz, wordAssignment);
        quizSubmission = new Submission
        {
            Assignment = quiz, Student = student, Status = SubmissionStatus.Submitted, SubmittedAt = DateTimeOffset.UtcNow,
            TextResponse = "1. Select colors.\nAnswer: B,C",
            ExerciseAnswersJson = ExerciseJson.Write(new ExerciseAnswerDto[] { new("q1", "B,C") }), ExerciseSuggestedScore = 0
        };
        db.Submissions.Add(quizSubmission);
        submission = new Submission { Assignment = assignment, Student = student, Status = SubmissionStatus.Submitted, SubmittedAt = DateTimeOffset.UtcNow, TextResponse = "My favourite animal is a cat. It is friendly.", ExerciseSuggestedScore = 5 };
        db.Submissions.Add(submission);
        await db.SaveChangesAsync();
        quiz.Exercise.ApprovedBy = mentor.Id; // Database-generated actor ID is available only after the first save.
        var storage = scope.ServiceProvider.GetRequiredService<IFileStorageService>();
        var key = storage.GenerateStorageKey("grading-verification.pdf");
        ownedKeys.Add(key); // Record the exact owned key before the remote write.
        await storage.UploadFileAtKeyAsync(new MemoryStream(fileBytes), "grading-verification.pdf", "application/pdf", key);
        db.SubmissionFiles.Add(new SubmissionFile { Submission = submission, FileName = "grading-verification.pdf", FileUrl = key, FileSize = fileBytes.Length });
        var materialKey = storage.GenerateStorageKey("word-material.docx");
        var attachmentKey = storage.GenerateStorageKey("word-attachment.docx");
        foreach (var wordKey in new[] { materialKey, attachmentKey })
        {
            ownedKeys.Add(wordKey);
            await storage.UploadFileAtKeyAsync(new MemoryStream(wordBytes), "word-verification.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document", wordKey);
        }
        wordMaterial = new Material { Title = "Owned Word document", FileType = FileType.Docx,
            FileUrl = materialKey, FileSize = wordBytes.Length, SkillArea = skill, Uploader = mentor,
            LibraryOwnerId = mentor.Id, ClassMaterials = [new() { Class = classroom, AttachedBy = mentor.Id }] };
        wordAttachment = new AssignmentAttachment { Assignment = wordAssignment, FileName = "word-verification.docx", FileUrl = attachmentKey };
        db.Materials.Add(wordMaterial);
        db.AssignmentAttachments.Add(wordAttachment);
        await db.SaveChangesAsync();
    }
    app.UseMiddleware<ExceptionHandlingMiddleware>();
    app.UseRateLimiter(); app.UseAuthentication(); app.UseAuthorization();
    app.MapControllers(); app.MapHub<Helix.API.Hubs.NotificationHub>("/hubs/notifications");
    app.MapGet("/acceptance/fixture", () => new { password, mentor = new { mentor.Email, mentor.Id }, student = new { student.Email, student.Id }, assignmentId = assignment.Id, submissionId = submission.Id, finishKey });
    app.MapPost("/acceptance/finish", (HttpRequest request) => { if (request.Headers["X-Acceptance-Key"] != finishKey) return Results.Unauthorized(); finish.Cancel(); return Results.Ok(); });
    await app.StartAsync();
    using var http = new HttpClient { BaseAddress = new Uri("http://127.0.0.1:4254"), Timeout = TimeSpan.FromSeconds(45) };
    string Token(User actor) { using var scope = app.Services.CreateScope(); return scope.ServiceProvider.GetRequiredService<ITokenService>().GenerateAccessToken(actor.Id, actor.Email, actor.Role.ToString(), actor.SecurityVersion); }
    var mentorToken = Token(mentor); var studentToken = Token(student); var outsiderToken = Token(outsider);
    async Task<JsonNode?> Request(HttpMethod method, string path, string token, object? body = null, HttpStatusCode expected = HttpStatusCode.OK)
    {
        using var request = new HttpRequestMessage(method, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null) request.Content = JsonContent.Create(body);
        using var response = await http.SendAsync(request);
        if (response.StatusCode != expected) throw new InvalidOperationException($"{method} {path}: expected {(int)expected}, received {(int)response.StatusCode}");
        var text = await response.Content.ReadAsStringAsync();
        if (response.Content.Headers.ContentType?.MediaType == "text/plain") return System.Text.Json.Nodes.JsonValue.Create(text);
        return text.Length == 0 ? null : JsonNode.Parse(text);
    }
    async Task<JsonNode> Detail() => (await Request(HttpMethod.Get, $"/api/submissions/{submission.Id}", mentorToken))!;
    using (var request = new HttpRequestMessage(HttpMethod.Post, "/api/submissions"))
    {
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", studentToken);
        request.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString());
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(wordAssignment.Id.ToString(System.Globalization.CultureInfo.InvariantCulture)), "AssignmentId");
        var file = new ByteArrayContent(wordBytes);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
        form.Add(file, "Files", "word-verification.docx");
        request.Content = form;
        using var response = await http.SendAsync(request);
        Require(response.IsSuccessStatusCode, "Actual Student multipart Word upload succeeds");
        var uploadedWord = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        foreach (var token in new[] { mentorToken, studentToken })
        foreach (var path in new[]
        {
            $"/api/materials/{wordMaterial.Id}/access-url?download=true",
            $"/api/assignments/{wordAssignment.Id}/attachments/{wordAttachment.Id}/access-url?download=true",
            $"/api/submissions/{uploadedWord["id"]!.GetValue<long>()}/files/{uploadedWord["files"]![0]!["id"]!.GetValue<long>()}/access-url?download=true"
        })
        {
            var wordAccess = (await Request(HttpMethod.Get, path, token))!;
            var signedUrl = wordAccess is System.Text.Json.Nodes.JsonValue ? wordAccess.GetValue<string>() : wordAccess["url"]!.GetValue<string>();
            using var download = await http.GetAsync(signedUrl);
            Require(download.IsSuccessStatusCode && download.Content.Headers.ContentDisposition?.DispositionType == "attachment" &&
                (download.Content.Headers.ContentDisposition?.FileNameStar ?? "").EndsWith(".docx", StringComparison.OrdinalIgnoreCase) &&
                (await download.Content.ReadAsByteArrayAsync()).SequenceEqual(wordBytes),
                "Authorized Mentor/Student Word download returns attachment disposition, .docx filename and exact original bytes");
        }
    }
    foreach (var (token, maySeeSuggestion) in new[] { (mentorToken, true), (studentToken, false) })
    {
        var quizDetail = (await Request(HttpMethod.Get, $"/api/submissions/{quizSubmission.Id}", token))!;
        var quizPage = (await Request(HttpMethod.Get, $"/api/submissions?assignmentId={quiz.Id}", token))!;
        foreach (var result in new[] { quizDetail, quizPage["items"]![0]! })
        {
            Require(result["textResponse"]!.GetValue<string>() == "1. Select colors.\nAnswer: Blue; Green" &&
                !result.ToJsonString().Contains("SECRET", StringComparison.Ordinal) &&
                (result["exerciseSuggestedScore"] is not null) == maySeeSuggestion,
                "Actual submission detail/list expands legacy selected choices and preserves Student/Mentor score privacy");
        }
    }
    using (var scope = app.Services.CreateScope())
    {
        var persisted = await scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().Submissions.AsNoTracking()
            .SingleAsync(s => s.Id == quizSubmission.Id);
        Require(persisted.TextResponse == "1. Select colors.\nAnswer: B,C" && persisted.ExerciseSuggestedScore == 0,
            "Reading legacy multi-choice work does not rewrite submitted text or alter the suggested score");
    }
    var detail = await Detail();
    Require(detail["textResponse"]!.GetValue<string>() == submission.TextResponse && detail["files"]!.AsArray().Count == 1, "Persisted text and file metadata are readable by assigned Mentor");
    Require(detail["exerciseSuggestedScore"]!.GetValue<decimal>() == 5, "Mentor detail retains suggested exercise score");
    var fileId = detail["files"]![0]!["id"]!.GetValue<long>();
    var access = await Request(HttpMethod.Get, $"/api/submissions/{submission.Id}/files/{fileId}/access-url", mentorToken);
    Require((await http.GetByteArrayAsync(access!["url"]!.GetValue<string>())).SequenceEqual(fileBytes), "Real R2 signed URL downloads exactly the submitted file");
    await Request(HttpMethod.Get, $"/api/submissions/{submission.Id}", outsiderToken, expected: HttpStatusCode.Forbidden);
    await Request(HttpMethod.Get, $"/api/submissions/{submission.Id}/files/{fileId}/access-url", outsiderToken, expected: HttpStatusCode.Forbidden);
    var version = detail["updatedAt"]!.GetValue<string>();
    object Grade(decimal score, string? reason = null, string? expectedVersion = null) => new { score, feedback = "Reviewed carefully.", changeReason = reason, expectedSubmissionUpdatedAt = expectedVersion ?? version };
    await Request(HttpMethod.Post, $"/api/grades/submissions/{submission.Id}", studentToken, Grade(7), HttpStatusCode.Forbidden);
    await Request(HttpMethod.Post, $"/api/grades/submissions/{submission.Id}", mentorToken, Grade(11), HttpStatusCode.Conflict);
    await Request(HttpMethod.Post, $"/api/grades/submissions/{submission.Id}", mentorToken, Grade(7.5m));
    detail = await Detail();
    Require(detail["status"]!.GetValue<string>() == "Graded" && detail["currentGrade"]!["score"]!.GetValue<decimal>() == 7.5m && detail["updatedAt"]!.GetValue<string>() != version, "Real database persists grade before deadline and advances submission version");
    var hidden = await Request(HttpMethod.Get, $"/api/submissions/{submission.Id}", studentToken);
    Require(hidden!["currentGrade"] is null && hidden["exerciseSuggestedScore"] is null, "Unreturned grade and private suggested score remain hidden from Student");
    await Request(HttpMethod.Post, $"/api/grades/submissions/{submission.Id}", mentorToken, Grade(8, "Stale edit"), HttpStatusCode.Conflict);
    version = detail["updatedAt"]!.GetValue<string>();
    await Request(HttpMethod.Post, $"/api/grades/submissions/{submission.Id}", mentorToken, Grade(8), HttpStatusCode.Conflict);
    await Request(HttpMethod.Post, $"/api/grades/submissions/{submission.Id}", mentorToken, Grade(8, "Reviewed rubric again"));
    detail = await Detail(); version = detail["updatedAt"]!.GetValue<string>();
    var history = (await Request(HttpMethod.Get, $"/api/grades/submissions/{submission.Id}/history", mentorToken))!.AsArray();
    Require(history.Count == 2 && history.Count(row => row!["isCurrent"]!.GetValue<bool>()) == 1, "Correction preserves history with exactly one current grade");
    await Request(HttpMethod.Post, $"/api/grades/submissions/{submission.Id}/return", mentorToken, new { expectedSubmissionUpdatedAt = version });
    var returned = await Request(HttpMethod.Get, $"/api/submissions/{submission.Id}", studentToken);
    Require(returned!["status"]!.GetValue<string>() == "Returned" && returned["currentGrade"]!["score"]!.GetValue<decimal>() == 8, "Returned grade is readable by its Student");
    await Request(HttpMethod.Post, $"/api/grades/submissions/{submission.Id}/return", mentorToken, new { expectedSubmissionUpdatedAt = version }, HttpStatusCode.Conflict);
    detail = await Detail(); version = detail["updatedAt"]!.GetValue<string>();
    async Task<HttpStatusCode> ConcurrentCorrection(decimal score)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/grades/submissions/{submission.Id}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", mentorToken);
        request.Content = JsonContent.Create(Grade(score, "Concurrent rubric review"));
        using var response = await http.SendAsync(request);
        return response.StatusCode;
    }
    var outcomes = await System.Threading.Tasks.Task.WhenAll(ConcurrentCorrection(8.5m), ConcurrentCorrection(9));
    Require(outcomes.Count(status => status == HttpStatusCode.OK) == 1 && outcomes.Count(status => status == HttpStatusCode.Conflict) == 1,
        "Simultaneous real grade corrections accept one and reject the stale competitor with HTTP 409");
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        Require(await db.Notifications.CountAsync(item => item.UserId == student.Id && item.Type == NotificationType.GradeReturned) == 1, "Returning twice creates only one persisted notification");
        Require(await db.Grades.CountAsync(item => item.SubmissionId == submission.Id && item.IsCurrent) == 1, "Database filtered current-grade uniqueness remains satisfied");
    }
    // Real row-lock coordination: unpublish must wait for an in-flight submission policy read.
    await using (var blocker = new NpgsqlConnection(isolated))
    {
        await blocker.OpenAsync(); await using var transaction = await blocker.BeginTransactionAsync();
        await using var command = new NpgsqlCommand("SELECT 1 FROM assignments WHERE assignment_id = @id FOR SHARE", blocker, transaction);
        command.Parameters.AddWithValue("id", editable.Id); await command.ExecuteNonQueryAsync();
        var pending = Request(HttpMethod.Post, $"/api/assignments/{editable.Id}/unpublish", mentorToken, new { expectedUpdatedAt = editable.UpdatedAt });
        await System.Threading.Tasks.Task.Delay(400);
        Require(!pending.IsCompleted, "Revert waits on real PostgreSQL submission FOR SHARE lock");
        await transaction.CommitAsync(); await pending;
    }
    await using (var blocker = new NpgsqlConnection(isolated))
    {
        await blocker.OpenAsync(); await using var transaction = await blocker.BeginTransactionAsync();
        await using var command = new NpgsqlCommand("SELECT 1 FROM assignments WHERE assignment_id = @id FOR SHARE; INSERT INTO submissions (assignment_id, student_id, attempt_number, status, submitted_at) VALUES (@id, @student, 1, 'submitted', NOW())", blocker, transaction);
        command.Parameters.AddWithValue("id", racing.Id); command.Parameters.AddWithValue("student", student.Id); await command.ExecuteNonQueryAsync();
        var pending = Request(HttpMethod.Post, $"/api/assignments/{racing.Id}/unpublish", mentorToken, new { expectedUpdatedAt = racing.UpdatedAt }, HttpStatusCode.Conflict);
        await System.Threading.Tasks.Task.Delay(400);
        Require(!pending.IsCompleted, "Revert waits while the submission transaction is uncommitted");
        await transaction.CommitAsync(); await pending;
        Require(true, "Revert rechecks committed submissions after acquiring the parent lock and rejects safely");
    }
    async Task<JsonNode> SubmitPayload(long assignmentId, Guid retryKey, string text, bool includeFile, HttpStatusCode expected = HttpStatusCode.OK)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/submissions");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", studentToken);
        request.Headers.Add("Idempotency-Key", retryKey.ToString());
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(assignmentId.ToString(System.Globalization.CultureInfo.InvariantCulture)), "AssignmentId");
        form.Add(new StringContent(text), "TextResponse");
        if (includeFile)
        {
            var file = new ByteArrayContent(fileBytes);
            file.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
            form.Add(file, "Files", "replacement-verification.pdf");
        }
        request.Content = form;
        using var response = await http.SendAsync(request);
        Require(response.StatusCode == expected, $"Student multipart request returns expected HTTP {(int)expected}");
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
    }
    Task<JsonNode> SubmitFile(Guid retryKey) => SubmitPayload(replaceable.Id, retryKey, "Owned multipart answer.", true);

    // Previously the text-only body below and the PDF body produced the same hash.
    var collisionKey = Guid.NewGuid();
    var collisionText = $"Answer\nreplacement-verification.pdf|application/pdf|{fileBytes.Length}|{Convert.ToHexString(SHA256.HashData(fileBytes))}";
    var textOnly = await SubmitPayload(retryCollision.Id, collisionKey, collisionText, false);
    await SubmitPayload(retryCollision.Id, collisionKey, "Answer", true, HttpStatusCode.Conflict);
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var persisted = await db.Submissions.Include(s => s.Files).SingleAsync(s => s.AssignmentId == retryCollision.Id);
        Require(persisted.Id == textOnly["id"]!.GetValue<long>() && persisted.TextResponse == collisionText && persisted.Files.Count == 0,
            "Different text/PDF retry is rejected without changing the original attempt or adding file rows");
        Require(persisted.RequestFingerprint!.StartsWith("v2:") && persisted.RequestFingerprint.Length <= 64,
            "Versioned full SHA-256 fingerprint persists in the existing database column");
        persisted.RequestFingerprint = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(collisionText)));
        await db.SaveChangesAsync(); // Owned disposable data only: emulate a pre-fix submission.
    }
    await SubmitPayload(retryCollision.Id, collisionKey, "Answer", true, HttpStatusCode.Conflict);
    var legacyReplay = await SubmitPayload(retryCollision.Id, collisionKey, collisionText, false);
    Require(legacyReplay["id"]!.GetValue<long>() == textOnly["id"]!.GetValue<long>(),
        "Legacy fingerprint accepts an exact retry but rejects the colliding PDF payload");

    var retryKey = Guid.NewGuid();
    var firstUpload = await SubmitFile(retryKey);
    var uploadId = firstUpload["id"]!.GetValue<long>();
    var uploadVersion = firstUpload["updatedAt"]!.GetValue<string>();
    var replayedUpload = await SubmitFile(retryKey);
    Require(replayedUpload["id"]!.GetValue<long>() == uploadId, "Retry returns the same committed file submission");
    var uploadFileId = firstUpload["files"]![0]!["id"]!.GetValue<long>();
    var uploadedAccess = await Request(HttpMethod.Get, $"/api/submissions/{uploadId}/files/{uploadFileId}/access-url", studentToken);
    Require((await http.GetByteArrayAsync(uploadedAccess!["url"]!.GetValue<string>())).SequenceEqual(fileBytes), "Actual Student-uploaded R2 file round-trips byte-for-byte");

    // A closure committed while withdrawal waits must be observed after taking its policy locks.
    await using (var blocker = new NpgsqlConnection(isolated))
    {
        await blocker.OpenAsync(); await using var transaction = await blocker.BeginTransactionAsync();
        await using var command = new NpgsqlCommand("UPDATE assignments SET status='closed' WHERE assignment_id=@id", blocker, transaction);
        command.Parameters.AddWithValue("id", replaceable.Id); await command.ExecuteNonQueryAsync();
        var pending = Request(HttpMethod.Delete, $"/api/submissions/{uploadId}", studentToken,
            new { expectedUpdatedAt = uploadVersion }, HttpStatusCode.Conflict);
        await System.Threading.Tasks.Task.Delay(400);
        Require(!pending.IsCompleted, "Withdrawal waits for a concurrent assignment closure lock");
        await transaction.CommitAsync(); await pending;
    }
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var intact = await db.Submissions.AsNoTracking().Include(s => s.Files).SingleAsync(s => s.Id == uploadId);
        Require(intact.Status == SubmissionStatus.Submitted && intact.Files.Count == 1 && intact.TextResponse == "Owned multipart answer.",
            "Concurrent closure rejects withdrawal without erasing submitted work");
        var task = await db.Assignments.SingleAsync(a => a.Id == replaceable.Id);
        task.Status = AssignmentStatus.Published;
        var enrollment = await db.Enrollments.SingleAsync(e => e.ClassId == task.ClassId && e.StudentId == student.Id);
        enrollment.Status = EnrollmentStatus.Dropped;
        await db.SaveChangesAsync();
    }
    await Request(HttpMethod.Delete, $"/api/submissions/{uploadId}", studentToken,
        new { expectedUpdatedAt = uploadVersion }, HttpStatusCode.Forbidden);
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var enrollment = await db.Enrollments.SingleAsync(e => e.ClassId == replaceable.ClassId && e.StudentId == student.Id);
        enrollment.Status = EnrollmentStatus.Active; await db.SaveChangesAsync();
        // Fail after EF has staged file-reference removal and durable cleanup work.
        await db.Database.ExecuteSqlRawAsync("CREATE FUNCTION verify_reject_withdraw() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.status='not_submitted' THEN RAISE EXCEPTION 'injected withdrawal failure' USING ERRCODE='23514'; END IF; RETURN NEW; END $$; CREATE TRIGGER verify_reject_withdraw BEFORE UPDATE ON submissions FOR EACH ROW EXECUTE FUNCTION verify_reject_withdraw();");
    }
    await Request(HttpMethod.Delete, $"/api/submissions/{uploadId}", studentToken,
        new { expectedUpdatedAt = uploadVersion }, HttpStatusCode.InternalServerError);
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var intact = await db.Submissions.AsNoTracking().Include(s => s.Files).SingleAsync(s => s.Id == uploadId);
        Require(intact.Status == SubmissionStatus.Submitted && intact.Files.Count == 1 && intact.TextResponse == "Owned multipart answer." &&
            !await db.AssignmentFileDeletions.AnyAsync(d => d.StorageKey == intact.Files.Single().FileUrl),
            "Injected withdrawal failure rolls content, file references and cleanup queue back together");
        await db.Database.ExecuteSqlRawAsync("DROP TRIGGER verify_reject_withdraw ON submissions; DROP FUNCTION verify_reject_withdraw();");
    }
    await Request(HttpMethod.Delete, $"/api/submissions/{uploadId}", studentToken, new { expectedUpdatedAt = uploadVersion });
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var withdrawn = await db.Submissions.AsNoTracking().Include(s => s.Files).SingleAsync(s => s.Id == uploadId);
        Require(withdrawn.Status == SubmissionStatus.NotSubmitted && withdrawn.TextResponse is null && withdrawn.Files.Count == 0 &&
            await db.AssignmentFileDeletions.CountAsync() == 1,
            "Allowed file withdrawal persists consumed attempt and durable file cleanup atomically");
    }
    var lastUpload = await SubmitFile(Guid.NewGuid());
    var lastId = lastUpload["id"]!.GetValue<long>();
    await Request(HttpMethod.Delete, $"/api/submissions/{lastId}", studentToken,
        new { expectedUpdatedAt = lastUpload["updatedAt"]!.GetValue<string>() }, HttpStatusCode.Conflict);
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var last = await db.Submissions.AsNoTracking().Include(s => s.Files).SingleAsync(s => s.Id == lastId);
        Require(last.AttemptNumber == 2 && last.Status == SubmissionStatus.Submitted && last.Files.Count == 1 && last.TextResponse == "Owned multipart answer." &&
            await db.Submissions.CountAsync(s => s.AssignmentId == replaceable.Id) == 2 &&
            !await db.AssignmentFileDeletions.AnyAsync(d => d.StorageKey == last.Files.Single().FileUrl),
            "Last permitted file attempt cannot be withdrawn; answer, file and cleanup queue stay intact");
    }
    Console.WriteLine("GRADING_DATABASE_ACCEPTANCE_PASSED (real PostgreSQL, JWT/controllers, R2 multipart round-trip, grade history/privacy/concurrency, withdrawal rollback and policy locks)");
    if (args.Contains("--serve"))
    {
        Console.WriteLine("GRADING_ACCEPTANCE_READY http://127.0.0.1:4254 (loopback disposable fixtures; expires after 60 minutes)");
        try { await System.Threading.Tasks.Task.Delay(Timeout.Infinite, finish.Token); } catch (OperationCanceledException) { }
    }
}
catch (Exception failure)
{
    Console.Error.WriteLine("Grading acceptance failed: " + failure.GetType().Name + "; SQLSTATE=" + (failure.GetBaseException() as PostgresException)?.SqlState);
    if (failure is InvalidOperationException && failure.Message.StartsWith("ASSERT:")) Console.Error.WriteLine(failure.Message);
    if (failure.GetBaseException() is PostgresException postgresFailure)
        Console.Error.WriteLine("PostgreSQL diagnostic: " + postgresFailure.MessageText);
    Environment.ExitCode = 1;
}
finally
{
    if (app is not null)
    {
        using var scope = app.Services.CreateScope();
        var storage = scope.ServiceProvider.GetRequiredService<IFileStorageService>();
        if (created)
        {
            // Discover multipart uploads even if their response/assertion failed.
            // These keys can only come from this freshly owned disposable DB.
            try
            {
                var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
                ownedKeys.UnionWith(await db.SubmissionFiles.AsNoTracking().Select(f => f.FileUrl).ToListAsync());
                ownedKeys.UnionWith(await db.AssignmentFileDeletions.AsNoTracking().Select(f => f.StorageKey).ToListAsync());
            }
            catch { storageClean = false; Environment.ExitCode = 1; Console.Error.WriteLine("Cannot inventory owned files; disposable DB retained for recovery."); }
        }
        foreach (var key in ownedKeys)
        {
            try { if (!await storage.DeleteFileAsync(key)) throw new InvalidOperationException(); await using var remaining = await storage.DownloadFileAsync(key); if (remaining is not null) throw new InvalidOperationException(); }
            catch { storageClean = false; Environment.ExitCode = 1; Console.Error.WriteLine("Owned file cleanup failed; disposable DB retained for recovery."); }
        }
        await app.StopAsync(); await app.DisposeAsync();
    }
    if (created && storageClean)
    {
        NpgsqlConnection.ClearPool(new NpgsqlConnection(isolated));
        for (var attempt = 1; attempt <= 4; attempt++)
        {
            try
            {
                await Ddl(false);
                Console.WriteLine("Owned disposable DB and uploaded verification file removed. No project records removed.");
                break;
            }
            catch (NpgsqlException cleanupFailure) when (attempt < 4 && cleanupFailure.IsTransient)
            {
                Console.WriteLine("Transient connection failure while removing the owned test DB; retrying cleanup.");
                await System.Threading.Tasks.Task.Delay(1000);
            }
            catch (Exception cleanupFailure)
            {
                Environment.ExitCode = 1;
                Console.Error.WriteLine($"Owned DB cleanup failed ({cleanupFailure.GetType().Name}); recover only this retained test DB: {database}");
                break;
            }
        }
    }
}
void Require(bool condition, string label)
{
    if (!condition) throw new InvalidOperationException("ASSERT: " + label);
    Console.WriteLine("PASS: " + label);
}
async System.Threading.Tasks.Task Ddl(bool create)
{
    if (!Regex.IsMatch(database, "^helix_grading_verify_[a-f0-9]{12}$") || database == source.Database) throw new InvalidOperationException("Unsafe database target.");
    var adminConnection = new NpgsqlConnectionStringBuilder(sourceConnection) { Pooling = false }.ConnectionString;
    await using var connection = new NpgsqlConnection(adminConnection); await connection.OpenAsync();
    var quoted = new NpgsqlCommandBuilder().QuoteIdentifier(database);
    await using var command = new NpgsqlCommand(create ? "CREATE DATABASE " + quoted : "DROP DATABASE IF EXISTS " + quoted + " WITH (FORCE)", connection);
    await command.ExecuteNonQueryAsync();
}
