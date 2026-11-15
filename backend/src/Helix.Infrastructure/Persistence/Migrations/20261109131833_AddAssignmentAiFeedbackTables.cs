using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAssignmentAiFeedbackTables : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "exercise_question_feedbacks",
                columns: table => new
                {
                    feedback_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    assignment_id = table.Column<long>(type: "bigint", nullable: false),
                    question_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    question_hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    ai_content_json = table.Column<string>(type: "jsonb", nullable: true),
                    mentor_content_json = table.Column<string>(type: "jsonb", nullable: true),
                    status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false, defaultValue: "pending"),
                    source = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false, defaultValue: "ai"),
                    ai_model = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    generation_attempt = table.Column<short>(type: "smallint", nullable: false, defaultValue: (short)1),
                    approved_by = table.Column<long>(type: "bigint", nullable: true),
                    approved_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    rejection_reason = table.Column<string>(type: "text", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_exercise_question_feedbacks", x => x.feedback_id);
                    table.CheckConstraint("ck_exercise_question_feedbacks_source", "source IN ('ai', 'mentor')");
                    table.CheckConstraint("ck_exercise_question_feedbacks_status", "status IN ('pending', 'approved', 'rejected', 'needs_review')");
                    table.ForeignKey(
                        name: "FK_exercise_question_feedbacks_assignments_assignment_id",
                        column: x => x.assignment_id,
                        principalTable: "assignments",
                        principalColumn: "assignment_id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_exercise_question_feedbacks_users_approved_by",
                        column: x => x.approved_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "submission_ai_feedbacks",
                columns: table => new
                {
                    ai_feedback_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    submission_id = table.Column<long>(type: "bigint", nullable: false),
                    suggested_score = table.Column<decimal>(type: "numeric(6,2)", precision: 6, scale: 2, nullable: true),
                    overall_feedback = table.Column<string>(type: "text", nullable: true),
                    per_question_json = table.Column<string>(type: "jsonb", nullable: true),
                    ai_model = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    generation_status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false, defaultValue: "pending"),
                    failure_reason = table.Column<string>(type: "text", nullable: true),
                    generated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_submission_ai_feedbacks", x => x.ai_feedback_id);
                    table.CheckConstraint("ck_submission_ai_feedbacks_generation_status", "generation_status IN ('pending', 'generated', 'failed')");
                    table.ForeignKey(
                        name: "FK_submission_ai_feedbacks_submissions_submission_id",
                        column: x => x.submission_id,
                        principalTable: "submissions",
                        principalColumn: "submission_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "exercise_question_feedback_versions",
                columns: table => new
                {
                    version_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    feedback_id = table.Column<long>(type: "bigint", nullable: false),
                    version_number = table.Column<short>(type: "smallint", nullable: false),
                    content_json = table.Column<string>(type: "jsonb", nullable: false),
                    status_snapshot = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    source_snapshot = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    changed_by = table.Column<long>(type: "bigint", nullable: false),
                    change_type = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    change_note = table.Column<string>(type: "text", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_exercise_question_feedback_versions", x => x.version_id);
                    table.CheckConstraint("ck_exercise_question_feedback_versions_change_type", "change_type IN ('ai_generated', 'mentor_edited', 'approved', 'rejected', 'regenerated', 'needs_review')");
                    table.CheckConstraint("ck_exercise_question_feedback_versions_version_number", "version_number >= 1");
                    table.ForeignKey(
                        name: "FK_exercise_question_feedback_versions_exercise_question_feedb~",
                        column: x => x.feedback_id,
                        principalTable: "exercise_question_feedbacks",
                        principalColumn: "feedback_id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_exercise_question_feedback_versions_users_changed_by",
                        column: x => x.changed_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "idx_eqfv_feedback_id",
                table: "exercise_question_feedback_versions",
                column: "feedback_id");

            migrationBuilder.CreateIndex(
                name: "IX_exercise_question_feedback_versions_changed_by",
                table: "exercise_question_feedback_versions",
                column: "changed_by");

            migrationBuilder.CreateIndex(
                name: "uq_eqfv_feedback_version",
                table: "exercise_question_feedback_versions",
                columns: new[] { "feedback_id", "version_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "idx_exercise_question_feedbacks_assignment",
                table: "exercise_question_feedbacks",
                column: "assignment_id");

            migrationBuilder.CreateIndex(
                name: "idx_exercise_question_feedbacks_assignment_status",
                table: "exercise_question_feedbacks",
                columns: new[] { "assignment_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_exercise_question_feedbacks_approved_by",
                table: "exercise_question_feedbacks",
                column: "approved_by");

            migrationBuilder.CreateIndex(
                name: "uq_exercise_question_feedbacks_assignment_question",
                table: "exercise_question_feedbacks",
                columns: new[] { "assignment_id", "question_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "uq_submission_ai_feedbacks_submission",
                table: "submission_ai_feedbacks",
                column: "submission_id",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "exercise_question_feedback_versions");

            migrationBuilder.DropTable(
                name: "submission_ai_feedbacks");

            migrationBuilder.DropTable(
                name: "exercise_question_feedbacks");
        }
    }
}
