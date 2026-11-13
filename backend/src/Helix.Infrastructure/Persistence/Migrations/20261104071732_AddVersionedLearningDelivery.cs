using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddVersionedLearningDelivery : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddUniqueConstraint(
                name: "AK_question_version_options_question_version_id_option_key",
                table: "question_version_options",
                columns: new[] { "question_version_id", "option_key" });

            migrationBuilder.CreateTable(
                name: "placement_blueprint_versions",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    code = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    version_number = table.Column<int>(type: "integer", nullable: false),
                    bank_id = table.Column<long>(type: "bigint", nullable: false),
                    scope_key = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    schema_version = table.Column<int>(type: "integer", nullable: false),
                    algorithm_version = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    coverage_json = table.Column<string>(type: "jsonb", nullable: false),
                    routing_json = table.Column<string>(type: "jsonb", nullable: false),
                    stopping_policy_json = table.Column<string>(type: "jsonb", nullable: false),
                    time_policy_json = table.Column<string>(type: "jsonb", nullable: false),
                    release_policy_json = table.Column<string>(type: "jsonb", nullable: false),
                    published_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_by = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_placement_blueprint_versions", x => x.id);
                    table.CheckConstraint("ck_blueprint_status", "status IN ('Draft','Published','Retired')");
                    table.CheckConstraint("ck_blueprint_version", "version_number > 0 AND schema_version > 0");
                    table.ForeignKey(
                        name: "FK_placement_blueprint_versions_catalog_banks_bank_id",
                        column: x => x.bank_id,
                        principalTable: "catalog_banks",
                        principalColumn: "bank_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_placement_blueprint_versions_users_created_by",
                        column: x => x.created_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "result_estimates",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    attempt_id = table.Column<long>(type: "bigint", nullable: false),
                    legacy_result_id = table.Column<long>(type: "bigint", nullable: true),
                    revision_number = table.Column<int>(type: "integer", nullable: false),
                    is_current = table.Column<bool>(type: "boolean", nullable: false),
                    schema_version = table.Column<int>(type: "integer", nullable: false),
                    estimation_status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    estimated_cefr = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: true),
                    earned_points = table.Column<decimal>(type: "numeric(8,2)", precision: 8, scale: 2, nullable: true),
                    max_points = table.Column<decimal>(type: "numeric(8,2)", precision: 8, scale: 2, nullable: true),
                    method_version = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    estimated_scope_json = table.Column<string>(type: "jsonb", nullable: false),
                    evidence_summary_json = table.Column<string>(type: "jsonb", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_result_estimates", x => x.id);
                    table.CheckConstraint("ck_estimate_cefr", "(estimated_cefr IS NULL OR estimated_cefr IN ('PreA1','A1','A2','B1','B2','C1','C2')) AND (estimation_status <> 'InsufficientEvidence' OR estimated_cefr IS NULL)");
                    table.CheckConstraint("ck_estimate_points", "(max_points IS NULL AND earned_points IS NULL) OR (max_points IS NOT NULL AND earned_points IS NOT NULL AND max_points > 0 AND earned_points BETWEEN 0 AND max_points)");
                    table.CheckConstraint("ck_estimate_status", "schema_version >= 2 AND revision_number > 0 AND estimation_status IN ('InsufficientEvidence','Provisional','Estimated')");
                    table.ForeignKey(
                        name: "FK_result_estimates_assessment_attempts_attempt_id",
                        column: x => x.attempt_id,
                        principalTable: "assessment_attempts",
                        principalColumn: "attempt_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_result_estimates_assessment_results_legacy_result_id",
                        column: x => x.legacy_result_id,
                        principalTable: "assessment_results",
                        principalColumn: "result_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "study_sessions",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    last_active_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    completed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    revision = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_study_sessions", x => x.id);
                    table.CheckConstraint("ck_study_session_state", "status IN ('Running','Paused','Completed') AND revision >= 0");
                    table.CheckConstraint("ck_study_session_time", "last_active_at >= started_at AND (completed_at IS NULL OR completed_at >= started_at)");
                    table.ForeignKey(
                        name: "FK_study_sessions_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "assessment_delivery_configs",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    assessment_id = table.Column<long>(type: "bigint", nullable: false),
                    blueprint_version_id = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_assessment_delivery_configs", x => x.id);
                    table.ForeignKey(
                        name: "FK_assessment_delivery_configs_assessments_assessment_id",
                        column: x => x.assessment_id,
                        principalTable: "assessments",
                        principalColumn: "assessment_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_assessment_delivery_configs_placement_blueprint_versions_bl~",
                        column: x => x.blueprint_version_id,
                        principalTable: "placement_blueprint_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "attempt_delivery_snapshots",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    attempt_id = table.Column<long>(type: "bigint", nullable: false),
                    blueprint_version_id = table.Column<long>(type: "bigint", nullable: false),
                    algorithm_version = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    policy_snapshot_json = table.Column<string>(type: "jsonb", nullable: false),
                    progress_revision = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_attempt_delivery_snapshots", x => x.id);
                    table.CheckConstraint("ck_attempt_snapshot_revision", "progress_revision >= 0");
                    table.ForeignKey(
                        name: "FK_attempt_delivery_snapshots_assessment_attempts_attempt_id",
                        column: x => x.attempt_id,
                        principalTable: "assessment_attempts",
                        principalColumn: "attempt_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attempt_delivery_snapshots_placement_blueprint_versions_blu~",
                        column: x => x.blueprint_version_id,
                        principalTable: "placement_blueprint_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "delivery_blocks",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    assessment_attempt_id = table.Column<long>(type: "bigint", nullable: true),
                    study_session_id = table.Column<long>(type: "bigint", nullable: true),
                    sequence_no = table.Column<int>(type: "integer", nullable: false),
                    question_set_version_id = table.Column<long>(type: "bigint", nullable: false),
                    policy_snapshot_json = table.Column<string>(type: "jsonb", nullable: false),
                    idempotency_key = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: false),
                    selected_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    delivered_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    revision = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_delivery_blocks", x => x.id);
                    table.CheckConstraint("ck_delivery_parent", "(assessment_attempt_id IS NOT NULL)::integer + (study_session_id IS NOT NULL)::integer = 1");
                    table.CheckConstraint("ck_delivery_state", "status IN ('Allocated','Delivered','Submitted','Invalidated') AND sequence_no > 0 AND revision >= 0 AND length(trim(idempotency_key)) > 0");
                    table.ForeignKey(
                        name: "FK_delivery_blocks_assessment_attempts_assessment_attempt_id",
                        column: x => x.assessment_attempt_id,
                        principalTable: "assessment_attempts",
                        principalColumn: "attempt_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_delivery_blocks_question_set_versions_question_set_version_~",
                        column: x => x.question_set_version_id,
                        principalTable: "question_set_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_delivery_blocks_study_sessions_study_session_id",
                        column: x => x.study_session_id,
                        principalTable: "study_sessions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "content_audio_accesses",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    block_id = table.Column<long>(type: "bigint", nullable: false),
                    stimulus_version_id = table.Column<long>(type: "bigint", nullable: false),
                    request_key = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: false),
                    grant_number = table.Column<int>(type: "integer", nullable: false),
                    status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    requested_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    error_code = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_content_audio_accesses", x => x.id);
                    table.CheckConstraint("ck_audio_grant", "grant_number > 0 AND length(trim(request_key)) > 0 AND status IN ('Granted','Failed')");
                    table.ForeignKey(
                        name: "FK_content_audio_accesses_content_stimulus_versions_stimulus_v~",
                        column: x => x.stimulus_version_id,
                        principalTable: "content_stimulus_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_content_audio_accesses_delivery_blocks_block_id",
                        column: x => x.block_id,
                        principalTable: "delivery_blocks",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "delivery_items",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    block_id = table.Column<long>(type: "bigint", nullable: false),
                    question_version_id = table.Column<long>(type: "bigint", nullable: false),
                    sequence_no = table.Column<int>(type: "integer", nullable: false),
                    max_points_snapshot = table.Column<decimal>(type: "numeric(8,2)", precision: 8, scale: 2, nullable: false),
                    option_order_json = table.Column<string>(type: "jsonb", nullable: false),
                    selection_reason_json = table.Column<string>(type: "jsonb", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_delivery_items", x => x.id);
                    table.UniqueConstraint("AK_delivery_items_id_question_version_id", x => new { x.id, x.question_version_id });
                    table.CheckConstraint("ck_delivery_item", "sequence_no > 0 AND max_points_snapshot > 0 AND jsonb_typeof(option_order_json) = 'array'");
                    table.ForeignKey(
                        name: "FK_delivery_items_delivery_blocks_block_id",
                        column: x => x.block_id,
                        principalTable: "delivery_blocks",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_delivery_items_question_content_versions_question_version_id",
                        column: x => x.question_version_id,
                        principalTable: "question_content_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "student_content_exposures",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    block_id = table.Column<long>(type: "bigint", nullable: false),
                    question_family_id = table.Column<long>(type: "bigint", nullable: true),
                    stimulus_id = table.Column<long>(type: "bigint", nullable: true),
                    delivered_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_student_content_exposures", x => x.id);
                    table.CheckConstraint("ck_exposure_target", "(question_family_id IS NOT NULL)::integer + (stimulus_id IS NOT NULL)::integer = 1");
                    table.ForeignKey(
                        name: "FK_student_content_exposures_content_stimuli_stimulus_id",
                        column: x => x.stimulus_id,
                        principalTable: "content_stimuli",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_student_content_exposures_delivery_blocks_block_id",
                        column: x => x.block_id,
                        principalTable: "delivery_blocks",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_student_content_exposures_question_families_question_family~",
                        column: x => x.question_family_id,
                        principalTable: "question_families",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_student_content_exposures_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "delivery_response_drafts",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    delivery_item_id = table.Column<long>(type: "bigint", nullable: false),
                    response_json = table.Column<string>(type: "jsonb", nullable: false),
                    revision = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_delivery_response_drafts", x => x.id);
                    table.CheckConstraint("ck_response_draft", "revision >= 0 AND jsonb_typeof(response_json) = 'object'");
                    table.ForeignKey(
                        name: "FK_delivery_response_drafts_delivery_items_delivery_item_id",
                        column: x => x.delivery_item_id,
                        principalTable: "delivery_items",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "delivery_responses",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    delivery_item_id = table.Column<long>(type: "bigint", nullable: false),
                    question_version_id = table.Column<long>(type: "bigint", nullable: false),
                    response_payload_json = table.Column<string>(type: "jsonb", nullable: false),
                    submitted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    elapsed_milliseconds = table.Column<int>(type: "integer", nullable: true),
                    assistance_flags_json = table.Column<string>(type: "jsonb", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_delivery_responses", x => x.id);
                    table.UniqueConstraint("AK_delivery_responses_id_question_version_id", x => new { x.id, x.question_version_id });
                    table.CheckConstraint("ck_response_payload", "jsonb_typeof(response_payload_json) = 'object' AND jsonb_typeof(assistance_flags_json) = 'object' AND (elapsed_milliseconds IS NULL OR elapsed_milliseconds >= 0)");
                    table.ForeignKey(
                        name: "FK_delivery_responses_delivery_items_delivery_item_id_question~",
                        columns: x => new { x.delivery_item_id, x.question_version_id },
                        principalTable: "delivery_items",
                        principalColumns: new[] { "id", "question_version_id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "response_evaluations",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    response_id = table.Column<long>(type: "bigint", nullable: false),
                    revision_number = table.Column<int>(type: "integer", nullable: false),
                    supersedes_id = table.Column<long>(type: "bigint", nullable: true),
                    grading_policy_version = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    evaluator_kind = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    state = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    earned_points = table.Column<decimal>(type: "numeric(8,2)", precision: 8, scale: 2, nullable: true),
                    max_points = table.Column<decimal>(type: "numeric(8,2)", precision: 8, scale: 2, nullable: false),
                    feedback_json = table.Column<string>(type: "jsonb", nullable: false),
                    evaluated_by = table.Column<long>(type: "bigint", nullable: true),
                    is_current = table.Column<bool>(type: "boolean", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_response_evaluations", x => x.id);
                    table.CheckConstraint("ck_evaluation_authority", "evaluator_kind IN ('System','AI','Mentor') AND state IN ('Provisional','Published','Withdrawn') AND (state <> 'Published' OR (earned_points IS NOT NULL AND evaluator_kind <> 'AI'))");
                    table.CheckConstraint("ck_evaluation_points", "revision_number > 0 AND max_points > 0 AND (earned_points IS NULL OR earned_points BETWEEN 0 AND max_points)");
                    table.ForeignKey(
                        name: "FK_response_evaluations_delivery_responses_response_id",
                        column: x => x.response_id,
                        principalTable: "delivery_responses",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_response_evaluations_response_evaluations_supersedes_id",
                        column: x => x.supersedes_id,
                        principalTable: "response_evaluations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_response_evaluations_users_evaluated_by",
                        column: x => x.evaluated_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "response_selected_options",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    response_id = table.Column<long>(type: "bigint", nullable: false),
                    question_version_id = table.Column<long>(type: "bigint", nullable: false),
                    option_key = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_response_selected_options", x => x.id);
                    table.ForeignKey(
                        name: "FK_response_selected_options_delivery_responses_response_id_qu~",
                        columns: x => new { x.response_id, x.question_version_id },
                        principalTable: "delivery_responses",
                        principalColumns: new[] { "id", "question_version_id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_response_selected_options_question_version_options_question~",
                        columns: x => new { x.question_version_id, x.option_key },
                        principalTable: "question_version_options",
                        principalColumns: new[] { "question_version_id", "option_key" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_assessment_delivery_configs_assessment_id",
                table: "assessment_delivery_configs",
                column: "assessment_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_assessment_delivery_configs_blueprint_version_id",
                table: "assessment_delivery_configs",
                column: "blueprint_version_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_attempt_delivery_snapshots_attempt_id",
                table: "attempt_delivery_snapshots",
                column: "attempt_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_attempt_delivery_snapshots_blueprint_version_id",
                table: "attempt_delivery_snapshots",
                column: "blueprint_version_id");

            migrationBuilder.CreateIndex(
                name: "IX_content_audio_accesses_block_id_request_key",
                table: "content_audio_accesses",
                columns: new[] { "block_id", "request_key" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_content_audio_accesses_block_id_stimulus_version_id_grant_n~",
                table: "content_audio_accesses",
                columns: new[] { "block_id", "stimulus_version_id", "grant_number" },
                unique: true,
                filter: "status = 'Granted'");

            migrationBuilder.CreateIndex(
                name: "IX_content_audio_accesses_stimulus_version_id",
                table: "content_audio_accesses",
                column: "stimulus_version_id");

            migrationBuilder.CreateIndex(
                name: "IX_delivery_blocks_assessment_attempt_id_idempotency_key",
                table: "delivery_blocks",
                columns: new[] { "assessment_attempt_id", "idempotency_key" },
                unique: true,
                filter: "assessment_attempt_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_delivery_blocks_assessment_attempt_id_sequence_no",
                table: "delivery_blocks",
                columns: new[] { "assessment_attempt_id", "sequence_no" },
                unique: true,
                filter: "assessment_attempt_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_delivery_blocks_question_set_version_id",
                table: "delivery_blocks",
                column: "question_set_version_id");

            migrationBuilder.CreateIndex(
                name: "IX_delivery_blocks_study_session_id_idempotency_key",
                table: "delivery_blocks",
                columns: new[] { "study_session_id", "idempotency_key" },
                unique: true,
                filter: "study_session_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_delivery_blocks_study_session_id_sequence_no",
                table: "delivery_blocks",
                columns: new[] { "study_session_id", "sequence_no" },
                unique: true,
                filter: "study_session_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_delivery_items_block_id_question_version_id",
                table: "delivery_items",
                columns: new[] { "block_id", "question_version_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_delivery_items_block_id_sequence_no",
                table: "delivery_items",
                columns: new[] { "block_id", "sequence_no" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_delivery_items_question_version_id",
                table: "delivery_items",
                column: "question_version_id");

            migrationBuilder.CreateIndex(
                name: "IX_delivery_response_drafts_delivery_item_id",
                table: "delivery_response_drafts",
                column: "delivery_item_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_delivery_responses_delivery_item_id",
                table: "delivery_responses",
                column: "delivery_item_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_delivery_responses_delivery_item_id_question_version_id",
                table: "delivery_responses",
                columns: new[] { "delivery_item_id", "question_version_id" });

            migrationBuilder.CreateIndex(
                name: "IX_placement_blueprint_versions_bank_id_scope_key",
                table: "placement_blueprint_versions",
                columns: new[] { "bank_id", "scope_key" },
                unique: true,
                filter: "status = 'Published'");

            migrationBuilder.CreateIndex(
                name: "IX_placement_blueprint_versions_code_version_number",
                table: "placement_blueprint_versions",
                columns: new[] { "code", "version_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_placement_blueprint_versions_created_by",
                table: "placement_blueprint_versions",
                column: "created_by");

            migrationBuilder.CreateIndex(
                name: "IX_response_evaluations_evaluated_by",
                table: "response_evaluations",
                column: "evaluated_by");

            migrationBuilder.CreateIndex(
                name: "IX_response_evaluations_response_id",
                table: "response_evaluations",
                column: "response_id",
                unique: true,
                filter: "is_current");

            migrationBuilder.CreateIndex(
                name: "IX_response_evaluations_response_id_revision_number",
                table: "response_evaluations",
                columns: new[] { "response_id", "revision_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_response_evaluations_supersedes_id",
                table: "response_evaluations",
                column: "supersedes_id");

            migrationBuilder.CreateIndex(
                name: "IX_response_selected_options_question_version_id_option_key",
                table: "response_selected_options",
                columns: new[] { "question_version_id", "option_key" });

            migrationBuilder.CreateIndex(
                name: "IX_response_selected_options_response_id_option_key",
                table: "response_selected_options",
                columns: new[] { "response_id", "option_key" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_response_selected_options_response_id_question_version_id",
                table: "response_selected_options",
                columns: new[] { "response_id", "question_version_id" });

            migrationBuilder.CreateIndex(
                name: "IX_result_estimates_attempt_id",
                table: "result_estimates",
                column: "attempt_id",
                unique: true,
                filter: "is_current");

            migrationBuilder.CreateIndex(
                name: "IX_result_estimates_attempt_id_revision_number",
                table: "result_estimates",
                columns: new[] { "attempt_id", "revision_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_result_estimates_legacy_result_id",
                table: "result_estimates",
                column: "legacy_result_id");

            migrationBuilder.CreateIndex(
                name: "IX_student_content_exposures_block_id",
                table: "student_content_exposures",
                column: "block_id");

            migrationBuilder.CreateIndex(
                name: "IX_student_content_exposures_question_family_id",
                table: "student_content_exposures",
                column: "question_family_id");

            migrationBuilder.CreateIndex(
                name: "IX_student_content_exposures_stimulus_id",
                table: "student_content_exposures",
                column: "stimulus_id");

            migrationBuilder.CreateIndex(
                name: "IX_student_content_exposures_student_id_block_id_question_fami~",
                table: "student_content_exposures",
                columns: new[] { "student_id", "block_id", "question_family_id" },
                unique: true,
                filter: "question_family_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_student_content_exposures_student_id_block_id_stimulus_id",
                table: "student_content_exposures",
                columns: new[] { "student_id", "block_id", "stimulus_id" },
                unique: true,
                filter: "stimulus_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_student_content_exposures_student_id_delivered_at",
                table: "student_content_exposures",
                columns: new[] { "student_id", "delivered_at" });

            migrationBuilder.CreateIndex(
                name: "IX_study_sessions_student_id_last_active_at",
                table: "study_sessions",
                columns: new[] { "student_id", "last_active_at" });
            migrationBuilder.Sql(LearningDeliverySql.Guards);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            throw new NotSupportedException("Preserve learning allocations and answers. Disable writers and use a reviewed forward repair.");
        }
    }
}
