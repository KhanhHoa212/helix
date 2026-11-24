using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddProficiencySummariesAndDropOldProfileFields : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DeviceAvailability",
                table: "learning_profiles");

            migrationBuilder.DropColumn(
                name: "IsCompleted",
                table: "learning_profiles");

            migrationBuilder.DropColumn(
                name: "PreferredSchedule",
                table: "learning_profiles");

            migrationBuilder.DropColumn(
                name: "SelfAssessedLevel",
                table: "learning_profiles");

            migrationBuilder.CreateTable(
                name: "student_proficiency_summaries",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    language = table.Column<string>(type: "character varying(2)", maxLength: 2, nullable: false),
                    status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    prompt_version = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    evidence_fingerprint = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    summary_json = table.Column<string>(type: "jsonb", nullable: false),
                    model = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    error_code = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    lease_until = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    finished_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_student_proficiency_summaries", x => x.id);
                    table.CheckConstraint("ck_student_proficiency_summaries_language", "language IN ('en','vi')");
                    table.CheckConstraint("ck_student_proficiency_summaries_status", "status IN ('Generating','Completed','Failed')");
                    table.ForeignKey(
                        name: "FK_student_proficiency_summaries_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_student_proficiency_summaries_student_id_language",
                table: "student_proficiency_summaries",
                columns: new[] { "student_id", "language" },
                unique: true);

            // monitoring_reports: created by AddMonitoringReports, its entity was later removed from the model without a migration, so
            // EF does not generate this drop. Nothing reads it (two expired rows on the shared database on 2026-11-24).
            migrationBuilder.DropTable(
                name: "monitoring_reports");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The table as AddMonitoringReports created it (rows are not restored).
            migrationBuilder.CreateTable(
                name: "monitoring_reports",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    actor_id = table.Column<long>(type: "bigint", nullable: false),
                    audience = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    view = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    scope_json = table.Column<string>(type: "jsonb", nullable: false),
                    rules_version = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: false),
                    language = table.Column<string>(type: "character varying(5)", maxLength: 5, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    dataset_key = table.Column<string>(type: "character varying(1024)", maxLength: 1024, nullable: false),
                    workbook_key = table.Column<string>(type: "character varying(1024)", maxLength: 1024, nullable: false),
                    csv_key = table.Column<string>(type: "character varying(1024)", maxLength: 1024, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_monitoring_reports", x => x.id);
                    table.ForeignKey(
                        name: "FK_monitoring_reports_users_actor_id",
                        column: x => x.actor_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_monitoring_reports_actor_id_created_at",
                table: "monitoring_reports",
                columns: new[] { "actor_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_monitoring_reports_status_expires_at",
                table: "monitoring_reports",
                columns: new[] { "status", "expires_at" });

            migrationBuilder.DropTable(
                name: "student_proficiency_summaries");

            migrationBuilder.AddColumn<string>(
                name: "DeviceAvailability",
                table: "learning_profiles",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsCompleted",
                table: "learning_profiles",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "PreferredSchedule",
                table: "learning_profiles",
                type: "jsonb",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "SelfAssessedLevel",
                table: "learning_profiles",
                type: "character varying(50)",
                maxLength: 50,
                nullable: true);
        }
    }
}
