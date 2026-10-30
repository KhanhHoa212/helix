using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// GIN trigram indexes for high-performance substring searching on FullName and Email.
    /// Enables Bitmap Index Scan on ILIKE '%search%' queries in Supabase PostgreSQL.
    /// </summary>
    public partial class AddUsersTrgmIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("CREATE EXTENSION IF NOT EXISTS pg_trgm;");
            migrationBuilder.Sql("CREATE INDEX IF NOT EXISTS idx_users_full_name_trgm ON users USING gin (lower(full_name) gin_trgm_ops);");
            migrationBuilder.Sql("CREATE INDEX IF NOT EXISTS idx_users_email_trgm ON users USING gin (lower(email) gin_trgm_ops);");
            migrationBuilder.Sql("CREATE INDEX IF NOT EXISTS idx_enrollments_status_student ON enrollments (status, student_id);");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP INDEX IF EXISTS idx_users_full_name_trgm;");
            migrationBuilder.Sql("DROP INDEX IF EXISTS idx_users_email_trgm;");
            migrationBuilder.Sql("DROP INDEX IF EXISTS idx_enrollments_status_student;");
        }
    }
}
