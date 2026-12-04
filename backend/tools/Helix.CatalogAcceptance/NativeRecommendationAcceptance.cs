using System.Data.Common;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Npgsql;

/// <summary>
/// The "what to do today" read on a real PostgreSQL database, against practice content the study scenario has just approved: the
/// application's count of usable sets agrees with the database's own eligibility function, and the whole read stays within its
/// round-trip budget without writing anything. It runs inside <c>NativeStudyAcceptance</c>, where an approved practice set exists.
/// </summary>
internal static class NativeRecommendationAcceptance
{
    /// <summary>Statements one read may cost: the student, the skill state, the latest result, an open test, the profile, the skill areas,
    /// the self-study bank, the answers per knowledge point and the sessions, plus the one-time check that the self-study tables exist.
    /// Each is about 80 ms against the remote database.</summary>
    private const int StatementBudget = 10;

    private sealed class Counter { public List<string> Statements { get; } = []; public int Transactions { get; set; } }

    private sealed class StatementCounter(Counter counter) : DbCommandInterceptor
    {
        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand c, CommandEventData e, InterceptionResult<DbDataReader> r, CancellationToken ct = default)
        { counter.Statements.Add(c.CommandText); return ValueTask.FromResult(r); }
        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand c, CommandEventData e, InterceptionResult<int> r, CancellationToken ct = default)
        { counter.Statements.Add(c.CommandText); return ValueTask.FromResult(r); }
    }

    private sealed class TransactionCounter(Counter counter) : DbTransactionInterceptor
    {
        public override ValueTask<InterceptionResult<DbTransaction>> TransactionStartingAsync(DbConnection c, TransactionStartingEventData e, InterceptionResult<DbTransaction> r, CancellationToken ct = default)
        { counter.Transactions++; return ValueTask.FromResult(r); }
    }

    private sealed class Student(long id) : ICurrentUserService
    {
        public string? UserId => id.ToString();
        public string? Email => null;
        public bool IsAuthenticated => true;
        public string? IpAddress => null;
        public string? UserAgent => null;
    }

    private sealed class Clock : IDateTimeService { public DateTime UtcNow => DateTime.UtcNow; }

    internal static async Task RunAsync(NpgsqlConnection cn, long practiceBank, int skillArea, long student)
    {
        var counter = new Counter();
        await using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql(cn.ConnectionString).AddInterceptors(new StatementCounter(counter), new TransactionCounter(counter)).Options);

        // 1. The application counts the same sets the database would serve to a session. The database's own function is the truth; the
        //    application's filter must never offer a skill whose sets the database would then refuse to deliver.
        var truth = new Dictionary<int, int>();
        await using (var command = new NpgsqlCommand(
            "SELECT (SELECT min(q.skill_area_id) FROM question_set_items i JOIN question_content_versions q ON q.id=i.question_version_id WHERE i.set_version_id=s.id), count(*) " +
            "FROM question_set_versions s JOIN question_banks b ON b.bank_id=s.bank_id WHERE b.type='practice' AND s.deleted_at IS NULL AND s.sealed_at IS NOT NULL " +
            "AND catalog_set_is_eligible(s.id,false,false) GROUP BY 1", cn))
        await using (var reader = await command.ExecuteReaderAsync())
            while (await reader.ReadAsync()) truth[reader.GetInt32(0)] = (int)reader.GetInt64(1);
        var counts = await SelfStudyCatalog.SetCountsBySkillAreaAsync(db, default);
        Require(truth.GetValueOrDefault(skillArea) >= 1, "The study scenario's approved practice set is not eligible according to the database.");
        Require(counts.OrderBy(x => x.Key).SequenceEqual(truth.OrderBy(x => x.Key)),
            "The application counts " + Describe(counts) + " usable sets but the database accepts " + Describe(truth) + ".");

        // 2. The whole read: bounded, and it writes nothing. One set is below the policy minimum, so nothing is studiable yet.
        counter.Statements.Clear();
        counter.Transactions = 0;
        var result = await new GetStudentRecommendationsQueryHandler(db, new Student(student), new Clock()).Handle(new(), default);
        Console.WriteLine($"MEASURE: what to do today: {counter.Statements.Count} statements, {counter.Transactions} transactions (budget {StatementBudget})");
        Require(counter.Statements.Count <= StatementBudget, $"The recommendations read costs {counter.Statements.Count} statements; the budget is {StatementBudget}.");
        Require(counter.Transactions == 0 && counter.Statements.All(sql => sql.TrimStart().StartsWith("SELECT", StringComparison.OrdinalIgnoreCase)),
            "The recommendations read wrote to the database.");
        Require(!result.SelfStudyAvailable && result.Items.Select(i => i.Kind).SequenceEqual(["Placement"]) && result.Items[0].Reason == "PlacementNeeded",
            "A student with no placement and too little to study was not offered the placement test alone: " + string.Join(",", result.Items.Select(i => i.Kind + "/" + i.Reason)));

        // 3. With the minimum lowered to what the bank holds, the same data makes the skill studiable. This is the studiable rule on real rows.
        var areas = await db.SkillAreas.AsNoTracking().Select(a => new { a.Id, a.Name }).ToListAsync();
        var studiable = RecommendationInputReader.Studiable(areas.Select(a => (a.Id, a.Name)), counts, minimumSets: 1);
        Require(studiable.Count > 0, "A skill with an approved practice set was not studiable.");
        Console.WriteLine("PASS: recommendations on PostgreSQL 17: the usable practice sets match the database's eligibility function, the read stays within its round-trip budget and writes nothing.");
    }

    private static string Describe(IReadOnlyDictionary<int, int> counts) => "{" + string.Join(",", counts.OrderBy(x => x.Key).Select(x => $"{x.Key}:{x.Value}")) + "}";
    private static void Require(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
}
