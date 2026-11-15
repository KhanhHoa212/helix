// Explicit pond/vocabulary release; never repairs another branch's history.
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

if (args.Length < 3 || args[0] is not ("--plan" or "--apply" or "--verify" or "--inspect"))
{
    Console.WriteLine("Usage: --inspect|--plan|--apply|--verify <backend.env> <plan-directory>. Plan first; verify is read-only.");
    return 2;
}
var expected = new[] { "20261114121945_AddDolphinPondEvolution", "20261114132415_AddDolphinFeedingStyles", "20261114170213_AddDolphinRankScore", "20261115061618_SecureDolphinPondAccess", "20261115070727_AddPondWebLoginRewards", "20261115085953_AddToeicVocabularyGame", "20261115124615_RefreshDolphinUpkeepRanks" };
var tables = new[] { "student_dolphins", "dolphin_coin_entries", "dolphin_inventory_items", "dolphin_login_days", "vocab_study_sessions", "vocab_test_attempts", "vocab_word_progress" };
var rewardSources = new[] { "ai_practice_sessions", "ai_practice_turns" };
var retained = new[] { "20261019091157_AddAiPracticeEntities", "20261026163322_AddAiObservability", "20261026170628_AddLearningTwinCore" };
var env = File.ReadLines(args[1]).Single(l => l.StartsWith("ConnectionStrings__DefaultConnection="));
var settings = new NpgsqlConnectionStringBuilder(env.Split('=', 2)[1].Trim().Trim('"', '\''))
    { SearchPath = "public", Timeout = 15, CommandTimeout = 60, MaxPoolSize = 1 };
var output = Path.GetFullPath(args[2]);
Directory.CreateDirectory(output);
await using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(settings.ConnectionString).Options);
await using var connection = new NpgsqlConnection(settings.ConnectionString);
await connection.OpenAsync();
await using var transaction = await connection.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);
if (args[0] is "--plan" or "--verify" or "--inspect") await Execute("SET TRANSACTION READ ONLY");
else
{
    await Execute("SET LOCAL lock_timeout = '5s'");
    await Execute("SELECT pg_advisory_xact_lock(hashtextextended('helix-pond-schema-release', 0))");
    await Execute("LOCK TABLE public.\"__EFMigrationsHistory\" IN EXCLUSIVE MODE");
}
var applied = new List<string>();
await using (var history = new NpgsqlCommand("SELECT \"MigrationId\" FROM public.\"__EFMigrationsHistory\" ORDER BY \"MigrationId\"", connection, transaction))
await using (var reader = await history.ExecuteReaderAsync()) while (await reader.ReadAsync()) applied.Add(reader.GetString(0));
var source = db.Database.GetMigrations().ToArray();
if (args[0] == "--inspect")
{
    var tableState = new List<object>();
    foreach (var table in tables)
    {
        await using var exists = new NpgsqlCommand("SELECT to_regclass(@table) IS NOT NULL", connection, transaction);
        exists.Parameters.AddWithValue("table", "public." + table);
        var present = (bool)(await exists.ExecuteScalarAsync())!;
        long? count = null;
        if (present)
        {
            await using var rows = new NpgsqlCommand($"SELECT count(*) FROM public.\"{table}\"", connection, transaction);
            count = (long)(await rows.ExecuteScalarAsync())!;
        }
        tableState.Add(new { table, present, count });
    }
    var allTablesExist = true;
    foreach (var table in tables) if (!await Exists(table)) allTablesExist = false;
    var inspectedAccess = allTablesExist ? await VerifyAccess() : null;
    var inspection = JsonSerializer.Serialize(new { readOnly = true, pending = source.Except(applied), unknown = applied.Except(source), tables = tableState, access = inspectedAccess }, new JsonSerializerOptions { WriteIndented = true });
    await File.WriteAllTextAsync(Path.Combine(output, "inspection.json"), inspection);
    await transaction.RollbackAsync();
    Console.WriteLine(inspection);
    return 0;
}
var unknown = applied.Except(source).Except(retained).ToArray();
// Preserve the inspected, unrelated AI mission/Shadowing history and schema verbatim.
// It is NOT added to the application's general baseline allowlist.
Require(unknown.All(id => id is "20261114122230_AddAiPracticeMissions" or "20261115113604_AddShadowingAttempts"), "Unreviewed migration history changed; prepare a new release review.");
var pending = source.Except(applied).ToArray();
Require(pending.All(expected.Contains), "This tool cannot apply migrations outside the reviewed pond/vocabulary scope.");
var firstPending = pending.Length == 0 ? -1 : Array.IndexOf(source, pending[0]);
var sql = pending.Length == 0 ? "" : db.GetService<IMigrator>().GenerateScript(
    firstPending > 0 ? source[firstPending - 1] : Migration.InitialDatabase,
    expected[^1], MigrationsSqlGenerationOptions.NoTransactions);
var sqlHash = Hash(sql);
await using (var guard = new NpgsqlCommand("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY(@tables) AND c.relkind IN ('r','p')", connection, transaction))
{
    guard.Parameters.AddWithValue("tables", tables);
    var existing = (long)(await guard.ExecuteScalarAsync())!;
    Require((pending.SequenceEqual(expected) && existing == 0) ||
        (pending.SequenceEqual(expected[4..]) && existing == 3) ||
        (pending.SequenceEqual(expected[5..]) && existing == 4) ||
        (pending.SequenceEqual(expected[6..]) && existing == 7) ||
        (pending.Length == 0 && existing == tables.Length), "Partial pond/vocabulary schema detected. No automatic repair is allowed.");
}
if (args[0] == "--apply")
{
    foreach (var table in tables)
        if (await Exists(table)) await Execute($"LOCK TABLE public.\"{table}\" IN SHARE ROW EXCLUSIVE MODE");
}
var beforeData = await OwnedData(false);
var before = await Snapshot();
var fingerprint = Hash(before);
var planPath = Path.Combine(output, "plan.json");
if (args[0] == "--plan")
{
    await File.WriteAllTextAsync(Path.Combine(output, "before-schema-and-history.json"), before);
    await File.WriteAllTextAsync(Path.Combine(output, "before-owned-data.json"), await OwnedData(true));
    await File.WriteAllTextAsync(Path.Combine(output, "pond-release.sql"), sql);
    await File.WriteAllTextAsync(planPath, JsonSerializer.Serialize(new { fingerprint, sqlHash, migrations = expected, preservedUnknown = unknown, pending }, new JsonSerializerOptions { WriteIndented = true }));
    await transaction.RollbackAsync();
    Console.WriteLine(JsonSerializer.Serialize(new { readOnly = true, planDirectory = output, pending, preservedUnknown = unknown, sqlHash }));
    return 0;
}
if (args[0] == "--apply")
{
    using var plan = JsonDocument.Parse(await File.ReadAllTextAsync(planPath));
    Require(plan.RootElement.GetProperty("fingerprint").GetString() == fingerprint, "Shared schema/history changed since the reviewed plan.");
    Require(plan.RootElement.GetProperty("sqlHash").GetString() == sqlHash, "Migration source changed since the reviewed plan.");
    await File.WriteAllTextAsync(Path.Combine(output, "apply-owned-data-backup.json"), await OwnedData(true));
    if (pending.Length > 0) await Execute(sql);
}
else Require(pending.Length == 0, "Pond migrations have not been released yet.");
Require(await OwnedData(false) == beforeData, "Business data changed during the scoped migration. Rolling back.");
Require(await Snapshot() == before, "An existing table definition or unrelated migration was changed. Rolling back.");
var access = await VerifyAccess();
await transaction.CommitAsync();
var reportName = args[0] == "--apply" ? "applied-report.json" : "verified-report.json";
await File.WriteAllTextAsync(Path.Combine(output, reportName), JsonSerializer.Serialize(new { readOnly = args[0] == "--verify", applied = expected, preservedUnknown = unknown,
    unrelatedSchemaAndHistoryUnchanged = true, businessDataPreserved = true, protectedTables = tables.Concat(rewardSources), access, verifiedAt = DateTimeOffset.UtcNow, sqlHash }, new JsonSerializerOptions { WriteIndented = true }));
Console.WriteLine("POND_RELEASE_VERIFIED: seven scoped migrations; business data and unrelated history preserved; pond, vocabulary and two AI sources protected.");
return 0;

async Task Execute(string commandText)
{
    await using var command = new NpgsqlCommand(commandText, connection, transaction);
    await command.ExecuteNonQueryAsync();
}
async Task<string> Snapshot()
{
    await using var command = new NpgsqlCommand("""
        SELECT jsonb_build_object(
          'history', (SELECT jsonb_agg(h ORDER BY h."MigrationId") FROM public."__EFMigrationsHistory" h WHERE NOT (h."MigrationId"=ANY(@migrations))),
          'columns', (SELECT jsonb_agg(x ORDER BY x.table_name,x.ordinal_position) FROM information_schema.columns x WHERE table_schema='public' AND NOT(table_name=ANY(@tables))),
          'constraints', (SELECT jsonb_agg(jsonb_build_array(t.relname,c.conname,pg_get_constraintdef(c.oid)) ORDER BY t.relname,c.conname)
             FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='public' AND NOT(t.relname=ANY(@tables))),
          'indexes', (SELECT jsonb_agg(x ORDER BY x.tablename,x.indexname) FROM pg_indexes x WHERE schemaname='public' AND NOT(tablename=ANY(@tables))),
          'access', (SELECT jsonb_agg(jsonb_build_array(c.relname,c.relrowsecurity,c.relacl) ORDER BY c.relname)
             FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT(c.relname=ANY(@tables)) AND NOT(c.relname=ANY(@rewardSources)))
        )::text
        """, connection, transaction);
    command.Parameters.AddWithValue("migrations", expected);
    command.Parameters.AddWithValue("tables", tables);
    command.Parameters.AddWithValue("rewardSources", rewardSources);
    return (string)(await command.ExecuteScalarAsync())!;
}
static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
static void Require(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }

async Task<bool> Exists(string table)
{
    await using var command = new NpgsqlCommand("SELECT to_regclass(@table) IS NOT NULL", connection, transaction);
    command.Parameters.AddWithValue("table", "public." + table);
    return (bool)(await command.ExecuteScalarAsync())!;
}
async Task<string> OwnedData(bool includeDerived)
{
    var result = new SortedDictionary<string, JsonElement>(StringComparer.Ordinal);
    foreach (var table in tables)
    {
        if (!await Exists(table)) { result[table] = JsonSerializer.SerializeToElement(Array.Empty<object>()); continue; }
        var row = !includeDerived && table == "student_dolphins" ? "to_jsonb(t) - 'rank_score'" : "to_jsonb(t)";
        await using var command = new NpgsqlCommand($"SELECT coalesce(jsonb_agg(({row}) ORDER BY ({row})::text),'[]'::jsonb)::text FROM public.\"{table}\" t", connection, transaction);
        using var json = JsonDocument.Parse((string)(await command.ExecuteScalarAsync())!);
        result[table] = json.RootElement.Clone();
    }
    return JsonSerializer.Serialize(result);
}

async Task<List<object>> VerifyAccess()
{
    var access = new List<object>();
    foreach (var table in tables.Concat(rewardSources))
    {
        await using var check = new NpgsqlCommand("""
            SELECT c.relrowsecurity, pg_has_role(current_user,c.relowner,'USAGE') OR r.rolbypassrls,
              (has_table_privilege(current_user,c.oid,'SELECT') AND has_table_privilege(current_user,c.oid,'INSERT')
               AND has_table_privilege(current_user,c.oid,'UPDATE') AND has_table_privilege(current_user,c.oid,'DELETE'))
            FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
              JOIN pg_roles r ON r.rolname=current_user
            WHERE n.nspname='public' AND c.relname=@table
            """, connection, transaction);
        check.Parameters.AddWithValue("table", table);
        await using (var reader = await check.ExecuteReaderAsync())
        {
            Require(await reader.ReadAsync() && reader.GetBoolean(0) && reader.GetBoolean(1) && reader.GetBoolean(2), "RLS/backend access verification failed.");
        }
        foreach (var role in new[] { "anon", "authenticated", "service_role" })
        {
            await using var privilege = new NpgsqlCommand("""
                SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=@role),
                  CASE WHEN EXISTS(SELECT 1 FROM pg_roles WHERE rolname=@role)
                  THEN has_table_privilege(@role, 'public.' || @table, 'SELECT,INSERT,UPDATE,DELETE') ELSE false END,
                  CASE WHEN EXISTS(SELECT 1 FROM pg_roles WHERE rolname=@role)
                  THEN EXISTS (
                    SELECT 1 FROM pg_class sequence_relation
                    JOIN pg_depend dependency ON dependency.objid=sequence_relation.oid
                      AND dependency.classid='pg_class'::regclass AND dependency.refclassid='pg_class'::regclass
                    WHERE sequence_relation.relkind='S'
                      AND dependency.refobjid=('public.' || @table)::regclass
                      AND dependency.deptype IN ('a','i')
                      AND CASE WHEN sequence_relation.relkind='S' THEN has_sequence_privilege(@role, sequence_relation.oid, 'USAGE,SELECT,UPDATE') ELSE false END
                  ) ELSE false END
                """, connection, transaction);
            privilege.Parameters.AddWithValue("role", role);
            privilege.Parameters.AddWithValue("table", table);
            await using var reader = await privilege.ExecuteReaderAsync();
            await reader.ReadAsync();
            Require(!reader.GetBoolean(0) || (!reader.GetBoolean(1) && !reader.GetBoolean(2)), "Direct API-role table/sequence access was not revoked.");
        }
        access.Add(new { table, rls = true, backendAccess = true, browserAccess = false });
    }
    return access;
}
