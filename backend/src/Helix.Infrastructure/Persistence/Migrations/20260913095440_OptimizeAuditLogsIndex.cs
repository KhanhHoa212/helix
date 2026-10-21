using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class OptimizeAuditLogsIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "idx_audit_logs_created",
                table: "audit_logs");

            migrationBuilder.CreateIndex(
                name: "idx_audit_logs_created_id",
                table: "audit_logs",
                columns: new[] { "created_at", "audit_log_id" },
                descending: new bool[0]);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "idx_audit_logs_created_id",
                table: "audit_logs");

            migrationBuilder.CreateIndex(
                name: "idx_audit_logs_created",
                table: "audit_logs",
                column: "created_at");
        }
    }
}
