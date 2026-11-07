using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAssignmentSchedulingAndAttendanceExports : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "schedule_failure",
                table: "assignments",
                type: "character varying(40)",
                maxLength: 40,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "scheduled_content_hash",
                table: "assignments",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "scheduled_publish_at",
                table: "assignments",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "scheduled_publish_by",
                table: "assignments",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "attendance_exports",
                columns: table => new
                {
                    attendance_export_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    class_id = table.Column<long>(type: "bigint", nullable: false),
                    requested_by = table.Column<long>(type: "bigint", nullable: false),
                    student_id = table.Column<long>(type: "bigint", nullable: true),
                    search = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    from_date = table.Column<DateOnly>(type: "date", nullable: false),
                    to_date = table.Column<DateOnly>(type: "date", nullable: false),
                    language = table.Column<string>(type: "character varying(2)", maxLength: 2, nullable: false),
                    request_key = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    processing_started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    storage_key = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    failure_code = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: true),
                    row_count = table.Column<int>(type: "integer", nullable: true),
                    expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_attendance_exports", x => x.attendance_export_id);
                    table.CheckConstraint("ck_attendance_exports_dates", "from_date <= to_date");
                    table.CheckConstraint("ck_attendance_exports_status", "status IN ('Queued', 'Processing', 'Ready', 'Failed')");
                    table.ForeignKey(
                        name: "FK_attendance_exports_classes_class_id",
                        column: x => x.class_id,
                        principalTable: "classes",
                        principalColumn: "class_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attendance_exports_users_requested_by",
                        column: x => x.requested_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attendance_exports_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_assignments_scheduled_publish_at",
                table: "assignments",
                column: "scheduled_publish_at",
                filter: "scheduled_publish_at IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_assignments_scheduled_publish_by",
                table: "assignments",
                column: "scheduled_publish_by");

            migrationBuilder.AddCheckConstraint(
                name: "ck_assignments_publication_schedule",
                table: "assignments",
                sql: "(scheduled_publish_at IS NULL AND scheduled_publish_by IS NULL AND scheduled_content_hash IS NULL) OR (status = 'draft' AND scheduled_publish_at IS NOT NULL AND scheduled_publish_by IS NOT NULL AND scheduled_content_hash IS NOT NULL)");

            migrationBuilder.CreateIndex(
                name: "IX_attendance_exports_class_id",
                table: "attendance_exports",
                column: "class_id");

            migrationBuilder.CreateIndex(
                name: "IX_attendance_exports_requested_by_request_key",
                table: "attendance_exports",
                columns: new[] { "requested_by", "request_key" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_attendance_exports_status_created_at",
                table: "attendance_exports",
                columns: new[] { "status", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_attendance_exports_student_id",
                table: "attendance_exports",
                column: "student_id");

            migrationBuilder.AddForeignKey(
                name: "FK_assignments_users_scheduled_publish_by",
                table: "assignments",
                column: "scheduled_publish_by",
                principalTable: "users",
                principalColumn: "user_id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_assignments_users_scheduled_publish_by",
                table: "assignments");

            migrationBuilder.DropTable(
                name: "attendance_exports");

            migrationBuilder.DropIndex(
                name: "IX_assignments_scheduled_publish_at",
                table: "assignments");

            migrationBuilder.DropIndex(
                name: "IX_assignments_scheduled_publish_by",
                table: "assignments");

            migrationBuilder.DropCheckConstraint(
                name: "ck_assignments_publication_schedule",
                table: "assignments");

            migrationBuilder.DropColumn(
                name: "schedule_failure",
                table: "assignments");

            migrationBuilder.DropColumn(
                name: "scheduled_content_hash",
                table: "assignments");

            migrationBuilder.DropColumn(
                name: "scheduled_publish_at",
                table: "assignments");

            migrationBuilder.DropColumn(
                name: "scheduled_publish_by",
                table: "assignments");
        }
    }
}
