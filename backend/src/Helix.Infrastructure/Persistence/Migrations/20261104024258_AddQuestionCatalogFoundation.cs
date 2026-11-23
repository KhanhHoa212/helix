using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddQuestionCatalogFoundation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(QuestionCatalogSql.RequireBaseline);
            migrationBuilder.AddUniqueConstraint(
                name: "AK_questions_question_id_bank_id",
                table: "questions",
                columns: new[] { "question_id", "bank_id" });

            migrationBuilder.CreateTable(
                name: "catalog_banks",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    bank_id = table.Column<long>(type: "bigint", nullable: false),
                    status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    managed_by = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_catalog_banks", x => x.id);
                    table.UniqueConstraint("AK_catalog_banks_bank_id", x => x.bank_id);
                    table.CheckConstraint("ck_catalog_banks_status", "status IN ('Draft','Active','Suspended','Retired')");
                    table.ForeignKey(
                        name: "FK_catalog_banks_question_banks_bank_id",
                        column: x => x.bank_id,
                        principalTable: "question_banks",
                        principalColumn: "bank_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_catalog_banks_users_managed_by",
                        column: x => x.managed_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "content_stimuli",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    stimulus_key = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    bank_id = table.Column<long>(type: "bigint", nullable: false),
                    kind = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    origin_stimulus_id = table.Column<long>(type: "bigint", nullable: true),
                    status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_content_stimuli", x => x.id);
                    table.CheckConstraint("ck_content_stimulus_kind", "kind IN ('Reading','Listening')");
                    table.CheckConstraint("ck_content_stimulus_status", "status IN ('Draft','Active','Suspended','Retired')");
                    table.ForeignKey(
                        name: "FK_content_stimuli_content_stimuli_origin_stimulus_id",
                        column: x => x.origin_stimulus_id,
                        principalTable: "content_stimuli",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_content_stimuli_question_banks_bank_id",
                        column: x => x.bank_id,
                        principalTable: "question_banks",
                        principalColumn: "bank_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "content_topics",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    code = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    parent_id = table.Column<long>(type: "bigint", nullable: true),
                    label_en = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    label_vi = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    is_active = table.Column<bool>(type: "boolean", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_content_topics", x => x.id);
                    table.ForeignKey(
                        name: "FK_content_topics_content_topics_parent_id",
                        column: x => x.parent_id,
                        principalTable: "content_topics",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "learning_objectives",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    code = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    skill_area_id = table.Column<int>(type: "integer", nullable: false),
                    parent_id = table.Column<long>(type: "bigint", nullable: true),
                    label_en = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    label_vi = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    is_active = table.Column<bool>(type: "boolean", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_learning_objectives", x => x.id);
                    table.ForeignKey(
                        name: "FK_learning_objectives_learning_objectives_parent_id",
                        column: x => x.parent_id,
                        principalTable: "learning_objectives",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_learning_objectives_skill_areas_skill_area_id",
                        column: x => x.skill_area_id,
                        principalTable: "skill_areas",
                        principalColumn: "skill_area_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "question_families",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    code = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: false),
                    protected_purpose = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_question_families", x => x.id);
                    table.CheckConstraint("ck_question_family_purpose", "protected_purpose IN ('None','Placement')");
                });

            migrationBuilder.CreateTable(
                name: "source_document_versions",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    material_id = table.Column<long>(type: "bigint", nullable: true),
                    version_number = table.Column<int>(type: "integer", nullable: false),
                    document_key = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    storage_key = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: false),
                    sha256 = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    media_type = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    citation = table.Column<string>(type: "text", nullable: false),
                    usage_scope = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    extraction_status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    created_by = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_source_document_versions", x => x.id);
                    table.CheckConstraint("ck_source_document_version", "version_number > 0");
                    table.ForeignKey(
                        name: "FK_source_document_versions_materials_material_id",
                        column: x => x.material_id,
                        principalTable: "materials",
                        principalColumn: "material_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_source_document_versions_users_created_by",
                        column: x => x.created_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "content_jobs",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    kind = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    requested_by = table.Column<long>(type: "bigint", nullable: false),
                    source_document_version_id = table.Column<long>(type: "bigint", nullable: true),
                    status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    parameters_json = table.Column<string>(type: "jsonb", nullable: false),
                    result_manifest_json = table.Column<string>(type: "jsonb", nullable: false),
                    idempotency_key = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: true),
                    error_code = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    lease_until = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    finished_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_content_jobs", x => x.id);
                    table.CheckConstraint("ck_content_job_status", "status IN ('Queued','Processing','Review','Completed','Failed','Cancelled')");
                    table.ForeignKey(
                        name: "FK_content_jobs_source_document_versions_source_document_versi~",
                        column: x => x.source_document_version_id,
                        principalTable: "source_document_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_content_jobs_users_requested_by",
                        column: x => x.requested_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "source_segments",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    document_version_id = table.Column<long>(type: "bigint", nullable: false),
                    page_number = table.Column<int>(type: "integer", nullable: true),
                    locator_json = table.Column<string>(type: "jsonb", nullable: false),
                    extracted_text = table.Column<string>(type: "text", nullable: false),
                    extraction_method = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    warnings_json = table.Column<string>(type: "jsonb", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_source_segments", x => x.id);
                    table.CheckConstraint("ck_source_segment_page", "page_number IS NULL OR page_number > 0");
                    table.ForeignKey(
                        name: "FK_source_segments_source_document_versions_document_version_id",
                        column: x => x.document_version_id,
                        principalTable: "source_document_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "content_stimulus_versions",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    stimulus_id = table.Column<long>(type: "bigint", nullable: false),
                    title = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    content_format = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    body_schema_version = table.Column<int>(type: "integer", nullable: false),
                    sealed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    stimulus_key = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    version_number = table.Column<int>(type: "integer", nullable: false),
                    kind = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    text = table.Column<string>(type: "text", nullable: true),
                    audio_storage_key = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    transcript = table.Column<string>(type: "text", nullable: true),
                    duration_milliseconds = table.Column<int>(type: "integer", nullable: true),
                    source_segment_id = table.Column<long>(type: "bigint", nullable: true),
                    content_hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_content_stimulus_versions", x => x.id);
                    table.CheckConstraint("ck_stimulus_content", "(kind = 'Reading' AND length(trim(text)) > 0) OR (kind = 'Listening' AND length(trim(audio_storage_key)) > 0)");
                    table.CheckConstraint("ck_stimulus_version", "version_number > 0 AND body_schema_version > 0 AND (duration_milliseconds IS NULL OR duration_milliseconds > 0)");
                    table.ForeignKey(
                        name: "FK_content_stimulus_versions_content_stimuli_stimulus_id",
                        column: x => x.stimulus_id,
                        principalTable: "content_stimuli",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_content_stimulus_versions_source_segments_source_segment_id",
                        column: x => x.source_segment_id,
                        principalTable: "source_segments",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "question_content_versions",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    question_id = table.Column<long>(type: "bigint", nullable: false),
                    bank_id = table.Column<long>(type: "bigint", nullable: false),
                    supersedes_version_id = table.Column<long>(type: "bigint", nullable: true),
                    sealed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    is_current_for_selection = table.Column<bool>(type: "boolean", nullable: false),
                    skill_area_id = table.Column<int>(type: "integer", nullable: false),
                    version_number = table.Column<int>(type: "integer", nullable: false),
                    family_id = table.Column<long>(type: "bigint", nullable: false),
                    stimulus_version_id = table.Column<long>(type: "bigint", nullable: true),
                    source_segment_id = table.Column<long>(type: "bigint", nullable: true),
                    content_job_id = table.Column<long>(type: "bigint", nullable: true),
                    type = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    prompt = table.Column<string>(type: "text", nullable: false),
                    instructions = table.Column<string>(type: "text", nullable: false),
                    target_cefr = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: true),
                    legacy_course_level = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: true),
                    payload_schema_version = table.Column<int>(type: "integer", nullable: false),
                    payload_json = table.Column<string>(type: "jsonb", nullable: false),
                    grading_policy_version = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    max_points = table.Column<decimal>(type: "numeric(8,2)", precision: 8, scale: 2, nullable: false),
                    explanation_json = table.Column<string>(type: "jsonb", nullable: false),
                    origin_kind = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    content_hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    review_status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    eligibility_status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    created_by = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_question_content_versions", x => x.id);
                    table.UniqueConstraint("AK_question_content_versions_id_bank_id", x => new { x.id, x.bank_id });
                    table.CheckConstraint("ck_question_content_eligibility", "eligibility_status IN ('Unvalidated','Pilot','Eligible','Suspended')");
                    table.CheckConstraint("ck_question_content_review", "review_status IN ('Draft','InReview','Approved','NeedsChanges','LegacyUnreviewed','Retired')");
                    table.CheckConstraint("ck_question_content_version", "version_number > 0 AND payload_schema_version > 0 AND max_points > 0");
                    table.CheckConstraint("ck_question_current_selection", "NOT is_current_for_selection OR (review_status = 'Approved' AND eligibility_status IN ('Pilot','Eligible'))");
                    table.CheckConstraint("ck_question_target_cefr", "target_cefr IS NULL OR target_cefr IN ('PreA1','A1','A2','B1','B2','C1','C2')");
                    table.ForeignKey(
                        name: "FK_question_content_versions_content_jobs_content_job_id",
                        column: x => x.content_job_id,
                        principalTable: "content_jobs",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_content_versions_content_stimulus_versions_stimulu~",
                        column: x => x.stimulus_version_id,
                        principalTable: "content_stimulus_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_content_versions_question_content_versions_superse~",
                        column: x => x.supersedes_version_id,
                        principalTable: "question_content_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_content_versions_question_families_family_id",
                        column: x => x.family_id,
                        principalTable: "question_families",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_content_versions_questions_question_id_bank_id",
                        columns: x => new { x.question_id, x.bank_id },
                        principalTable: "questions",
                        principalColumns: new[] { "question_id", "bank_id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_content_versions_skill_areas_skill_area_id",
                        column: x => x.skill_area_id,
                        principalTable: "skill_areas",
                        principalColumn: "skill_area_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_content_versions_source_segments_source_segment_id",
                        column: x => x.source_segment_id,
                        principalTable: "source_segments",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_content_versions_users_created_by",
                        column: x => x.created_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "question_objectives",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    question_version_id = table.Column<long>(type: "bigint", nullable: false),
                    objective_id = table.Column<long>(type: "bigint", nullable: false),
                    is_primary = table.Column<bool>(type: "boolean", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_question_objectives", x => x.id);
                    table.ForeignKey(
                        name: "FK_question_objectives_learning_objectives_objective_id",
                        column: x => x.objective_id,
                        principalTable: "learning_objectives",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_objectives_question_content_versions_question_vers~",
                        column: x => x.question_version_id,
                        principalTable: "question_content_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "question_review_decisions",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    question_version_id = table.Column<long>(type: "bigint", nullable: false),
                    decision = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    reviewer_id = table.Column<long>(type: "bigint", nullable: false),
                    comment = table.Column<string>(type: "text", nullable: false),
                    content_hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_question_review_decisions", x => x.id);
                    table.CheckConstraint("ck_question_review_decision", "decision IN ('Approved','NeedsChanges','Retired')");
                    table.ForeignKey(
                        name: "FK_question_review_decisions_question_content_versions_questio~",
                        column: x => x.question_version_id,
                        principalTable: "question_content_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_review_decisions_users_reviewer_id",
                        column: x => x.reviewer_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "question_topics",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    question_version_id = table.Column<long>(type: "bigint", nullable: false),
                    topic_id = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_question_topics", x => x.id);
                    table.ForeignKey(
                        name: "FK_question_topics_content_topics_topic_id",
                        column: x => x.topic_id,
                        principalTable: "content_topics",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_topics_question_content_versions_question_version_~",
                        column: x => x.question_version_id,
                        principalTable: "question_content_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "question_version_options",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    question_version_id = table.Column<long>(type: "bigint", nullable: false),
                    option_key = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    content = table.Column<string>(type: "text", nullable: false),
                    is_correct = table.Column<bool>(type: "boolean", nullable: false),
                    display_order = table.Column<int>(type: "integer", nullable: false),
                    legacy_option_id = table.Column<long>(type: "bigint", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_question_version_options", x => x.id);
                    table.CheckConstraint("ck_question_option_order", "display_order >= 0");
                    table.ForeignKey(
                        name: "FK_question_version_options_question_content_versions_question~",
                        column: x => x.question_version_id,
                        principalTable: "question_content_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_version_options_question_options_legacy_option_id",
                        column: x => x.legacy_option_id,
                        principalTable: "question_options",
                        principalColumn: "option_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_catalog_banks_managed_by",
                table: "catalog_banks",
                column: "managed_by");

            migrationBuilder.CreateIndex(
                name: "IX_content_jobs_requested_by_idempotency_key",
                table: "content_jobs",
                columns: new[] { "requested_by", "idempotency_key" },
                unique: true,
                filter: "idempotency_key IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_content_jobs_source_document_version_id",
                table: "content_jobs",
                column: "source_document_version_id");

            migrationBuilder.CreateIndex(
                name: "IX_content_jobs_status_created_at",
                table: "content_jobs",
                columns: new[] { "status", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_content_stimuli_bank_id",
                table: "content_stimuli",
                column: "bank_id");

            migrationBuilder.CreateIndex(
                name: "IX_content_stimuli_origin_stimulus_id",
                table: "content_stimuli",
                column: "origin_stimulus_id");

            migrationBuilder.CreateIndex(
                name: "IX_content_stimuli_stimulus_key",
                table: "content_stimuli",
                column: "stimulus_key",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_content_stimulus_versions_source_segment_id",
                table: "content_stimulus_versions",
                column: "source_segment_id");

            migrationBuilder.CreateIndex(
                name: "IX_content_stimulus_versions_stimulus_id_version_number",
                table: "content_stimulus_versions",
                columns: new[] { "stimulus_id", "version_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_content_stimulus_versions_stimulus_key_version_number",
                table: "content_stimulus_versions",
                columns: new[] { "stimulus_key", "version_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_content_topics_code",
                table: "content_topics",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_content_topics_parent_id",
                table: "content_topics",
                column: "parent_id");

            migrationBuilder.CreateIndex(
                name: "IX_learning_objectives_code",
                table: "learning_objectives",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_learning_objectives_parent_id",
                table: "learning_objectives",
                column: "parent_id");

            migrationBuilder.CreateIndex(
                name: "IX_learning_objectives_skill_area_id",
                table: "learning_objectives",
                column: "skill_area_id");

            migrationBuilder.CreateIndex(
                name: "IX_question_content_versions_content_job_id",
                table: "question_content_versions",
                column: "content_job_id");

            migrationBuilder.CreateIndex(
                name: "IX_question_content_versions_created_by",
                table: "question_content_versions",
                column: "created_by");

            migrationBuilder.CreateIndex(
                name: "IX_question_content_versions_family_id",
                table: "question_content_versions",
                column: "family_id");

            migrationBuilder.CreateIndex(
                name: "IX_question_content_versions_question_id",
                table: "question_content_versions",
                column: "question_id",
                unique: true,
                filter: "is_current_for_selection");

            migrationBuilder.CreateIndex(
                name: "IX_question_content_versions_question_id_bank_id",
                table: "question_content_versions",
                columns: new[] { "question_id", "bank_id" });

            migrationBuilder.CreateIndex(
                name: "IX_question_content_versions_question_id_version_number",
                table: "question_content_versions",
                columns: new[] { "question_id", "version_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_question_content_versions_review_status_eligibility_status_~",
                table: "question_content_versions",
                columns: new[] { "review_status", "eligibility_status", "target_cefr" });

            migrationBuilder.CreateIndex(
                name: "IX_question_content_versions_skill_area_id",
                table: "question_content_versions",
                column: "skill_area_id");

            migrationBuilder.CreateIndex(
                name: "IX_question_content_versions_source_segment_id",
                table: "question_content_versions",
                column: "source_segment_id");

            migrationBuilder.CreateIndex(
                name: "IX_question_content_versions_stimulus_version_id",
                table: "question_content_versions",
                column: "stimulus_version_id");

            migrationBuilder.CreateIndex(
                name: "IX_question_content_versions_supersedes_version_id",
                table: "question_content_versions",
                column: "supersedes_version_id");

            migrationBuilder.CreateIndex(
                name: "IX_question_families_code",
                table: "question_families",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_question_objectives_objective_id",
                table: "question_objectives",
                column: "objective_id");

            migrationBuilder.CreateIndex(
                name: "IX_question_objectives_question_version_id",
                table: "question_objectives",
                column: "question_version_id",
                unique: true,
                filter: "is_primary");

            migrationBuilder.CreateIndex(
                name: "IX_question_objectives_question_version_id_objective_id",
                table: "question_objectives",
                columns: new[] { "question_version_id", "objective_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_question_review_decisions_question_version_id_created_at",
                table: "question_review_decisions",
                columns: new[] { "question_version_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_question_review_decisions_reviewer_id",
                table: "question_review_decisions",
                column: "reviewer_id");

            migrationBuilder.CreateIndex(
                name: "IX_question_topics_question_version_id_topic_id",
                table: "question_topics",
                columns: new[] { "question_version_id", "topic_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_question_topics_topic_id",
                table: "question_topics",
                column: "topic_id");

            migrationBuilder.CreateIndex(
                name: "IX_question_version_options_legacy_option_id",
                table: "question_version_options",
                column: "legacy_option_id");

            migrationBuilder.CreateIndex(
                name: "IX_question_version_options_question_version_id_display_order",
                table: "question_version_options",
                columns: new[] { "question_version_id", "display_order" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_question_version_options_question_version_id_option_key",
                table: "question_version_options",
                columns: new[] { "question_version_id", "option_key" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_source_document_versions_created_by",
                table: "source_document_versions",
                column: "created_by");

            migrationBuilder.CreateIndex(
                name: "IX_source_document_versions_document_key_version_number",
                table: "source_document_versions",
                columns: new[] { "document_key", "version_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_source_document_versions_material_id",
                table: "source_document_versions",
                column: "material_id");

            migrationBuilder.CreateIndex(
                name: "IX_source_segments_document_version_id_page_number",
                table: "source_segments",
                columns: new[] { "document_version_id", "page_number" });
            migrationBuilder.Sql(QuestionCatalogSql.LegacyBackfill);
            migrationBuilder.Sql(QuestionCatalogSql.Guards);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            throw new NotSupportedException("Catalog/source history must be retained. Use a reviewed forward repair.");
        }
    }
}
