using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddQuestionSetVersions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "question_set_versions",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    set_key = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    version_number = table.Column<int>(type: "integer", nullable: false),
                    bank_id = table.Column<long>(type: "bigint", nullable: false),
                    stimulus_version_id = table.Column<long>(type: "bigint", nullable: true),
                    title = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    instructions = table.Column<string>(type: "text", nullable: false),
                    review_status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    eligibility_status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    content_hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    sealed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    is_current_for_selection = table.Column<bool>(type: "boolean", nullable: false),
                    created_by = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_question_set_versions", x => x.id);
                    table.UniqueConstraint("AK_question_set_versions_id_bank_id", x => new { x.id, x.bank_id });
                    table.CheckConstraint("ck_question_set_current", "NOT is_current_for_selection OR (review_status = 'Approved' AND eligibility_status IN ('Pilot','Eligible'))");
                    table.CheckConstraint("ck_question_set_eligibility", "eligibility_status IN ('Unvalidated','Pilot','Eligible','Suspended')");
                    table.CheckConstraint("ck_question_set_review", "review_status IN ('Draft','InReview','Approved','NeedsChanges','Retired')");
                    table.CheckConstraint("ck_question_set_version", "version_number > 0");
                    table.ForeignKey(
                        name: "FK_question_set_versions_catalog_banks_bank_id",
                        column: x => x.bank_id,
                        principalTable: "catalog_banks",
                        principalColumn: "bank_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_set_versions_content_stimulus_versions_stimulus_ve~",
                        column: x => x.stimulus_version_id,
                        principalTable: "content_stimulus_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_set_versions_users_created_by",
                        column: x => x.created_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "question_set_items",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    set_version_id = table.Column<long>(type: "bigint", nullable: false),
                    question_version_id = table.Column<long>(type: "bigint", nullable: false),
                    bank_id = table.Column<long>(type: "bigint", nullable: false),
                    display_order = table.Column<int>(type: "integer", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_question_set_items", x => x.id);
                    table.CheckConstraint("ck_question_set_item_order", "display_order >= 0");
                    table.ForeignKey(
                        name: "FK_question_set_items_question_content_versions_question_versi~",
                        columns: x => new { x.question_version_id, x.bank_id },
                        principalTable: "question_content_versions",
                        principalColumns: new[] { "id", "bank_id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_set_items_question_set_versions_set_version_id_ban~",
                        columns: x => new { x.set_version_id, x.bank_id },
                        principalTable: "question_set_versions",
                        principalColumns: new[] { "id", "bank_id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "question_set_review_decisions",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    set_version_id = table.Column<long>(type: "bigint", nullable: false),
                    decision = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    reviewer_id = table.Column<long>(type: "bigint", nullable: false),
                    comment = table.Column<string>(type: "text", nullable: false),
                    content_hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_question_set_review_decisions", x => x.id);
                    table.CheckConstraint("ck_question_set_decision", "decision IN ('Approved','NeedsChanges','Retired')");
                    table.ForeignKey(
                        name: "FK_question_set_review_decisions_question_set_versions_set_ver~",
                        column: x => x.set_version_id,
                        principalTable: "question_set_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_set_review_decisions_users_reviewer_id",
                        column: x => x.reviewer_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_question_set_items_question_version_id_bank_id",
                table: "question_set_items",
                columns: new[] { "question_version_id", "bank_id" });

            migrationBuilder.CreateIndex(
                name: "IX_question_set_items_set_version_id_bank_id",
                table: "question_set_items",
                columns: new[] { "set_version_id", "bank_id" });

            migrationBuilder.CreateIndex(
                name: "IX_question_set_items_set_version_id_display_order",
                table: "question_set_items",
                columns: new[] { "set_version_id", "display_order" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_question_set_items_set_version_id_question_version_id",
                table: "question_set_items",
                columns: new[] { "set_version_id", "question_version_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_question_set_review_decisions_reviewer_id",
                table: "question_set_review_decisions",
                column: "reviewer_id");

            migrationBuilder.CreateIndex(
                name: "IX_question_set_review_decisions_set_version_id_created_at",
                table: "question_set_review_decisions",
                columns: new[] { "set_version_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_question_set_versions_bank_id_review_status_eligibility_sta~",
                table: "question_set_versions",
                columns: new[] { "bank_id", "review_status", "eligibility_status" });

            migrationBuilder.CreateIndex(
                name: "IX_question_set_versions_created_by",
                table: "question_set_versions",
                column: "created_by");

            migrationBuilder.CreateIndex(
                name: "IX_question_set_versions_set_key",
                table: "question_set_versions",
                column: "set_key",
                unique: true,
                filter: "is_current_for_selection");

            migrationBuilder.CreateIndex(
                name: "IX_question_set_versions_set_key_version_number",
                table: "question_set_versions",
                columns: new[] { "set_key", "version_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_question_set_versions_stimulus_version_id",
                table: "question_set_versions",
                column: "stimulus_version_id");
            migrationBuilder.Sql(QuestionSetSql.Guards);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            throw new NotSupportedException("Question-group and review history must be retained. Use a forward repair.");
        }
    }
}
