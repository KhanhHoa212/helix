using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Helix.API.Controllers;
using Helix.API.DependencyInjection;
using Helix.API.Middlewares;
using Helix.Application;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.Commands.FinalizeAttendance;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Npgsql;

namespace Helix.AttendanceAcceptance;

internal sealed class AcceptanceFailure(string message) : Exception(message);

internal sealed class AcceptanceClock : IDateTimeService
{
    private long _ticks = new DateTime(2026, 10, 13, 10, 0, 0, DateTimeKind.Utc).Ticks;
    public DateTime UtcNow => new(Interlocked.Read(ref _ticks), DateTimeKind.Utc);
    public void Set(int hour, int minute = 0, int second = 0) =>
        Interlocked.Exchange(ref _ticks, new DateTime(2026, 10, 13, hour, minute, second, DateTimeKind.Utc).Ticks);
}

internal sealed class AcceptanceRunner
{
    private const string Origin = "http://127.0.0.1:4251";
    private const string PolicyMigration = "20261013155411_AddCourseAttendancePolicy";
    private readonly AcceptanceClock _clock = new();
    private readonly SymmetricSecurityKey _key = new(RandomNumberGenerator.GetBytes(32));
    private string _testConnection = "";
    private int _passed;
    private WebApplication? _app;
    private Fixture _fixture = null!;
    private readonly HttpClient _http = new() { BaseAddress = new Uri(Origin), Timeout = TimeSpan.FromSeconds(30) };

    public async Task RunAsync(string[] args)
    {
        var root = FindRoot();
        var connection = LoadConnection(root);
        await using var original = Context(connection);
        await original.Database.OpenConnectionAsync();
        var pending = (await original.Database.GetPendingMigrationsAsync()).ToArray();
        var fingerprint = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
            new NpgsqlConnectionStringBuilder(connection).Host + "|" + new NpgsqlConnectionStringBuilder(connection).Database)))[..12];
        Console.WriteLine(JsonSerializer.Serialize(new { DatabaseFingerprint = fingerprint, PendingMigrations = pending }));
        if (args.Contains("--apply-policy"))
        {
            if (pending.Any(migration => migration != PolicyMigration))
                throw new AcceptanceFailure("Refusing migration: unrelated migrations are pending.");
            var attendanceCount = await original.AttendanceRecords.CountAsync();
            await original.Database.MigrateAsync();
            Check(!(await original.Database.GetPendingMigrationsAsync()).Any(), "Project DB: only the course policy migration applied");
            _ = await original.CourseAttendancePolicies.CountAsync();
            Check(await original.AttendanceRecords.CountAsync() == attendanceCount,
                "Project DB: attendance record count unchanged during schema-only migration");
            await using var schema = original.Database.GetDbConnection().CreateCommand();
            schema.CommandText = """
                SELECT EXISTS (SELECT 1 FROM pg_trigger
                    WHERE tgrelid = 'attendance_records'::regclass
                      AND tgname = 'trg_attendance_records_updated_at' AND tgenabled <> 'D')
                  AND EXISTS (SELECT 1 FROM pg_indexes
                    WHERE tablename = 'attendance_records'
                      AND indexname = 'uq_attendance_session_student'
                      AND indexdef LIKE 'CREATE UNIQUE INDEX%')
                  AND (SELECT count(*) FROM pg_constraint
                    WHERE conrelid = 'course_attendance_policies'::regclass
                      AND contype IN ('p', 'f', 'c')) = 4;
                """;
            Check(await schema.ExecuteScalarAsync() is true,
                "Project DB: attendance version trigger, unique index and all course policy constraints exist");
            return;
        }
        if (!args.Contains("--verify") && !args.Contains("--serve")) return;

        var ownedDatabase = "helix_attendance_verify_" + Guid.NewGuid().ToString("N")[..12];
        await DatabaseDdl(original, ownedDatabase, create: true);
        _testConnection = new NpgsqlConnectionStringBuilder(connection) { Database = ownedDatabase, Pooling = false }.ConnectionString;
        Console.WriteLine("Created isolated PostgreSQL acceptance database: " + ownedDatabase);
        try
        {
            await using (var context = Context(_testConnection))
            {
                await context.Database.MigrateAsync();
                Check(!(await context.Database.GetPendingMigrationsAsync()).Any(), "Isolated DB: all available EF migrations applied");
                _fixture = await Seed(context);
            }
            _app = BuildApp();
            await _app.StartAsync();
            await VerifyHttpAndPersistence();
            await VerifyRejectedInputsAndActors();
            await VerifyLocksAndRollback();
            await VerifyTimeAndFinalization();
            await VerifyTransferCapacity();
            Console.WriteLine($"PASS: {_passed} real PostgreSQL/API assertions; zero mocked database calls.");
            if (args.Contains("--serve"))
            {
                Console.WriteLine("LIVE_ACCEPTANCE_READY " + Origin + "; fixture manifest is available only on this loopback test server.");
                await Console.In.ReadLineAsync();
            }
        }
        finally
        {
            if (_app is not null) { await _app.StopAsync(); await _app.DisposeAsync(); }
            _http.Dispose();
            // Only this run's explicitly named disposable DB can be dropped. The
            // pooler may retain idle server connections, hence FORCE for this DB only.
            await DatabaseDdl(original, ownedDatabase, create: false);
            Console.WriteLine("Removed the owned disposable test database; project records were not deleted.");
        }
    }

    private WebApplication BuildApp()
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Acceptance" });
        builder.WebHost.UseUrls(Origin);
        builder.Logging.ClearProviders();
        builder.Logging.AddConsole().SetMinimumLevel(LogLevel.Error);
        builder.Logging.AddFilter("Helix.Application.Common.Behaviors.UnhandledExceptionBehavior", LogLevel.None);
        builder.Logging.AddFilter("Microsoft.EntityFrameworkCore.Update", LogLevel.None);
        builder.Services.AddDbContext<ApplicationDbContext>(options => options.UseNpgsql(_testConnection));
        builder.Services.AddScoped<IApplicationDbContext>(provider => provider.GetRequiredService<ApplicationDbContext>());
        builder.Services.AddSingleton<IDateTimeService>(_clock);
        builder.Services.AddHttpContextAccessor();
        builder.Services.AddScoped<ICurrentUserService, CurrentUserService>();
        builder.Services.AddApplicationServices();
        builder.Services.AddControllers().AddApplicationPart(typeof(AttendanceController).Assembly)
            .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
        builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options =>
        {
            options.TokenValidationParameters = new TokenValidationParameters
            { ValidateIssuer = true, ValidIssuer = "helix-attendance-acceptance", ValidateAudience = true,
                ValidAudience = "helix-attendance-acceptance", ValidateLifetime = true, ValidateIssuerSigningKey = true,
                IssuerSigningKey = _key, ClockSkew = TimeSpan.Zero };
            options.Events = new JwtBearerEvents { OnMessageReceived = context =>
            {
                if (context.Request.Path.StartsWithSegments("/hubs") && context.Request.Query.TryGetValue("access_token", out var token))
                    context.Token = token;
                return Task.CompletedTask;
            } };
        });
        // Mirror the named policies used by the real enrollment/course controllers.
        builder.Services.AddAuthorizationBuilder()
            .AddPolicy(Policies.AdminOnly, policy => policy.RequireRole(Roles.Admin, "Admin"))
            .AddPolicy(Policies.CoordinatorOrAbove, policy => policy.RequireRole(Roles.Admin, "Admin", Roles.Coordinator, "Coordinator"))
            .AddPolicy(Policies.MentorOrAbove, policy => policy.RequireRole(Roles.Admin, "Admin", Roles.Coordinator, "Coordinator", Roles.Mentor, "Mentor"))
            .AddPolicy(Policies.StudentOrAbove, policy => policy.RequireRole(Roles.Admin, "Admin", Roles.Coordinator, "Coordinator", Roles.Mentor, "Mentor", Roles.Student, "Student"));
        builder.Services.AddSignalR();
        var app = builder.Build();
        app.UseMiddleware<ExceptionHandlingMiddleware>();
        app.UseAuthentication(); app.UseAuthorization(); app.MapControllers();
        app.MapHub<Helix.API.Hubs.NotificationHub>("/hubs/notifications");
        // This test-only executable does not register email/cloud/background
        // workers and is not part of the production API startup.
        app.MapGet("/acceptance/fixture", () => new
        {
            origin = Origin, courseId = _fixture.Course.Id, classId = _fixture.Class.Id,
            sessionId = _fixture.Live.Id, studentId = _fixture.Students[0].Id,
            mentor = new { user = UserView(_fixture.Mentor), accessToken = Token(_fixture.Mentor) },
            coordinator = new { user = UserView(_fixture.Coordinator), accessToken = Token(_fixture.Coordinator) }
        });
        return app;
    }

    private async Task VerifyHttpAndPersistence()
    {
        var f = _fixture; var route = $"/api/attendance/sessions/{f.Live.Id}";
        await Expect(HttpMethod.Get, route, null, null, 401, "Anonymous attendance access rejected");
        var roster = await Expect(HttpMethod.Get, route, f.Mentor, null, 200, "Assigned mentor reads PostgreSQL roster");
        Check(roster.GetProperty("totalCount").GetInt32() == 122 && roster.GetProperty("items").GetArrayLength() == 20,
            "Roster: deduplicated periods, dropped membership retained, late/transfer membership excluded");
        var last = await Expect(HttpMethod.Get, route + "?pageNumber=7&pageSize=20", f.Mentor, null, 200, "Roster page beyond 100 students");
        Check(last.GetProperty("items").GetArrayLength() == 2, "Last roster page contains remaining students");
        var initial = roster.GetProperty("items").EnumerateArray().Single(row => row.GetProperty("studentId").GetInt64() == f.Students[0].Id);
        Check(!initial.GetProperty("isRecorded").GetBoolean() && initial.GetProperty("status").GetString() == "Absent", "Virtual Absent is not a saved decision");
        await Expect(HttpMethod.Get, route, f.OtherMentor, null, 403, "Unassigned mentor cannot read class roster");
        var own = await Expect(HttpMethod.Get, route, f.Students[0], null, 200, "Student reads only own record");
        Check(own.GetProperty("totalCount").GetInt32() == 1, "Student roster response does not disclose classmates");
        await Expect(HttpMethod.Put, RecordUrl(f.Students[0]), f.Students[0], Mark("Present"), 403, "Student cannot mark attendance");
        await Expect(HttpMethod.Put, RecordUrl(f.Students[0]), f.OtherMentor, Mark("Present"), 403, "Unassigned mentor cannot mark attendance");
        await Expect(HttpMethod.Put, RecordUrl(f.Students[0]), f.Mentor, Mark("Late"), 400, "Late is rejected for new writes");
        await Expect(HttpMethod.Put, RecordUrl(f.Students[0]), f.Mentor, Mark("Excused"), 400, "Excused is rejected for new writes");
        var saved = await Expect(HttpMethod.Put, RecordUrl(f.Students[0]), f.Mentor, Mark("Absent"), 200, "Confirmed Absent persists");
        var present = await Expect(HttpMethod.Put, RecordUrl(f.Students[0]), f.Mentor, Mark("Present", Version(saved), "  checked  "), 200, "Present and trimmed note persist");
        await Expect(HttpMethod.Put, RecordUrl(f.Students[0]), f.Mentor, Mark("Absent", Version(saved)), 409, "Stale attendance version cannot overwrite");
        await Expect(HttpMethod.Put, RecordUrl(f.Students[0]), f.Mentor, Mark("Absent", Version(present), new string('x', 256)), 400, "Oversized note rejected");
        await using (var context = Context(_testConnection))
        {
            var row = await context.AttendanceRecords.SingleAsync(item => item.SessionId == f.Live.Id && item.StudentId == f.Students[0].Id);
            Check(row.Status == AttendanceStatus.Present && row.Note == "checked" && row.RecordedBy == f.Mentor.Id, "Reloaded SQL row preserves status, note and server actor");
            Check(row.UpdatedAt == Version(present), "HTTP update token matches the PostgreSQL trigger-generated version");
        }
        var policyUrl = $"/api/attendance/courses/{f.Course.Id}/policy";
        await Expect(HttpMethod.Put, policyUrl, f.Mentor, Limit(2), 403, "Mentor cannot configure course limit");
        await Expect(HttpMethod.Put, policyUrl, f.Coordinator, Limit(-1), 400, "Negative course limit rejected");
        var policy = await Expect(HttpMethod.Put, policyUrl, f.Coordinator, Limit(1), 200, "Coordinator sets course-wide policy");
        await Expect(HttpMethod.Put, policyUrl, f.Coordinator, Limit(9), 409, "Missing policy version cannot overwrite");
        var shared = await Expect(HttpMethod.Get, $"/api/attendance/classes/{f.OtherClass.Id}/summary", f.OtherMentor, null, 200, "Other assigned class reads same course policy");
        Check(shared.GetProperty("policy").GetProperty("maxAbsences").GetInt32() == 1, "Threshold is shared across course classes");
        await Expect(HttpMethod.Get, $"/api/attendance/classes/{f.Class.Id}/summary", f.OtherMentor, null, 403, "Unassigned mentor cannot read class-wide summary");
        var race = await Task.WhenAll(Send(HttpMethod.Put, policyUrl, f.Coordinator, Limit(3, Version(policy))), Send(HttpMethod.Put, policyUrl, f.Coordinator, Limit(4, Version(policy))));
        Check(race.Count(result => result.Status == 200) == 1 && race.Count(result => result.Status == 409) == 1, "Concurrent policy updates: exactly one commit and one 409");
        var latest = race.Single(result => result.Status == 200).Body;
        var cleared = await Expect(HttpMethod.Put, policyUrl, f.Coordinator, Limit(null, Version(latest)), 200, "Coordinator can clear the limit");
        var zero = await Expect(HttpMethod.Put, policyUrl, f.Coordinator, Limit(0, Version(cleared)), 200, "Zero absences is a valid persisted policy");
        await Expect(HttpMethod.Put, policyUrl, f.Coordinator, Limit(2, Version(zero)), 200, "Restore acceptance course threshold");
        var freshPolicyUrl = $"/api/attendance/courses/{f.OtherCourse.Id}/policy";
        var firstPolicy = await Task.WhenAll(Send(HttpMethod.Put, freshPolicyUrl, f.Coordinator, Limit(0)), Send(HttpMethod.Put, freshPolicyUrl, f.Coordinator, Limit(1)));
        Check(firstPolicy.Count(result => result.Status == 200) == 1 && firstPolicy.Count(result => result.Status == 409) == 1, "Concurrent first policy inserts respect unique key");
        var firstMarks = await Task.WhenAll(Send(HttpMethod.Put, RecordUrl(f.Students[1]), f.Mentor, Mark("Present")), Send(HttpMethod.Put, RecordUrl(f.Students[1]), f.Mentor, Mark("Absent")));
        Check(firstMarks.Count(result => result.Status == 200) == 1 && firstMarks.Count(result => result.Status == 409) == 1, "Concurrent first attendance inserts: no duplicate rows");
        var edited = await Task.WhenAll(Send(HttpMethod.Put, RecordUrl(f.Students[0]), f.Mentor, Mark("Present", Version(present), "edit A")), Send(HttpMethod.Put, RecordUrl(f.Students[0]), f.Mentor, Mark("Present", Version(present), "edit B")));
        Check(edited.Count(result => result.Status == 200) == 1 && edited.Count(result => result.Status == 409) == 1, "Concurrent corrections: exactly one winning version");
        await using var reloaded = Context(_testConnection);
        Check(await reloaded.AttendanceRecords.CountAsync(item => item.SessionId == f.Live.Id && item.StudentId == f.Students[1].Id) == 1, "SQL unique constraint retains one attendance per student/session");
        Check(await reloaded.AuditLogs.CountAsync(item => item.Action == "Attendance.Recorded") == 4, "Only four accepted attendance writes commit audit records");
        var summary = await Expect(HttpMethod.Get, $"/api/attendance/classes/{f.Class.Id}/summary?pageSize=100", f.Mentor, null, 200, "Class summary executes real Npgsql queries");
        var learner = summary.GetProperty("students").GetProperty("items").EnumerateArray().Single(row => row.GetProperty("studentId").GetInt64() == f.Students[0].Id);
        Check(learner.GetProperty("presentCount").GetInt32() == 1 && learner.GetProperty("legacyCount").GetInt32() == 1
            && learner.GetProperty("eligibleCount").GetInt32() == 2, "Summary separates historical Late and excludes future/cancelled sessions");
    }

    private async Task VerifyRejectedInputsAndActors()
    {
        var f = _fixture;
        await using var context = Context(_testConnection);
        var attendanceCount = await context.AttendanceRecords.CountAsync();
        var auditCount = await context.AuditLogs.CountAsync();
        var rosterUrl = $"/api/attendance/sessions/{f.Live.Id}";
        var summaryUrl = $"/api/attendance/classes/{f.Class.Id}/summary";
        var policyUrl = $"/api/attendance/courses/{f.Course.Id}/policy";
        var policy = await Expect(HttpMethod.Get, policyUrl, f.Coordinator, null, 200, "Read current policy before rejected-input checks");
        await Expect(HttpMethod.Put, RecordUrl(f.Students[3]), f.Mentor, new { note = "Missing decision" }, 400,
            "Omitted status cannot silently record Present");
        await Expect(HttpMethod.Put, RecordUrl(f.Students[3]), f.Mentor, new { status = (string?)null }, 400,
            "Null status cannot record a decision");
        await Expect(HttpMethod.Put, RecordUrl(f.Students[3]), f.Mentor, new { status = 99 }, 400,
            "Undefined enum number cannot record a decision");
        await Expect(HttpMethod.Put, policyUrl, f.Coordinator, new { expectedUpdatedAt = Version(policy) }, 400,
            "Omitted maximum cannot silently clear an existing policy");
        await Expect(HttpMethod.Put, policyUrl, f.Coordinator, new { maxAbsences = 1.5, expectedUpdatedAt = Version(policy) }, 400,
            "Fractional maximum rejected at the HTTP boundary");
        await Expect(HttpMethod.Put, policyUrl, f.Coordinator, new { maxAbsences = 2147483648L, expectedUpdatedAt = Version(policy) }, 400,
            "Overflowing maximum rejected at the HTTP boundary");
        foreach (var route in new[] { rosterUrl, summaryUrl })
        {
            await Expect(HttpMethod.Get, route + "?pageNumber=0", f.Mentor, null, 400, "Zero page rejected: " + route);
            await Expect(HttpMethod.Get, route + "?pageSize=101", f.Mentor, null, 400, "Unbounded page rejected: " + route);
            await Expect(HttpMethod.Get, route + "?pageNumber=2147483647&pageSize=100", f.Mentor, null, 400,
                "Page offset overflow is rejected before PostgreSQL: " + route);
        }
        await Expect(HttpMethod.Get, "/api/attendance/sessions/9223372036854775807", f.Mentor, null, 404,
            "Missing session produces 404, not an empty success");
        await Expect(HttpMethod.Get, $"/api/attendance/courses/{f.OtherCourse.Id}/policy", f.Mentor, null, 403,
            "Mentor cannot read a course with no assigned class");
        await Expect(HttpMethod.Get, summaryUrl, f.Students[0], null, 403, "Student cannot read classmates' summary");
        await Expect(HttpMethod.Put, policyUrl, f.Students[0], Limit(8, Version(policy)), 403, "Student cannot change course policy");
        foreach (var actor in new[] { f.Mentor, f.Admin })
            await Expect(HttpMethod.Put, $"/api/attendance/sessions/{f.Cancelled.Id}/students/{f.Students[0].Id}", actor, Mark("Present"), 409,
                "Cancelled session rejects even privileged attendance writes: " + actor.Role);
        await Expect(HttpMethod.Put, $"/api/attendance/sessions/{f.Future.Id}/students/{f.Students[0].Id}", f.Mentor, Mark("Present"), 409,
            "Future session does not open Mentor attendance");
        await Expect(HttpMethod.Put, RecordUrl(f.TransferStudents[0]), f.Mentor, Mark("Present"), 409,
            "Student in another class cannot be marked on this roster");
        await Expect(HttpMethod.Put, RecordUrl(f.Students[3]), f.Mentor, Mark("Present", DateTimeOffset.UnixEpoch), 409,
            "A supplied version cannot create a nonexistent record");
        try
        {
            await context.Database.ExecuteSqlInterpolatedAsync($"UPDATE users SET status = 'inactive' WHERE user_id = {f.Mentor.Id}");
            await Expect(HttpMethod.Get, rosterUrl, f.Mentor, null, 403, "Existing JWT does not bypass inactive account on reads");
            await Expect(HttpMethod.Put, RecordUrl(f.Students[3]), f.Mentor, Mark("Present"), 403,
                "Existing JWT does not bypass inactive account on writes");
        }
        finally
        {
            await context.Database.ExecuteSqlInterpolatedAsync($"UPDATE users SET status = 'active' WHERE user_id = {f.Mentor.Id}");
        }
        try
        {
            await context.Database.ExecuteSqlInterpolatedAsync($"UPDATE users SET role = 'student' WHERE user_id = {f.Mentor.Id}");
            await Expect(HttpMethod.Put, RecordUrl(f.Students[3]), f.Mentor, Mark("Present"), 403,
                "Old Mentor JWT cannot bypass a changed database role");
            await Expect(HttpMethod.Get, summaryUrl, f.Mentor, null, 403, "Changed database role cannot read class summary");
        }
        finally
        {
            await context.Database.ExecuteSqlInterpolatedAsync($"UPDATE users SET role = 'mentor' WHERE user_id = {f.Mentor.Id}");
        }
        try
        {
            await context.Database.ExecuteSqlInterpolatedAsync($"UPDATE courses SET status = 'archived' WHERE course_id = {f.Course.Id}");
            await Expect(HttpMethod.Put, policyUrl, f.Coordinator, Limit(8, Version(policy)), 409, "Archived course policy is read-only");
        }
        finally
        {
            await context.Database.ExecuteSqlInterpolatedAsync($"UPDATE courses SET status = 'active' WHERE course_id = {f.Course.Id}");
        }
        var reloaded = await Expect(HttpMethod.Get, policyUrl, f.Coordinator, null, 200, "Read policy after all rejected mutations");
        Check(reloaded.GetProperty("maxAbsences").GetInt32() == policy.GetProperty("maxAbsences").GetInt32()
            && Version(reloaded) == Version(policy), "Rejected requests leave course policy and version unchanged");
        Check(await context.AttendanceRecords.CountAsync() == attendanceCount && await context.AuditLogs.CountAsync() == auditCount,
            "Rejected malformed, forbidden and conflicting writes add no decisions or successful audit events");
    }

    private async Task VerifyLocksAndRollback()
    {
        var f = _fixture;
        await using (var holder = new NpgsqlConnection(_testConnection))
        {
            await holder.OpenAsync(); await using var transaction = await holder.BeginTransactionAsync();
            await Sql(holder, transaction, "SELECT 1 FROM sessions WHERE session_id = @id FOR UPDATE", ("id", f.Live.Id));
            var pending = Send(HttpMethod.Put, RecordUrl(f.Students[2]), f.Mentor, Mark("Present"));
            await Task.Delay(300);
            Check(!pending.IsCompleted, "Attendance waits on a real PostgreSQL session row lock");
            await Sql(holder, transaction, "UPDATE sessions SET mentor_id = @mentor WHERE session_id = @id", ("mentor", f.OtherMentor.Id), ("id", f.Live.Id));
            await transaction.CommitAsync();
            Check((await pending).Status == 403, "After waiting, attendance rechecks changed session assignment");
        }
        await using (var context = Context(_testConnection))
            await context.Database.ExecuteSqlInterpolatedAsync($"UPDATE sessions SET mentor_id = {f.Mentor.Id} WHERE session_id = {f.Live.Id}");
        await using (var context = Context(_testConnection))
        {
            try
            {
                await context.ExecuteAttendanceAsync(f.Mentor.Id, f.Live.Id, f.Students[2].Id, async token =>
                {
                    context.AttendanceRecords.Add(new AttendanceRecord { SessionId = f.Live.Id, StudentId = f.Students[2].Id, Status = AttendanceStatus.Present });
                    context.AuditLogs.Add(new AuditLog { Action = "Acceptance.Rollback", ActorUserId = f.Mentor.Id });
                    await context.SaveChangesAsync(token);
                    throw new AcceptanceFailure("Injected failure after SQL save");
                });
            }
            catch (AcceptanceFailure) { }
        }
        await using var reload = Context(_testConnection);
        Check(!await reload.AttendanceRecords.AnyAsync(item => item.StudentId == f.Students[2].Id && item.SessionId == f.Live.Id)
            && !await reload.AuditLogs.AnyAsync(item => item.Action == "Acceptance.Rollback"), "Transaction rollback removes both decision and audit writes");
    }

    private async Task VerifyTimeAndFinalization()
    {
        var f = _fixture;
        _clock.Set(9, 59, 59);
        await Expect(HttpMethod.Put, RecordUrl(f.Students[2]), f.Mentor, Mark("Present"), 409, "Before 17:00 Vietnam, attendance is closed");
        _clock.Set(10);
        var mark = await Expect(HttpMethod.Put, RecordUrl(f.Students[2]), f.Mentor, Mark("Present"), 200, "Exact session start opens attendance");
        _clock.Set(17);
        await Expect(HttpMethod.Put, RecordUrl(f.Students[2]), f.Mentor, Mark("Absent", Version(mark)), 409, "Exact Vietnam midnight rejects Mentor correction");
        var locked = await Expect(HttpMethod.Get, $"/api/attendance/sessions/{f.Live.Id}", f.Mentor, null, 200, "Midnight roster is read-only");
        Check(locked.GetProperty("items").EnumerateArray().All(item => item.GetProperty("isLocked").GetBoolean()), "Server DTO locks all Mentor rows at midnight");
        await Expect(HttpMethod.Put, RecordUrl(f.Students[2]), f.Admin, Mark("Absent", Version(mark)), 200, "Admin exception retains version checks");
        _clock.Set(11);
        await using (var scope = _app!.Services.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<ISender>().Send(new FinalizeAttendanceCommand());
        await using (var scope = _app!.Services.CreateAsyncScope())
        {
            var repeat = await scope.ServiceProvider.GetRequiredService<ISender>().Send(new FinalizeAttendanceCommand());
            Check(repeat.CreatedCount == 0, "Finalization rerun is idempotent on real PostgreSQL");
        }
        await using var context = Context(_testConnection);
        Check(await context.AttendanceRecords.CountAsync(item => item.SessionId == f.Live.Id) == 122, "Finalizer saves missing Absent decisions for eligible roster");
        Check(!await context.AttendanceRecords.AnyAsync(item => item.SessionId == f.Future.Id || item.SessionId == f.Cancelled.Id), "Finalizer excludes future and cancelled sessions");
        Check((await context.AttendanceRecords.SingleAsync(item => item.SessionId == f.Live.Id && item.StudentId == f.Students[0].Id)).Status == AttendanceStatus.Present,
            "Finalizer never overwrites an actual Mentor decision");
        _clock.Set(11, 30);
    }

    private async Task VerifyTransferCapacity()
    {
        var f = _fixture;
        var race = await Task.WhenAll(f.TransferStudents.Select(student => Send(HttpMethod.Post, "/api/enrollments/transfer", f.Coordinator,
            new { studentId = student.Id, sourceClassId = f.TransferSource.Id, targetClassId = f.TransferTarget.Id })));
        Check(race.Count(result => result.Status == 204) == 1 && race.Count(result => result.Status == 409) == 1, "Real class locks prevent two transfers taking the last seat");
        await using var context = Context(_testConnection);
        Check(await context.Enrollments.CountAsync(item => item.ClassId == f.TransferTarget.Id && item.Status == EnrollmentStatus.Active) == 1,
            "Target class capacity is not exceeded");
        Check(await context.Enrollments.CountAsync(item => item.ClassId == f.TransferSource.Id && item.Status == EnrollmentStatus.Transferred) == 1,
            "Transfer preserves source enrollment history");
    }

    private async Task<Fixture> Seed(ApplicationDbContext context)
    {
        User User(string name, UserRole role) => new() { FullName = name, Email = Guid.NewGuid().ToString("N") + "@acceptance.invalid", Role = role };
        var mentor = User("Acceptance Mentor", UserRole.Mentor); var other = User("Other Mentor", UserRole.Mentor);
        var coordinator = User("Acceptance Coordinator", UserRole.Coordinator); var admin = User("Acceptance Admin", UserRole.Admin);
        var students = Enumerable.Range(1, 121).Select(index => User($"Student {index:000}", UserRole.Student)).ToArray();
        var late = User("Late enrollment", UserRole.Student); var transferred = User("Transferred student", UserRole.Student); var dropped = User("Dropped student", UserRole.Student);
        var transferStudents = new[] { User("Transfer A", UserRole.Student), User("Transfer B", UserRole.Student) };
        context.Users.AddRange(new[] { mentor, other, coordinator, admin, late, transferred, dropped }.Concat(students).Concat(transferStudents));
        var program = new Helix.Domain.Entities.Program { Name = "Attendance Acceptance", Coordinator = coordinator, Status = ProgramStatus.Active };
        var course = new Course { Name = "Acceptance English", Program = program, Status = CourseStatus.Active };
        var otherCourse = new Course { Name = "Unassigned course", Program = program, Status = CourseStatus.Active };
        var classItem = new Class { Name = "Acceptance class", Course = course, Mentor = mentor, Capacity = 150, Status = ClassStatus.InProgress };
        var otherClass = new Class { Name = "Second class", Course = course, Mentor = other, Capacity = 30 };
        var source = new Class { Name = "Transfer source", Course = course, Mentor = mentor, Capacity = 30 };
        var target = new Class { Name = "One-seat target", Course = course, Mentor = other, Capacity = 1 };
        var live = new Session { Class = classItem, Mentor = mentor, SessionDate = new(2026, 10, 13), StartTime = new(17, 0), EndTime = new(18, 0), Title = "Live acceptance" };
        var past = new Session { Class = classItem, Mentor = mentor, SessionDate = new(2026, 10, 12), StartTime = new(17, 0), EndTime = new(18, 0), Title = "Historical session" };
        var future = new Session { Class = classItem, Mentor = mentor, SessionDate = new(2026, 10, 14), StartTime = new(17, 0), EndTime = new(18, 0) };
        var cancelled = new Session { Class = classItem, Mentor = mentor, SessionDate = new(2026, 10, 13), StartTime = new(19, 0), EndTime = new(20, 0), Status = SessionStatus.Cancelled };
        context.Courses.AddRange(course, otherCourse); context.Classes.AddRange(classItem, otherClass, source, target);
        context.Sessions.AddRange(live, past, future, cancelled,
            new Session { Class = source, Mentor = mentor, SessionDate = new(2026, 10, 15), StartTime = new(19, 0), EndTime = new(20, 0) },
            new Session { Class = target, Mentor = other, SessionDate = new(2026, 10, 15), StartTime = new(20, 0), EndTime = new(21, 0) });
        context.Enrollments.AddRange(students.Select(student => new Enrollment { Class = classItem, Student = student, EnrolledAt = DateTimeOffset.UnixEpoch }));
        context.Enrollments.AddRange(new Enrollment { Class = classItem, Student = students[0], Status = EnrollmentStatus.Dropped, EnrolledAt = DateTimeOffset.UnixEpoch },
            new Enrollment { Class = classItem, Student = late, EnrolledAt = new(2026, 10, 13, 10, 0, 1, TimeSpan.Zero) },
            new Enrollment { Class = classItem, Student = transferred, Status = EnrollmentStatus.Transferred, EnrolledAt = DateTimeOffset.UnixEpoch, UnenrolledAt = new(2026, 10, 13, 9, 0, 0, TimeSpan.Zero) },
            new Enrollment { Class = classItem, Student = dropped, Status = EnrollmentStatus.Dropped, EnrolledAt = DateTimeOffset.UnixEpoch });
        context.Enrollments.AddRange(transferStudents.Select(student => new Enrollment { Class = source, Student = student, EnrolledAt = DateTimeOffset.UnixEpoch }));
        context.AttendanceRecords.Add(new AttendanceRecord { Session = past, Student = students[0], Recorder = mentor, RecordedAt = DateTimeOffset.UnixEpoch, Status = AttendanceStatus.Late });
        await context.SaveChangesAsync();
        return new(mentor, other, coordinator, admin, students, transferStudents, course, otherCourse, classItem, otherClass, source, target, live, future, cancelled);
    }

    private async Task<JsonElement> Expect(HttpMethod method, string path, User? actor, object? payload, int expected, string label)
    {
        var result = await Send(method, path, actor, payload);
        Check(result.Status == expected, $"{label}: expected HTTP {expected}, got {result.Status}");
        return result.Body;
    }
    private async Task<(int Status, JsonElement Body)> Send(HttpMethod method, string path, User? actor, object? payload)
    {
        using var request = new HttpRequestMessage(method, path);
        if (actor is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Token(actor));
        if (payload is not null) request.Content = JsonContent.Create(payload);
        using var response = await _http.SendAsync(request);
        var body = await response.Content.ReadAsStringAsync();
        return ((int)response.StatusCode, string.IsNullOrWhiteSpace(body) ? default : JsonDocument.Parse(body).RootElement.Clone());
    }
    private string Token(User actor)
    {
        var role = actor.Role switch { UserRole.Admin => Roles.Admin, UserRole.Coordinator => Roles.Coordinator, UserRole.Mentor => Roles.Mentor, _ => Roles.Student };
        return new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken("helix-attendance-acceptance", "helix-attendance-acceptance",
            [new Claim(ClaimTypes.NameIdentifier, actor.Id.ToString(CultureInfo.InvariantCulture)), new Claim(ClaimTypes.Role, role)],
            expires: DateTime.UtcNow.AddHours(1), signingCredentials: new SigningCredentials(_key, SecurityAlgorithms.HmacSha256)));
    }
    private static object UserView(User user) => new { user.Id, user.FullName, user.Email, role = user.Role.ToString(), status = user.Status.ToString() };
    private string RecordUrl(User student) => $"/api/attendance/sessions/{_fixture.Live.Id}/students/{student.Id}";
    private static object Mark(string status, DateTimeOffset? expectedUpdatedAt = null, string? note = null) => new { status, expectedUpdatedAt, note };
    private static object Limit(int? maxAbsences, DateTimeOffset? expectedUpdatedAt = null) => new { maxAbsences, expectedUpdatedAt };
    private static DateTimeOffset? Version(JsonElement row) => row.GetProperty("updatedAt").ValueKind == JsonValueKind.Null ? null : row.GetProperty("updatedAt").GetDateTimeOffset();
    private void Check(bool condition, string label)
    { if (!condition) throw new AcceptanceFailure("FAIL: " + label); _passed++; Console.WriteLine("PASS: " + label); }
    private static ApplicationDbContext Context(string connection) => new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options);
    private static async Task Sql(NpgsqlConnection connection, NpgsqlTransaction transaction, string sql, params (string Name, object Value)[] parameters)
    {
        await using var command = new NpgsqlCommand(sql, connection, transaction);
        foreach (var parameter in parameters) command.Parameters.AddWithValue(parameter.Name, parameter.Value);
        await command.ExecuteNonQueryAsync();
    }
    private static async Task DatabaseDdl(ApplicationDbContext original, string name, bool create)
    {
        if (!Regex.IsMatch(name, "^helix_attendance_verify_[a-f0-9]{12}$") || original.Database.GetDbConnection().Database == name)
            throw new AcceptanceFailure("Refusing DDL against an unverified disposable database name.");
        await using var command = original.Database.GetDbConnection().CreateCommand();
        var identifier = new NpgsqlCommandBuilder().QuoteIdentifier(name);
        command.CommandText = create ? "CREATE DATABASE " + identifier : "DROP DATABASE " + identifier + " WITH (FORCE)";
        await command.ExecuteNonQueryAsync();
    }
    private static string FindRoot()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
            if (File.Exists(Path.Combine(directory.FullName, "backend/Helix.slnx"))) return directory.FullName;
        throw new AcceptanceFailure("Cannot locate the HELIX repository root.");
    }
    private static string LoadConnection(string root)
    {
        var envFile = Path.Combine(root, "backend/.env");
        var values = (File.Exists(envFile) ? File.ReadAllLines(envFile) : []).Where(line => !string.IsNullOrWhiteSpace(line)
            && !line.TrimStart().StartsWith('#') && line.Contains('=')).Select(line => line.Split('=', 2))
            .ToDictionary(parts => parts[0].Trim(), parts => parts[1].Trim().Trim('"', '\''));
        var connection = Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection")
            ?? values.GetValueOrDefault("ConnectionStrings__DefaultConnection") ?? values.GetValueOrDefault("DEFAULT_CONNECTION")
            ?? throw new AcceptanceFailure("No database connection configured; do not put credentials in command arguments.");
        return new NpgsqlConnectionStringBuilder(connection) { Timeout = 15, CommandTimeout = 30, IncludeErrorDetail = false }.ConnectionString;
    }
    private sealed record Fixture(User Mentor, User OtherMentor, User Coordinator, User Admin, User[] Students, User[] TransferStudents,
        Course Course, Course OtherCourse, Class Class, Class OtherClass, Class TransferSource, Class TransferTarget, Session Live, Session Future, Session Cancelled);
}
