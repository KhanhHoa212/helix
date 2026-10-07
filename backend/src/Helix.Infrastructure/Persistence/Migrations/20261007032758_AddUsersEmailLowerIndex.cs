using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Functional btree index for case-insensitive email lookups.
    /// Login/import/forgot compare lower(email), which bypasses uq_users_email.
    /// Kept as raw SQL because expression indexes cannot be expressed in the
    /// EF model (see note in UserConfiguration); the snapshot is unaffected.
    /// </summary>
    public partial class AddUsersEmailLowerIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                "CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email));");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP INDEX IF EXISTS idx_users_email_lower;");
        }
    }
}
