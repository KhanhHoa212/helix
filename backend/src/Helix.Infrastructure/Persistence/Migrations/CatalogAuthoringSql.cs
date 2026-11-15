namespace Helix.Infrastructure.Persistence.Migrations;

/// <summary>Forward-only authoring changes. The original migration SQL remains unchanged.</summary>
internal static class CatalogAuthoringSql
{
    internal static string Guards
    {
        get
        {
            const string lifecycle = "'deleted_at','deleted_by','duplicate_fingerprint'";
            var sql = QuestionCatalogSql.Guards + "\n" + QuestionSetSql.Guards;
            sql = sql.Replace("CREATE FUNCTION ", "CREATE OR REPLACE FUNCTION ")
                .Replace("'is_current_for_selection','content_hash']", $"'is_current_for_selection','content_hash',{lifecycle}]")
                .Replace("'updated_at','is_current_for_selection']", $"'updated_at','is_current_for_selection',{lifecycle}]");
            sql = sql.Replace("AND (s.is_current_for_selection OR pinned)",
                "AND (s.is_current_for_selection OR pinned) AND (pinned OR s.deleted_at IS NULL)")
                .Replace("WHERE i.set_version_id=s.id AND (q.review_status<>'Approved' OR",
                    "WHERE i.set_version_id=s.id AND ((NOT pinned AND q.deleted_at IS NOT NULL) OR q.review_status<>'Approved' OR");
            // Existing triggers already point at these functions. Replacing the functions
            // preserves dependencies from immutable snapshots and pinned historical deliveries.
            return string.Join('\n', sql.Split('\n').Where(line => !line.TrimStart().StartsWith("CREATE TRIGGER ")));
        }
    }
}
