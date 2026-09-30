using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCancelledImportBatchStatus : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_import_batches_review",
                table: "import_batches");

            migrationBuilder.DropCheckConstraint(
                name: "ck_import_batches_status",
                table: "import_batches");

            migrationBuilder.AddCheckConstraint(
                name: "ck_import_batches_review",
                table: "import_batches",
                sql: "(status = 'pending' AND reviewed_by_id IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL) OR (status = 'cancelled' AND reviewed_by_id IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL) OR (status = 'approved' AND reviewed_by_id IS NOT NULL AND reviewed_at IS NOT NULL AND rejection_reason IS NULL) OR (status = 'rejected' AND reviewed_by_id IS NOT NULL AND reviewed_at IS NOT NULL AND rejection_reason IS NOT NULL AND length(btrim(rejection_reason)) > 0)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_import_batches_status",
                table: "import_batches",
                sql: "status IN ('pending', 'approved', 'rejected', 'cancelled')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_import_batches_review",
                table: "import_batches");

            migrationBuilder.DropCheckConstraint(
                name: "ck_import_batches_status",
                table: "import_batches");

            migrationBuilder.AddCheckConstraint(
                name: "ck_import_batches_review",
                table: "import_batches",
                sql: "(status = 'pending' AND reviewed_by_id IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL) OR (status = 'approved' AND reviewed_by_id IS NOT NULL AND reviewed_at IS NOT NULL AND rejection_reason IS NULL) OR (status = 'rejected' AND reviewed_by_id IS NOT NULL AND reviewed_at IS NOT NULL AND rejection_reason IS NOT NULL AND length(btrim(rejection_reason)) > 0)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_import_batches_status",
                table: "import_batches",
                sql: "status IN ('pending', 'approved', 'rejected')");
        }
    }
}
