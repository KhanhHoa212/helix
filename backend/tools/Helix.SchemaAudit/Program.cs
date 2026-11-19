using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using System.Text.Json;

// Diagnostics only: no migration, seed, write, history repair, or connection string output.
var fileIndex=Array.IndexOf(args,"--env-file");
string? connection=Environment.GetEnvironmentVariable("HELIX_SCHEMA_AUDIT_CONNECTION");
if(fileIndex>=0 && fileIndex+1<args.Length)
{
    var line=File.ReadLines(args[fileIndex+1]).FirstOrDefault(x=>x.StartsWith("ConnectionStrings__DefaultConnection="));
    connection=line?.Split('=',2)[1].Trim().Trim('"', '\'');
}
if(string.IsNullOrWhiteSpace(connection)) { Console.Error.WriteLine("Set HELIX_SCHEMA_AUDIT_CONNECTION or pass --env-file. This tool only reads metadata."); return 2; }
try
{
    await using var db=new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options);
    var source=db.Database.GetMigrations().ToArray();
    var settings=new NpgsqlConnectionStringBuilder(connection){Timeout=10,CommandTimeout=30};
    await using var cn=new NpgsqlConnection(settings.ConnectionString); await cn.OpenAsync();
    await using var tx=await cn.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);
    await using(var guard=new NpgsqlCommand("SET TRANSACTION READ ONLY",cn,tx)) await guard.ExecuteNonQueryAsync();
    var applied=new List<string>();
    await using(var cmd=new NpgsqlCommand("SELECT \"MigrationId\" FROM \"__EFMigrationsHistory\" ORDER BY \"MigrationId\"",cn,tx))
    await using(var rows=await cmd.ExecuteReaderAsync()) while(await rows.ReadAsync()) applied.Add(rows.GetString(0));
    var unknown=MigrationBaseline.UnknownApplied(source,applied);
    db.Database.SetDbConnection(cn);
    await db.Database.UseTransactionAsync(tx);
    var schemaCompatible=true;
    try{await MigrationBaseline.RequireCompatibleSchemaAsync(db);}
    catch(PostgresException){schemaCompatible=false;}
    await tx.RollbackAsync();
    Console.WriteLine(JsonSerializer.Serialize(new{ReadOnly=true,SourceMigrations=source.Length,AppliedMigrations=applied.Count,
        RetainedApplied=MigrationBaseline.RetainedApplied(applied),UnknownApplied=unknown,SchemaCompatible=schemaCompatible,
        Pending=source.Except(applied).ToArray(),CanApply=unknown.Length==0 && schemaCompatible},new JsonSerializerOptions{WriteIndented=true}));
    return unknown.Length==0 && schemaCompatible ? 0 : 3;
}
catch(Exception ex) { Console.Error.WriteLine("SCHEMA_AUDIT_FAILED: "+ex.GetType().Name); return 1; }
