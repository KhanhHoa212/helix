using Microsoft.EntityFrameworkCore;

namespace Helix.Infrastructure.Persistence;

/// <summary>Do not apply this checkout's migrations over a different branch's history.</summary>
public static class MigrationBaseline
{
    public static string[] RetainedApplied(IEnumerable<string> applied) =>
        applied.Intersect(RetainedMigrationHistory.Ids,StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray();

    public static bool IsRetainedSharedHistory(IEnumerable<string> applied) => RetainedApplied(applied).Length>0;

    public static string[] UnknownApplied(IEnumerable<string> source, IEnumerable<string> applied) =>
        applied.Except(source, StringComparer.Ordinal).Except(RetainedMigrationHistory.Ids,StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray();

    public static void RequireKnownHistory(IEnumerable<string> source, IEnumerable<string> applied)
    {
        var history=applied.ToArray();
        var unknown = UnknownApplied(source, history);
        if (unknown.Length > 0)
            throw new InvalidOperationException("DATABASE_BASELINE_MISMATCH: Migration application and startup seeding were stopped. " +
                "Restore the owning branch's migrations and verify its schema before applying changes. Unknown applied migrations: " +
                string.Join(", ", unknown));
        if(RetainedApplied(history).Length is >0 and <3)
            throw new InvalidOperationException("DATABASE_RETAINED_HISTORY_INCOMPLETE: only a complete, schema-verified historical AI footprint is supported.");
    }

    public static Task RequireCompatibleSchemaAsync(ApplicationDbContext context,CancellationToken cancellationToken=default) =>
        context.Database.ExecuteSqlRawAsync(RetainedMigrationHistory.SchemaGuard,cancellationToken);
}
