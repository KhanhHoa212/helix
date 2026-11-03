using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddImportPerRowReview : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "class_id",
                table: "import_batches",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "enrollment_id",
                table: "import_batch_rows",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "matched_user_id",
                table: "import_batch_rows",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "rejection_reason",
                table: "import_batch_rows",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "review_status",
                table: "import_batch_rows",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "pending");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "reviewed_at",
                table: "import_batch_rows",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "reviewed_by_id",
                table: "import_batch_rows",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "idx_import_batches_class_id",
                table: "import_batches",
                column: "class_id");

            migrationBuilder.CreateIndex(
                name: "idx_import_batch_rows_batch_status",
                table: "import_batch_rows",
                columns: new[] { "import_batch_id", "review_status" });

            migrationBuilder.CreateIndex(
                name: "idx_import_batch_rows_enrollment_id",
                table: "import_batch_rows",
                column: "enrollment_id");

            migrationBuilder.CreateIndex(
                name: "idx_import_batch_rows_matched_user",
                table: "import_batch_rows",
                column: "matched_user_id");

            migrationBuilder.CreateIndex(
                name: "IX_import_batch_rows_reviewed_by_id",
                table: "import_batch_rows",
                column: "reviewed_by_id");

            migrationBuilder.AddCheckConstraint(
                name: "ck_import_batch_rows_review_status",
                table: "import_batch_rows",
                sql: "review_status IN ('pending', 'accepted', 'rejected', 'skipped')");

            migrationBuilder.CreateIndex(
                name: "uq_enrollments_student_class_active",
                table: "enrollments",
                columns: new[] { "student_id", "class_id" },
                unique: true,
                filter: "status = 'active'");

            migrationBuilder.AddForeignKey(
                name: "FK_import_batch_rows_enrollments_enrollment_id",
                table: "import_batch_rows",
                column: "enrollment_id",
                principalTable: "enrollments",
                principalColumn: "enrollment_id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_import_batch_rows_users_matched_user_id",
                table: "import_batch_rows",
                column: "matched_user_id",
                principalTable: "users",
                principalColumn: "user_id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.Sql(@"
                UPDATE import_batch_rows r
                SET review_status = 'accepted',
                    reviewed_at = b.reviewed_at,
                    reviewed_by_id = b.reviewed_by_id
                FROM import_batches b
                WHERE r.import_batch_id = b.import_batch_id AND b.status = 'approved';

                UPDATE import_batch_rows r
                SET review_status = 'rejected',
                    reviewed_at = b.reviewed_at,
                    reviewed_by_id = b.reviewed_by_id,
                    rejection_reason = COALESCE(b.rejection_reason, 'Batch rejected')
                FROM import_batches b
                WHERE r.import_batch_id = b.import_batch_id AND b.status = 'rejected';

                UPDATE import_batch_rows r
                SET review_status = 'rejected',
                    rejection_reason = 'Batch cancelled'
                FROM import_batches b
                WHERE r.import_batch_id = b.import_batch_id AND b.status = 'cancelled';
            ");

            migrationBuilder.AddForeignKey(
                name: "FK_import_batch_rows_users_reviewed_by_id",
                table: "import_batch_rows",
                column: "reviewed_by_id",
                principalTable: "users",
                principalColumn: "user_id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_import_batches_classes_class_id",
                table: "import_batches",
                column: "class_id",
                principalTable: "classes",
                principalColumn: "class_id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_import_batch_rows_enrollments_enrollment_id",
                table: "import_batch_rows");

            migrationBuilder.DropForeignKey(
                name: "FK_import_batch_rows_users_matched_user_id",
                table: "import_batch_rows");

            migrationBuilder.DropForeignKey(
                name: "FK_import_batch_rows_users_reviewed_by_id",
                table: "import_batch_rows");

            migrationBuilder.DropForeignKey(
                name: "FK_import_batches_classes_class_id",
                table: "import_batches");

            migrationBuilder.DropIndex(
                name: "idx_import_batches_class_id",
                table: "import_batches");

            migrationBuilder.DropIndex(
                name: "idx_import_batch_rows_batch_status",
                table: "import_batch_rows");

            migrationBuilder.DropIndex(
                name: "idx_import_batch_rows_enrollment_id",
                table: "import_batch_rows");

            migrationBuilder.DropIndex(
                name: "idx_import_batch_rows_matched_user",
                table: "import_batch_rows");

            migrationBuilder.DropIndex(
                name: "IX_import_batch_rows_reviewed_by_id",
                table: "import_batch_rows");

            migrationBuilder.DropCheckConstraint(
                name: "ck_import_batch_rows_review_status",
                table: "import_batch_rows");

            migrationBuilder.DropIndex(
                name: "uq_enrollments_student_class_active",
                table: "enrollments");

            migrationBuilder.DropColumn(
                name: "class_id",
                table: "import_batches");

            migrationBuilder.DropColumn(
                name: "enrollment_id",
                table: "import_batch_rows");

            migrationBuilder.DropColumn(
                name: "matched_user_id",
                table: "import_batch_rows");

            migrationBuilder.DropColumn(
                name: "rejection_reason",
                table: "import_batch_rows");

            migrationBuilder.DropColumn(
                name: "review_status",
                table: "import_batch_rows");

            migrationBuilder.DropColumn(
                name: "reviewed_at",
                table: "import_batch_rows");

            migrationBuilder.DropColumn(
                name: "reviewed_by_id",
                table: "import_batch_rows");
        }
    }
}
