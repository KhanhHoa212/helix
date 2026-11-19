using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <summary>The learning evidence ledger: one append-only row per thing a student did, from which the state of each skill is rebuilt. Nothing else changes.</summary>
    public partial class AddStudentLearningEvidence : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "student_learning_evidence",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    source = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    source_ref = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    skill = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    detail_tag = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    score_ratio = table.Column<decimal>(type: "numeric(5,4)", precision: 5, scale: 4, nullable: true),
                    finality = table.Column<string>(type: "character varying(12)", maxLength: 12, nullable: false),
                    weight = table.Column<decimal>(type: "numeric(4,2)", precision: 4, scale: 2, nullable: false),
                    cefr_band = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: true),
                    needs_recheck = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false),
                    detail_json = table.Column<string>(type: "jsonb", nullable: false, defaultValueSql: "'{}'::jsonb"),
                    occurred_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    recorded_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                    idempotency_key = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_student_learning_evidence", x => x.id);
                    table.CheckConstraint("ck_student_learning_evidence_band", "cefr_band IS NULL OR (finality = 'Final' AND cefr_band IN ('PreA1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'))");
                    table.CheckConstraint("ck_student_learning_evidence_detail_object", "jsonb_typeof(detail_json) = 'object'");
                    table.CheckConstraint("ck_student_learning_evidence_finality", "finality IN ('Final', 'Provisional', 'Engagement')");
                    table.CheckConstraint("ck_student_learning_evidence_score_range", "score_ratio IS NULL OR (score_ratio >= 0 AND score_ratio <= 1)");
                    table.CheckConstraint("ck_student_learning_evidence_shape", "(finality = 'Engagement' AND score_ratio IS NULL AND weight = 0) OR (finality <> 'Engagement' AND score_ratio IS NOT NULL AND weight > 0)");
                    table.CheckConstraint("ck_student_learning_evidence_skill", "skill IN ('Speaking', 'Pronunciation', 'Grammar', 'Vocabulary', 'Reading', 'Listening', 'Writing')");
                    table.CheckConstraint("ck_student_learning_evidence_text_present", "source <> '' AND source_ref <> '' AND idempotency_key <> ''");
                    table.ForeignKey(
                        name: "FK_student_learning_evidence_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_student_learning_evidence_idempotency_key",
                table: "student_learning_evidence",
                column: "idempotency_key",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_student_learning_evidence_student_id_occurred_at",
                table: "student_learning_evidence",
                columns: new[] { "student_id", "occurred_at" },
                descending: new[] { false, true });

            migrationBuilder.CreateIndex(
                name: "IX_student_learning_evidence_student_id_skill_finality",
                table: "student_learning_evidence",
                columns: new[] { "student_id", "skill", "finality" });

            // The ledger only grows. Changing or deleting a row would make a skill's state impossible to rebuild or explain.
            migrationBuilder.Sql("""
                CREATE FUNCTION guard_student_learning_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN
                  RAISE EXCEPTION 'LEARNING_EVIDENCE_IMMUTABLE: the learning evidence ledger only grows; add a new row instead';
                END $$;
                CREATE TRIGGER student_learning_evidence_guard BEFORE UPDATE OR DELETE ON student_learning_evidence
                  FOR EACH ROW EXECUTE FUNCTION guard_student_learning_evidence();
                CREATE TRIGGER student_learning_evidence_no_truncate BEFORE TRUNCATE ON student_learning_evidence
                  FOR EACH STATEMENT EXECUTE FUNCTION guard_student_learning_evidence();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder) =>
            throw new NotSupportedException("Preserve the learning evidence ledger. Use a forward repair migration.");
    }
}
