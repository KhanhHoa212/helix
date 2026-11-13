using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSelfStudyJourney : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "current_plan_step_id",
                table: "study_sessions",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "plan_id",
                table: "study_sessions",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "activity_step_id",
                table: "delivery_blocks",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "plan_step_id",
                table: "delivery_blocks",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "learning_activity_versions",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    activity_key = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    version_number = table.Column<int>(type: "integer", nullable: false),
                    bank_id = table.Column<long>(type: "bigint", nullable: false),
                    primary_objective_id = table.Column<long>(type: "bigint", nullable: true),
                    title = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    instructions = table.Column<string>(type: "text", nullable: false),
                    policy_json = table.Column<string>(type: "jsonb", nullable: false),
                    review_status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    sealed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    content_hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    is_current_for_selection = table.Column<bool>(type: "boolean", nullable: false),
                    created_by = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_learning_activity_versions", x => x.id);
                    table.CheckConstraint("ck_activity_current", "NOT is_current_for_selection OR (review_status = 'Approved' AND sealed_at IS NOT NULL)");
                    table.CheckConstraint("ck_activity_version", "version_number > 0 AND review_status IN ('Draft','InReview','Approved','NeedsChanges','Retired')");
                    table.ForeignKey(
                        name: "FK_learning_activity_versions_catalog_banks_bank_id",
                        column: x => x.bank_id,
                        principalTable: "catalog_banks",
                        principalColumn: "bank_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_learning_activity_versions_learning_objectives_primary_obje~",
                        column: x => x.primary_objective_id,
                        principalTable: "learning_objectives",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_learning_activity_versions_users_created_by",
                        column: x => x.created_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "student_learning_plans",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    goal = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: false),
                    status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    preferences_json = table.Column<string>(type: "jsonb", nullable: false),
                    basis_profile_revision = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: true),
                    revision = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_student_learning_plans", x => x.id);
                    table.UniqueConstraint("AK_student_learning_plans_id_student_id", x => new { x.id, x.student_id });
                    table.CheckConstraint("ck_learning_plan_state", "status IN ('Active','Paused','Completed') AND revision >= 0 AND jsonb_typeof(preferences_json) = 'object'");
                    table.ForeignKey(
                        name: "FK_student_learning_plans_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "learning_activity_review_decisions",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    activity_version_id = table.Column<long>(type: "bigint", nullable: false),
                    decision = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    reviewer_id = table.Column<long>(type: "bigint", nullable: false),
                    comment = table.Column<string>(type: "text", nullable: false),
                    content_hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_learning_activity_review_decisions", x => x.id);
                    table.CheckConstraint("ck_activity_review_decision", "decision IN ('Approved','NeedsChanges','Retired')");
                    table.ForeignKey(
                        name: "FK_learning_activity_review_decisions_learning_activity_versio~",
                        column: x => x.activity_version_id,
                        principalTable: "learning_activity_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_learning_activity_review_decisions_users_reviewer_id",
                        column: x => x.reviewer_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "learning_activity_steps",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    activity_version_id = table.Column<long>(type: "bigint", nullable: false),
                    sequence_no = table.Column<int>(type: "integer", nullable: false),
                    kind = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    question_set_version_id = table.Column<long>(type: "bigint", nullable: true),
                    stimulus_version_id = table.Column<long>(type: "bigint", nullable: true),
                    instruction_text = table.Column<string>(type: "text", nullable: true),
                    metadata_json = table.Column<string>(type: "jsonb", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_learning_activity_steps", x => x.id);
                    table.CheckConstraint("ck_activity_step_order", "sequence_no > 0");
                    table.CheckConstraint("ck_activity_step_target", "(kind = 'Explanation' AND instruction_text IS NOT NULL AND question_set_version_id IS NULL AND stimulus_version_id IS NULL) OR (kind = 'Stimulus' AND stimulus_version_id IS NOT NULL AND question_set_version_id IS NULL) OR (kind IN ('Practice','Review') AND question_set_version_id IS NOT NULL AND stimulus_version_id IS NULL)");
                    table.ForeignKey(
                        name: "FK_learning_activity_steps_content_stimulus_versions_stimulus_~",
                        column: x => x.stimulus_version_id,
                        principalTable: "content_stimulus_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_learning_activity_steps_learning_activity_versions_activity~",
                        column: x => x.activity_version_id,
                        principalTable: "learning_activity_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_learning_activity_steps_question_set_versions_question_set_~",
                        column: x => x.question_set_version_id,
                        principalTable: "question_set_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "student_plan_steps",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    plan_id = table.Column<long>(type: "bigint", nullable: false),
                    activity_version_id = table.Column<long>(type: "bigint", nullable: false),
                    sequence_no = table.Column<int>(type: "integer", nullable: false),
                    status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    recommendation_reason_json = table.Column<string>(type: "jsonb", nullable: false),
                    review_of_step_id = table.Column<long>(type: "bigint", nullable: true),
                    started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    completed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_student_plan_steps", x => x.id);
                    table.CheckConstraint("ck_plan_step_state", "status IN ('Queued','InProgress','Completed','Skipped') AND sequence_no > 0");
                    table.ForeignKey(
                        name: "FK_student_plan_steps_learning_activity_versions_activity_vers~",
                        column: x => x.activity_version_id,
                        principalTable: "learning_activity_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_student_plan_steps_student_learning_plans_plan_id",
                        column: x => x.plan_id,
                        principalTable: "student_learning_plans",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_student_plan_steps_student_plan_steps_review_of_step_id",
                        column: x => x.review_of_step_id,
                        principalTable: "student_plan_steps",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_study_sessions_current_plan_step_id",
                table: "study_sessions",
                column: "current_plan_step_id",
                unique: true,
                filter: "current_plan_step_id IS NOT NULL AND status IN ('Running','Paused')");

            migrationBuilder.CreateIndex(
                name: "IX_study_sessions_plan_id_student_id",
                table: "study_sessions",
                columns: new[] { "plan_id", "student_id" });

            migrationBuilder.AddCheckConstraint(
                name: "ck_session_plan_step",
                table: "study_sessions",
                sql: "current_plan_step_id IS NULL OR plan_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_delivery_blocks_activity_step_id",
                table: "delivery_blocks",
                column: "activity_step_id");

            migrationBuilder.CreateIndex(
                name: "IX_delivery_blocks_plan_step_id",
                table: "delivery_blocks",
                column: "plan_step_id");

            migrationBuilder.AddCheckConstraint(
                name: "ck_delivery_activity_parent",
                table: "delivery_blocks",
                sql: "(activity_step_id IS NULL AND plan_step_id IS NULL) OR (activity_step_id IS NOT NULL AND plan_step_id IS NOT NULL AND study_session_id IS NOT NULL)");

            migrationBuilder.CreateIndex(
                name: "IX_learning_activity_review_decisions_activity_version_id_crea~",
                table: "learning_activity_review_decisions",
                columns: new[] { "activity_version_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_learning_activity_review_decisions_reviewer_id",
                table: "learning_activity_review_decisions",
                column: "reviewer_id");

            migrationBuilder.CreateIndex(
                name: "IX_learning_activity_steps_activity_version_id_sequence_no",
                table: "learning_activity_steps",
                columns: new[] { "activity_version_id", "sequence_no" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_learning_activity_steps_question_set_version_id",
                table: "learning_activity_steps",
                column: "question_set_version_id");

            migrationBuilder.CreateIndex(
                name: "IX_learning_activity_steps_stimulus_version_id",
                table: "learning_activity_steps",
                column: "stimulus_version_id");

            migrationBuilder.CreateIndex(
                name: "IX_learning_activity_versions_activity_key",
                table: "learning_activity_versions",
                column: "activity_key",
                unique: true,
                filter: "is_current_for_selection");

            migrationBuilder.CreateIndex(
                name: "IX_learning_activity_versions_activity_key_version_number",
                table: "learning_activity_versions",
                columns: new[] { "activity_key", "version_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_learning_activity_versions_bank_id_review_status",
                table: "learning_activity_versions",
                columns: new[] { "bank_id", "review_status" });

            migrationBuilder.CreateIndex(
                name: "IX_learning_activity_versions_created_by",
                table: "learning_activity_versions",
                column: "created_by");

            migrationBuilder.CreateIndex(
                name: "IX_learning_activity_versions_primary_objective_id",
                table: "learning_activity_versions",
                column: "primary_objective_id");

            migrationBuilder.CreateIndex(
                name: "IX_student_learning_plans_student_id_status",
                table: "student_learning_plans",
                columns: new[] { "student_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_student_plan_steps_activity_version_id",
                table: "student_plan_steps",
                column: "activity_version_id");

            migrationBuilder.CreateIndex(
                name: "IX_student_plan_steps_plan_id",
                table: "student_plan_steps",
                column: "plan_id",
                unique: true,
                filter: "status = 'InProgress'");

            migrationBuilder.CreateIndex(
                name: "IX_student_plan_steps_plan_id_sequence_no",
                table: "student_plan_steps",
                columns: new[] { "plan_id", "sequence_no" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_student_plan_steps_review_of_step_id",
                table: "student_plan_steps",
                column: "review_of_step_id");

            migrationBuilder.AddForeignKey(
                name: "FK_delivery_blocks_learning_activity_steps_activity_step_id",
                table: "delivery_blocks",
                column: "activity_step_id",
                principalTable: "learning_activity_steps",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_delivery_blocks_student_plan_steps_plan_step_id",
                table: "delivery_blocks",
                column: "plan_step_id",
                principalTable: "student_plan_steps",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_study_sessions_student_learning_plans_plan_id_student_id",
                table: "study_sessions",
                columns: new[] { "plan_id", "student_id" },
                principalTable: "student_learning_plans",
                principalColumns: new[] { "id", "student_id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_study_sessions_student_plan_steps_current_plan_step_id",
                table: "study_sessions",
                column: "current_plan_step_id",
                principalTable: "student_plan_steps",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
            migrationBuilder.Sql(SelfStudyJourneySql.Guards);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            throw new NotSupportedException("Self-study history cannot be dropped by rollback. Restore a reviewed backup instead.");
        }
    }
}
