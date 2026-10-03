using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAssignmentExercises : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "exercise_answers_json",
                table: "submissions",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "exercise_suggested_score",
                table: "submissions",
                type: "numeric(6,2)",
                precision: 6,
                scale: 2,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "assignment_exercises",
                columns: table => new
                {
                    assignment_exercise_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    assignment_id = table.Column<long>(type: "bigint", nullable: false),
                    source_key = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: false),
                    source_name = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    source_sha256 = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    failure = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    processing_started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    pages_json = table.Column<string>(type: "jsonb", nullable: true),
                    draft_json = table.Column<string>(type: "jsonb", nullable: true),
                    question_images_json = table.Column<string>(type: "jsonb", nullable: true),
                    approved_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    approved_by = table.Column<long>(type: "bigint", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_assignment_exercises", x => x.assignment_exercise_id);
                    table.CheckConstraint("ck_assignment_exercises_status", "status IN ('queued','processing','review','failed','approved')");
                    table.ForeignKey(
                        name: "FK_assignment_exercises_assignments_assignment_id",
                        column: x => x.assignment_id,
                        principalTable: "assignments",
                        principalColumn: "assignment_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_assignment_exercises_users_approved_by",
                        column: x => x.approved_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "exercise_response_drafts",
                columns: table => new
                {
                    exercise_response_draft_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    assignment_id = table.Column<long>(type: "bigint", nullable: false),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    answers_json = table.Column<string>(type: "jsonb", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_exercise_response_drafts", x => x.exercise_response_draft_id);
                    table.ForeignKey(
                        name: "FK_exercise_response_drafts_assignments_assignment_id",
                        column: x => x.assignment_id,
                        principalTable: "assignments",
                        principalColumn: "assignment_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_exercise_response_drafts_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "idx_assignment_exercises_queue",
                table: "assignment_exercises",
                columns: new[] { "status", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_assignment_exercises_approved_by",
                table: "assignment_exercises",
                column: "approved_by");

            migrationBuilder.CreateIndex(
                name: "uq_assignment_exercises_assignment",
                table: "assignment_exercises",
                column: "assignment_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_exercise_response_drafts_student_id",
                table: "exercise_response_drafts",
                column: "student_id");

            migrationBuilder.CreateIndex(
                name: "uq_exercise_response_draft_student",
                table: "exercise_response_drafts",
                columns: new[] { "assignment_id", "student_id" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "assignment_exercises");

            migrationBuilder.DropTable(
                name: "exercise_response_drafts");

            migrationBuilder.DropColumn(
                name: "exercise_answers_json",
                table: "submissions");

            migrationBuilder.DropColumn(
                name: "exercise_suggested_score",
                table: "submissions");
        }
    }
}
