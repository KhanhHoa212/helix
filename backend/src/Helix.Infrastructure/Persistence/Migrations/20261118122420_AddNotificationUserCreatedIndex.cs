using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Lets the paged notification list (one user, newest first) read in index order instead of sorting
    /// every row of that user. Built CONCURRENTLY, outside a transaction, so inserts into notifications
    /// (made inside most business commands) keep running while it builds. If the build is interrupted,
    /// PostgreSQL leaves an INVALID index with this name: drop it
    /// (<c>DROP INDEX CONCURRENTLY idx_notifications_user_created</c>) and apply the migration again.
    /// </summary>
    public partial class AddNotificationUserCreatedIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "idx_notifications_user_created",
                table: "notifications",
                columns: new[] { "user_id", "created_at", "notification_id" },
                descending: new[] { false, true, true })
                .Annotation("Npgsql:CreatedConcurrently", true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "idx_notifications_user_created",
                table: "notifications");
        }
    }
}
