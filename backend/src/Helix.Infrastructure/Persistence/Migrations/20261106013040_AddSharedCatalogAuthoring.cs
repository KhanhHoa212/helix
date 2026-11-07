using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSharedCatalogAuthoring : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_question_version_options_question_options_legacy_option_id",
                table: "question_version_options");

            migrationBuilder.DropIndex(
                name: "IX_question_version_options_legacy_option_id",
                table: "question_version_options");

            migrationBuilder.DropCheckConstraint(
                name: "ck_question_set_current",
                table: "question_set_versions");

            migrationBuilder.DropCheckConstraint(
                name: "ck_question_current_selection",
                table: "question_content_versions");

            migrationBuilder.AddColumn<long>(
                name: "bank_id",
                table: "source_document_versions",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "deleted_at",
                table: "question_set_versions",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "deleted_by",
                table: "question_set_versions",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "deleted_at",
                table: "question_content_versions",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "deleted_by",
                table: "question_content_versions",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "duplicate_fingerprint",
                table: "question_content_versions",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<long>(
                name: "bank_id",
                table: "content_jobs",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "management_scope",
                table: "catalog_banks",
                type: "character varying(40)",
                maxLength: 40,
                nullable: false,
                defaultValue: "Legacy");

            migrationBuilder.CreateTable(
                name: "content_job_sources",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    content_job_id = table.Column<long>(type: "bigint", nullable: false),
                    document_version_id = table.Column<long>(type: "bigint", nullable: false),
                    display_order = table.Column<int>(type: "integer", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_content_job_sources", x => x.id);
                    table.CheckConstraint("ck_job_source_order", "display_order >= 0");
                    table.ForeignKey(
                        name: "FK_content_job_sources_content_jobs_content_job_id",
                        column: x => x.content_job_id,
                        principalTable: "content_jobs",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_content_job_sources_source_document_versions_document_versi~",
                        column: x => x.document_version_id,
                        principalTable: "source_document_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "content_quality_checks",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    question_version_id = table.Column<long>(type: "bigint", nullable: true),
                    set_version_id = table.Column<long>(type: "bigint", nullable: true),
                    content_fingerprint = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    source_fingerprint = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    policy_version = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    model = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    prompt_version = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    execution_status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    findings_json = table.Column<string>(type: "jsonb", nullable: false),
                    error_code = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    requested_by = table.Column<long>(type: "bigint", nullable: false),
                    finished_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_content_quality_checks", x => x.id);
                    table.CheckConstraint("ck_quality_execution", "execution_status IN ('Pending','Running','Succeeded','Failed')");
                    table.CheckConstraint("ck_quality_target", "(question_version_id IS NOT NULL)::int + (set_version_id IS NOT NULL)::int = 1");
                    table.ForeignKey(
                        name: "FK_content_quality_checks_question_content_versions_question_v~",
                        column: x => x.question_version_id,
                        principalTable: "question_content_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_content_quality_checks_question_set_versions_set_version_id",
                        column: x => x.set_version_id,
                        principalTable: "question_set_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_content_quality_checks_users_requested_by",
                        column: x => x.requested_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "content_source_references",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    question_version_id = table.Column<long>(type: "bigint", nullable: true),
                    stimulus_version_id = table.Column<long>(type: "bigint", nullable: true),
                    source_segment_id = table.Column<long>(type: "bigint", nullable: false),
                    quote = table.Column<string>(type: "text", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_content_source_references", x => x.id);
                    table.CheckConstraint("ck_source_reference_target", "(question_version_id IS NOT NULL)::int + (stimulus_version_id IS NOT NULL)::int = 1");
                    table.ForeignKey(
                        name: "FK_content_source_references_content_stimulus_versions_stimulu~",
                        column: x => x.stimulus_version_id,
                        principalTable: "content_stimulus_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_content_source_references_question_content_versions_questio~",
                        column: x => x.question_version_id,
                        principalTable: "question_content_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_content_source_references_source_segments_source_segment_id",
                        column: x => x.source_segment_id,
                        principalTable: "source_segments",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_source_document_versions_bank_id",
                table: "source_document_versions",
                column: "bank_id");

            migrationBuilder.CreateIndex(
                name: "IX_question_set_versions_bank_id_deleted_at",
                table: "question_set_versions",
                columns: new[] { "bank_id", "deleted_at" });

            migrationBuilder.AddCheckConstraint(
                name: "ck_question_set_current",
                table: "question_set_versions",
                sql: "NOT is_current_for_selection OR (deleted_at IS NULL AND review_status = 'Approved' AND eligibility_status IN ('Pilot','Eligible'))");

            migrationBuilder.CreateIndex(
                name: "IX_question_content_versions_deleted_at_bank_id",
                table: "question_content_versions",
                columns: new[] { "deleted_at", "bank_id" });

            migrationBuilder.CreateIndex(
                name: "IX_question_content_versions_duplicate_fingerprint",
                table: "question_content_versions",
                column: "duplicate_fingerprint");

            migrationBuilder.AddCheckConstraint(
                name: "ck_question_current_selection",
                table: "question_content_versions",
                sql: "NOT is_current_for_selection OR (deleted_at IS NULL AND review_status = 'Approved' AND eligibility_status IN ('Pilot','Eligible'))");

            migrationBuilder.CreateIndex(
                name: "IX_content_jobs_bank_id",
                table: "content_jobs",
                column: "bank_id");

            migrationBuilder.CreateIndex(
                name: "IX_content_job_sources_content_job_id_document_version_id",
                table: "content_job_sources",
                columns: new[] { "content_job_id", "document_version_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_content_job_sources_document_version_id",
                table: "content_job_sources",
                column: "document_version_id");

            migrationBuilder.CreateIndex(
                name: "IX_content_quality_checks_question_version_id_content_fingerpr~",
                table: "content_quality_checks",
                columns: new[] { "question_version_id", "content_fingerprint" });

            migrationBuilder.CreateIndex(
                name: "IX_content_quality_checks_requested_by",
                table: "content_quality_checks",
                column: "requested_by");

            migrationBuilder.CreateIndex(
                name: "IX_content_quality_checks_set_version_id_content_fingerprint",
                table: "content_quality_checks",
                columns: new[] { "set_version_id", "content_fingerprint" });

            migrationBuilder.CreateIndex(
                name: "IX_content_source_references_question_version_id",
                table: "content_source_references",
                column: "question_version_id");

            migrationBuilder.CreateIndex(
                name: "IX_content_source_references_source_segment_id",
                table: "content_source_references",
                column: "source_segment_id");

            migrationBuilder.CreateIndex(
                name: "IX_content_source_references_stimulus_version_id",
                table: "content_source_references",
                column: "stimulus_version_id");

            migrationBuilder.AddForeignKey(
                name: "FK_content_jobs_catalog_banks_bank_id",
                table: "content_jobs",
                column: "bank_id",
                principalTable: "catalog_banks",
                principalColumn: "bank_id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_source_document_versions_catalog_banks_bank_id",
                table: "source_document_versions",
                column: "bank_id",
                principalTable: "catalog_banks",
                principalColumn: "bank_id",
                onDelete: ReferentialAction.Restrict);
            migrationBuilder.Sql(CatalogAuthoringSql.Guards);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            throw new NotSupportedException("Catalog authoring history is preserved. Restore the verified backup instead of dropping content and review records.");
        }
    }
}
