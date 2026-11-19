using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddQuestionDetailLabels : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "question_detail_labels",
                columns: table => new
                {
                    question_id = table.Column<long>(type: "bigint", nullable: false),
                    bank_id = table.Column<long>(type: "bigint", nullable: false),
                    skill_area_id = table.Column<int>(type: "integer", nullable: false),
                    label = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    label_key = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_by = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_question_detail_labels", x => x.question_id);
                    table.CheckConstraint("ck_question_detail_labels_key", "length(trim(label_key)) > 0 AND char_length(label_key) <= 60");
                    table.CheckConstraint("ck_question_detail_labels_label", "length(trim(label)) > 0 AND char_length(label) <= 60");
                    table.ForeignKey(
                        name: "FK_question_detail_labels_question_banks_bank_id",
                        column: x => x.bank_id,
                        principalTable: "question_banks",
                        principalColumn: "bank_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_detail_labels_questions_question_id",
                        column: x => x.question_id,
                        principalTable: "questions",
                        principalColumn: "question_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_detail_labels_skill_areas_skill_area_id",
                        column: x => x.skill_area_id,
                        principalTable: "skill_areas",
                        principalColumn: "skill_area_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_question_detail_labels_users_updated_by",
                        column: x => x.updated_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "idx_question_detail_labels_bank_skill_key",
                table: "question_detail_labels",
                columns: new[] { "bank_id", "skill_area_id", "label_key" });

            migrationBuilder.CreateIndex(
                name: "IX_question_detail_labels_skill_area_id",
                table: "question_detail_labels",
                column: "skill_area_id");

            migrationBuilder.CreateIndex(
                name: "IX_question_detail_labels_updated_by",
                table: "question_detail_labels",
                column: "updated_by");

            migrationBuilder.Sql("""
                WITH authoritative_versions AS (
                    SELECT DISTINCT ON (qcv.question_id)
                        qcv.question_id,
                        qcv.id AS version_id,
                        qcv.bank_id,
                        qcv.skill_area_id,
                        qcv.created_at,
                        qcv.updated_at,
                        qcv.created_by
                    FROM question_content_versions qcv
                    WHERE qcv.deleted_at IS NULL
                    ORDER BY
                        qcv.question_id,
                        qcv.is_current_for_selection DESC,
                        qcv.version_number DESC,
                        qcv.id DESC
                ),
                raw_labels AS (
                    SELECT
                        av.question_id,
                        av.bank_id,
                        av.skill_area_id,
                        av.created_at,
                        av.updated_at,
                        av.created_by,
                        regexp_replace(
                            btrim(regexp_replace(lo.label_en, E'[\\x00-\\x1F\\x7F]+', ' ', 'g')),
                            E'\\s+',
                            ' ',
                            'g'
                        ) AS collapsed_label
                    FROM authoritative_versions av
                    INNER JOIN question_objectives qo
                        ON qo.question_version_id = av.version_id
                       AND qo.is_primary = TRUE
                    INNER JOIN learning_objectives lo
                        ON lo.id = qo.objective_id
                    WHERE lo.label_en IS NOT NULL
                      AND length(btrim(lo.label_en)) > 0
                ),
                bounded AS (
                    SELECT
                        rl.question_id,
                        rl.bank_id,
                        rl.skill_area_id,
                        rl.created_at,
                        rl.updated_at,
                        rl.created_by,
                        CASE
                            WHEN char_length(rl.collapsed_label) <= 60 THEN rl.collapsed_label
                            WHEN left(rl.collapsed_label, 61) ~ E'^.{1,60}\\s'
                                THEN btrim(regexp_replace(left(rl.collapsed_label, 61), E'\\s+\\S*$', ''))
                            ELSE left(rl.collapsed_label, 60)
                        END AS bounded_label
                    FROM raw_labels rl
                    WHERE char_length(btrim(rl.collapsed_label)) > 0
                ),
                keyed AS (
                    SELECT
                        b.question_id,
                        b.bank_id,
                        b.skill_area_id,
                        b.created_at,
                        b.updated_at,
                        b.created_by,
                        b.bounded_label,
                        left(
                            regexp_replace(
                                lower(
                                    regexp_replace(
                                        normalize(replace(replace(b.bounded_label, 'đ', 'd'), 'Đ', 'D'), NFD),
                                        E'[\\u0300-\\u036f\\u1ab0-\\u1aff\\u1dc0-\\u1dff\\u20d0-\\u20ff\\ufe20-\\ufe2f]+',
                                        '',
                                        'g'
                                    )
                                ),
                                '[^[:alnum:]]+',
                                '',
                                'g'
                            ),
                            60
                        ) AS label_key
                    FROM bounded b
                ),
                canonical AS (
                    SELECT
                        k.question_id,
                        k.bank_id,
                        k.skill_area_id,
                        FIRST_VALUE(k.bounded_label) OVER (
                            PARTITION BY k.bank_id, k.skill_area_id, k.label_key
                            ORDER BY k.created_at ASC, k.question_id ASC
                        ) AS label,
                        k.label_key,
                        k.created_at,
                        k.updated_at,
                        k.created_by
                    FROM keyed k
                    WHERE char_length(btrim(k.bounded_label)) > 0
                      AND char_length(btrim(k.label_key)) > 0
                )
                INSERT INTO question_detail_labels (
                    question_id,
                    bank_id,
                    skill_area_id,
                    label,
                    label_key,
                    created_at,
                    updated_at,
                    updated_by
                )
                SELECT
                    c.question_id,
                    c.bank_id,
                    c.skill_area_id,
                    c.label,
                    c.label_key,
                    c.created_at,
                    c.updated_at,
                    c.created_by
                FROM canonical c
                ON CONFLICT (question_id) DO NOTHING;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            throw new NotSupportedException(
                "AddQuestionDetailLabels backfills question detail labels from legacy objectives and cannot be reverted automatically.");
        }
    }
}
