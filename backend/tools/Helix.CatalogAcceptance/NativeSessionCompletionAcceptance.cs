using Helix.Application.Features.Attendance.Commands.FinalizeAttendance;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Helix.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Npgsql;

/// <summary>
/// The attendance finalization job also marks sessions whose end time has passed as Done, on a real PostgreSQL database:
/// ended Upcoming sessions become Done (and their concurrency token moves), future and cancelled ones are left alone,
/// and an old session that overlaps another is skipped without stalling the rest of the batch. It makes its own database.
/// </summary>
internal static class NativeSessionCompletionAcceptance
{
    internal static async Task RunAsync(NpgsqlConnection admin)
    {
        var name = "helix_session_done_" + Guid.NewGuid().ToString("N");
        await Exec(admin, "CREATE DATABASE \"" + name + "\"");
        var connection = new NpgsqlConnectionStringBuilder(admin.ConnectionString) { Database = name }.ConnectionString;
        ApplicationDbContext Open() => new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options);
        try
        {
            long ended, endedToo, future, cancelled, overlapA, overlapB, laterAfterOverlap;
            DateTimeOffset before;
            var yesterday = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-2));
            await using (var db = Open())
            {
                await db.Database.MigrateAsync();
                var mentor = new User { FullName = "Done mentor", Email = "done-mentor@example.test", Role = UserRole.Mentor, Status = UserStatus.Active };
                db.Users.Add(mentor);
                await db.SaveChangesAsync();
                var program = new Helix.Domain.Entities.Program { Name = "Done program", Status = ProgramStatus.Active };
                var course = new Course { Name = "Done course", Program = program, Level = CourseLevel.Beginner };
                var cls = new Class { Name = "Done class", Course = course, MentorId = mentor.Id, Status = ClassStatus.InProgress };
                db.Classes.Add(cls);
                await db.SaveChangesAsync();
                Session S(DateOnly d, int h, int m, int eh, int em, SessionStatus st = SessionStatus.Upcoming) =>
                    new() { ClassId = cls.Id, MentorId = mentor.Id, SessionDate = d, StartTime = new(h, m), EndTime = new(eh, em), Status = st };
                var a = S(yesterday, 9, 0, 10, 0);
                var b = S(yesterday, 11, 0, 12, 0);
                var f = S(DateOnly.FromDateTime(DateTime.UtcNow.AddDays(30)), 9, 0, 10, 0);
                var c = S(yesterday, 13, 0, 14, 0, SessionStatus.Cancelled);
                db.Sessions.AddRange(a, b, f, c);
                await db.SaveChangesAsync();
                // Legacy overlap: two ended sessions of one class at the same time, inserted with the guard off.
                var d2 = yesterday.AddDays(-1);
                await ExecOn(connection, "ALTER TABLE sessions DISABLE TRIGGER trg_sessions_no_overlap");
                var o1 = S(d2, 9, 0, 10, 0);
                var o2 = S(d2, 9, 30, 10, 30);
                db.Sessions.AddRange(o1, o2);
                await db.SaveChangesAsync();
                await ExecOn(connection, "ALTER TABLE sessions ENABLE TRIGGER trg_sessions_no_overlap");
                // Created after the overlapping pair, so it comes later in the batch.
                var late = S(yesterday.AddDays(1), 9, 0, 10, 0);
                db.Sessions.Add(late);
                await db.SaveChangesAsync();
                ended = a.Id; endedToo = b.Id; future = f.Id; cancelled = c.Id; overlapA = o1.Id; overlapB = o2.Id; laterAfterOverlap = late.Id;
                before = a.UpdatedAt;
            }

            await Task.Delay(50);
            await using (var db = Open())
                await new FinalizeAttendanceCommandHandler(db, new DateTimeService()).Handle(new(0), default);

            await using (var db = Open())
            {
                var rows = await db.Sessions.AsNoTracking().ToDictionaryAsync(s => s.Id);
                Require(rows[ended].Status == SessionStatus.Done && rows[endedToo].Status == SessionStatus.Done, "Ended sessions must become Done.");
                Require(rows[laterAfterOverlap].Status == SessionStatus.Done, "A session after the overlapping pair must still be completed.");
                Require(rows[ended].UpdatedAt > before, "Completing must move the concurrency token.");
                Require(rows[future].Status == SessionStatus.Upcoming, "A future session must stay Upcoming.");
                Require(rows[cancelled].Status == SessionStatus.Cancelled, "A cancelled session must stay Cancelled.");
                Require(rows[overlapA].Status == SessionStatus.Upcoming && rows[overlapB].Status == SessionStatus.Upcoming,
                    "Overlapping legacy sessions are skipped, not completed and not an error.");
            }
            Console.WriteLine("PASS ended sessions become Done; future, cancelled and overlapping legacy ones are left, and the batch carries on");

            DateTimeOffset stamp;
            await using (var db = Open()) stamp = (await db.Sessions.AsNoTracking().SingleAsync(s => s.Id == ended)).UpdatedAt;
            await using (var db = Open())
                await new FinalizeAttendanceCommandHandler(db, new DateTimeService()).Handle(new(0), default);
            await using (var db = Open())
                Require((await db.Sessions.AsNoTracking().SingleAsync(s => s.Id == ended)).UpdatedAt == stamp, "A repeat run must not touch a Done session.");
            Console.WriteLine("PASS a repeat run leaves Done sessions alone");
        }
        finally
        {
            await Exec(admin, "DROP DATABASE IF EXISTS \"" + name + "\" WITH (FORCE)");
        }
    }

    private static void Require(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
    private static async Task ExecOn(string connectionString, string sql) { await using var cn = new NpgsqlConnection(connectionString); await cn.OpenAsync(); await Exec(cn, sql); }
    private static async Task Exec(NpgsqlConnection cn, string sql) { await using var c = new NpgsqlCommand(sql, cn); await c.ExecuteNonQueryAsync(); }
}
